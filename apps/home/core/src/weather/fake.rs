//! Weather providers for tests: no network.

use std::ops::RangeInclusive;
use std::sync::Mutex;

use jiff::civil::Date;
use tokio::sync::mpsc;
use tokio::time::Instant;

use sunreye_pv::Weather;

use super::{Archive, Error, Provider, Slot};
use crate::location::Location;

/// Answers every fetch with `slots`, failing those listed in `fail`, and reports each call.
pub struct Fake {
    slots: Vec<Slot>,
    fail: Mutex<Vec<bool>>,
    calls: mpsc::UnboundedSender<(Instant, Location)>,
}

impl Fake {
    #[must_use]
    pub fn new(
        slots: Vec<Slot>,
        fail: &[bool],
    ) -> (Self, mpsc::UnboundedReceiver<(Instant, Location)>) {
        let (calls, received) = mpsc::unbounded_channel();
        let fail = Mutex::new(fail.iter().rev().copied().collect());
        (Self { slots, fail, calls }, received)
    }
}

impl Provider for Fake {
    fn fetch(&self, location: Location) -> impl Future<Output = Result<Vec<Slot>, Error>> + Send {
        // The receiver may be gone: the test has seen what it wanted.
        self.calls.send((Instant::now(), location)).ok();
        let failed = self.fail.lock().unwrap().pop() == Some(true);
        std::future::ready(if failed {
            Err(Error::Fetch("offline".into()))
        } else {
            Ok(self.slots.clone())
        })
    }
}

/// Past weather for tests: answers each fetch with the `slots` on the days asked, failing those
/// set by [`FakeArchive::failing`], and reports each call.
pub struct FakeArchive {
    slots: Vec<Slot>,
    /// The years it gives whole; none without.
    years: Option<RangeInclusive<i16>>,
    fail: Mutex<Vec<bool>>,
    calls: mpsc::UnboundedSender<(Instant, Location, Date, Date)>,
}

impl FakeArchive {
    #[must_use]
    pub fn new(
        slots: Vec<Slot>,
    ) -> (
        Self,
        mpsc::UnboundedReceiver<(Instant, Location, Date, Date)>,
    ) {
        let (calls, received) = mpsc::unbounded_channel();
        let fail = Mutex::new(Vec::new());
        let years = None;
        (
            Self {
                slots,
                years,
                fail,
                calls,
            },
            received,
        )
    }

    /// Gives each of `years` whole: a sunny noon a day that brightens and warms year by year.
    #[must_use]
    pub fn with_years(self, years: RangeInclusive<i16>) -> Self {
        Self {
            years: Some(years),
            ..self
        }
    }

    /// Fails the fetches listed in `fail`, in order.
    #[must_use]
    pub fn failing(self, fail: &[bool]) -> Self {
        let fail = Mutex::new(fail.iter().rev().copied().collect());
        Self { fail, ..self }
    }
}

impl Archive for FakeArchive {
    fn fetch(
        &self,
        location: Location,
        from: Date,
        to: Date,
    ) -> impl Future<Output = Result<Vec<Slot>, Error>> + Send {
        self.calls.send((Instant::now(), location, from, to)).ok();
        if self.fail.lock().unwrap().pop() == Some(true) {
            return std::future::ready(Err(Error::Fetch("refused".into())));
        }
        let day = |s: &Slot| {
            let at = jiff::Timestamp::try_from(s.target).ok()?;
            Some(at.to_zoned(jiff::tz::TimeZone::UTC).date())
        };
        let slots = self
            .slots
            .iter()
            .filter(|s| day(s).is_some_and(|d| (from..=to).contains(&d)))
            .copied()
            .collect();
        std::future::ready(Ok(slots))
    }

    fn year(
        &self,
        _location: Location,
        year: i16,
    ) -> impl Future<Output = Result<Vec<Weather>, Error>> + Send {
        if self.fail.lock().unwrap().pop() == Some(true) {
            return std::future::ready(Err(Error::Fetch("refused".into())));
        }
        let given = self
            .years
            .as_ref()
            .is_some_and(|years| years.contains(&year));
        std::future::ready(Ok(if given { hourly(year) } else { Vec::new() }))
    }
}

/// The UTC year `year` hourly, stamped at each hour's middle: light from 06:00 to 18:00 peaking
/// at noon, a little brighter and warmer each year.
fn hourly(year: i16) -> Vec<Weather> {
    let second = |y: i16| {
        jiff::civil::date(y, 1, 1)
            .to_zoned(jiff::tz::TimeZone::UTC)
            .unwrap()
            .timestamp()
            .as_second()
    };
    let (start, end) = (second(year), second(year + 1));
    let lift = f64::from(year - 2000) / 100.0;
    (start..end)
        .step_by(3600)
        .map(|hour| {
            let unix = hour + 1800;
            let of_day = f64::from(i32::try_from(unix.rem_euclid(86_400)).unwrap()) / 3600.0;
            let sun = (std::f64::consts::PI * (of_day - 6.0) / 12.0)
                .sin()
                .max(0.0);
            Weather {
                unix,
                ghi: 700.0 * sun * (1.0 + lift),
                dni: 600.0 * sun,
                dhi: 100.0 * sun,
                temperature: 10.0f64.mul_add(lift, 10.0),
                wind: Some(2.0),
            }
        })
        .collect()
}
