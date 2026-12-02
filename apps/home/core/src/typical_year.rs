//! The rounded location's typical year (ADR 17, ADR 37), served to the admin alone.
//!
//! Made once per location from the archive's last twenty whole UTC years and split into half
//! hours, then kept; the browser runs a year's results on it and fetches no weather.
//!
//! The module owns the `typical_year` table.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, SystemTime};

use axum::extract::State;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};
use sunreye_pv::{FEWEST_YEARS, Weather, split_hours, typical_year};
use tokio::sync::watch;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Code, Problem, ProblemDetails, internal};
use crate::location::{Location, PlantLocation};
use crate::storage::{self, Database};
use crate::weather::{Archive, Error};

const NONE: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::LocationNone,
};
const PENDING: Problem = Problem {
    status: StatusCode::CONFLICT,
    code: Code::TypicalYearPending,
};
const SHORT: Problem = Problem {
    status: StatusCode::CONFLICT,
    code: Code::TypicalYearArchive,
};
/// The archive's hourly years, from which the months are picked at the hour (ADR 17).
const HOUR: i64 = 3600;
/// A year's run takes the typical year at half hours (ADR 17, amended for #1008).
const HALF: i64 = 1800;
/// How many years back the newest twenty whole ones are sought: the last may not be settled.
const CANDIDATES: i16 = 25;
/// How often a year is asked before the make fails and waits.
const ATTEMPTS: usize = 3;
const BACKOFF: Duration = Duration::from_secs(60);
const LONGEST: Duration = Duration::from_secs(3600);

/// A typical year at half hours: the scene's `Steps` (ADR 37), so the browser hands it to a
/// year's run as it is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct HalfHours {
    /// Seconds since 1970, UTC: 2001's first half hour's middle.
    pub start: i64,
    /// Seconds.
    pub step: i64,
    /// W/m².
    pub ghi: Vec<f64>,
    pub dni: Vec<f64>,
    pub dhi: Vec<f64>,
    /// °C.
    pub temperature: Vec<f64>,
    /// m/s, each null where unknown.
    pub wind: Vec<Option<f64>>,
}

/// The rounded location's typical year, stamped in 2001.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct TypicalYear {
    /// The location to 0.01°, as it leaves the home.
    pub latitude: f64,
    pub longitude: f64,
    /// The past year each month, January first, comes from.
    pub sources: Vec<i64>,
    pub weather: HalfHours,
}

/// What is kept for a location.
#[derive(Debug, Clone, PartialEq)]
pub enum Made {
    Year(TypicalYear),
    /// Not yet made: "wird berechnet".
    Pending,
    /// The archive had this many whole years of the twenty needed.
    Short(usize),
}

/// The typical years' feature module; clones share one store.
#[derive(Debug, Clone)]
pub struct TypicalYears {
    database: Database,
    /// Locations whose archive was short, by their rounded degrees' bits, and how many years it
    /// had: an archive grows, so a restart asks again.
    short: Arc<Mutex<BTreeMap<(u64, u64), usize>>>,
}

impl TypicalYears {
    #[must_use]
    pub fn open(database: Database) -> Self {
        Self {
            database,
            short: Arc::default(),
        }
    }

    /// What is kept for `location`'s rounding.
    ///
    /// # Errors
    /// Storage failed.
    pub async fn made(&self, location: Location) -> Result<Made, storage::Error> {
        let at = location.rounded();
        if let Some(&years) = self
            .short
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(&key(at))
        {
            return Ok(Made::Short(years));
        }
        Ok(self.kept(at).await?.map_or(Made::Pending, Made::Year))
    }

    /// Makes and keeps `location`'s typical year from the newest twenty whole UTC years of the
    /// twenty-five before `this_year`, unless one is kept.
    ///
    /// # Errors
    /// The archive or storage failed.
    pub async fn make(
        &self,
        archive: &impl Archive,
        location: Location,
        this_year: i16,
    ) -> Result<(), Error> {
        let at = location.rounded();
        if self.kept(at).await?.is_some() {
            return Ok(());
        }
        let mut years = Vec::with_capacity(FEWEST_YEARS);
        let candidates = (this_year.saturating_sub(CANDIDATES)..this_year).rev();
        for year in candidates {
            if years.len() == FEWEST_YEARS {
                break;
            }
            let samples = asked(archive, at, year).await?;
            if whole(&samples, year) {
                years.push(samples);
            }
        }
        // Oldest first, as the archive's years run.
        years.reverse();
        if years.len() < FEWEST_YEARS {
            self.short
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .insert(key(at), years.len());
            return Ok(());
        }
        let made = tokio::task::spawn_blocking(move || typical(&years, at))
            .await
            .map_err(|e| Error::Fetch(e.to_string()))??;
        let text = serde_json::to_string(&made).map_err(|_| Error::Format)?;
        self.database
            .run(move |db| {
                db.execute(
                    "INSERT OR REPLACE INTO typical_year (latitude, longitude, year)
                     VALUES (?1, ?2, ?3)",
                    params![at.latitude, at.longitude, text],
                )
            })
            .await?;
        self.short
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(&key(at));
        Ok(())
    }

    /// Makes the typical year of each location set, once; a failed fetch is retried after a wait
    /// that doubles up to an hour, or at once when the location changes. Returns once storage or
    /// the location stops.
    pub async fn run(
        &self,
        archive: impl Archive,
        mut location: watch::Receiver<Option<Location>>,
        clock: impl Fn() -> SystemTime,
    ) {
        let mut wait = BACKOFF;
        while let Some(at) = location
            .wait_for(Option::is_some)
            .await
            .ok()
            .and_then(|at| *at)
        {
            let made = self.make(&archive, at, this_year(clock())).await;
            let Some(next) = after(made, wait, &mut location).await else {
                return;
            };
            wait = next;
        }
    }

    /// The typical year route.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new().routes(routes!(served))
    }

    async fn kept(&self, at: Location) -> Result<Option<TypicalYear>, storage::Error> {
        let text = self
            .database
            .run(move |db| {
                db.query_row(
                    "SELECT year FROM typical_year WHERE latitude = ?1 AND longitude = ?2",
                    params![at.latitude, at.longitude],
                    |row| row.get::<_, String>(0),
                )
                .optional()
            })
            .await?;
        // A year kept at another step, as at quarter hours before #1008, is made again.
        let year = text.and_then(|text| serde_json::from_str::<TypicalYear>(&text).ok());
        Ok(year.filter(|year| year.weather.step == HALF))
    }
}

/// UTC year `year` at `at`, asked up to [`ATTEMPTS`] times: the archive leaves some requests
/// unanswered.
async fn asked(archive: &impl Archive, at: Location, year: i16) -> Result<Vec<Weather>, Error> {
    let mut failed = None;
    for _ in 0..ATTEMPTS {
        match archive.year(at, year).await {
            Err(Error::Fetch(e)) => failed = Some(Error::Fetch(e)),
            answered => return answered,
        }
    }
    Err(failed.unwrap_or(Error::Format))
}

/// Waits after a make for the location's next change, or after a failure `wait` at most, and
/// answers the next failure's wait; none once storage or the location stops.
async fn after(
    made: Result<(), Error>,
    wait: Duration,
    location: &mut watch::Receiver<Option<Location>>,
) -> Option<Duration> {
    match made {
        Ok(()) => location.changed().await.ok().map(|()| BACKOFF),
        Err(Error::Storage(storage::Error::Stopped)) => None,
        Err(e) => {
            tracing::warn!("typical year: {e}");
            let waited = tokio::select! {
                () = tokio::time::sleep(wait) => true,
                changed = location.changed() => changed.is_ok(),
            };
            waited.then(|| (wait * 2).min(LONGEST))
        }
    }
}

const fn key(at: Location) -> (u64, u64) {
    (at.latitude.to_bits(), at.longitude.to_bits())
}

/// The UTC year of `now`.
fn this_year(now: SystemTime) -> i16 {
    jiff::Timestamp::try_from(now).map_or(1970, |at| at.to_zoned(jiff::tz::TimeZone::UTC).year())
}

/// Whether `samples` are UTC year `year` whole: every hour, stamped at its middle.
fn whole(samples: &[Weather], year: i16) -> bool {
    let second = |y: i16| {
        jiff::civil::date(y, 1, 1)
            .to_zoned(jiff::tz::TimeZone::UTC)
            .map_or(0, |at| at.timestamp().as_second())
    };
    let (start, end) = (second(year), second(year.saturating_add(1)));
    let hours = usize::try_from((end - start) / HOUR).unwrap_or(0);
    samples.len() == hours
        && samples
            .iter()
            .zip(0..)
            .all(|(sample, k)| sample.unix == start + HOUR / 2 + k * HOUR)
}

/// The typical year of `years` at `at`, at half hours.
fn typical(years: &[Vec<Weather>], at: Location) -> Result<TypicalYear, Error> {
    let picked = typical_year(years, HOUR).map_err(|_| Error::Format)?;
    let halves = split_hours(
        &picked.weather,
        sunreye_pv::Location {
            latitude: at.latitude,
            longitude: at.longitude,
        },
        2,
    );
    let start = halves.first().map_or(0, |first| first.unix);
    let even = halves
        .iter()
        .zip(0..)
        .all(|(half, k)| half.unix == start + k * HALF);
    if !even {
        return Err(Error::Format);
    }
    let column = |of: fn(&Weather) -> f64| halves.iter().map(of).collect();
    Ok(TypicalYear {
        latitude: at.latitude,
        longitude: at.longitude,
        sources: picked.sources.to_vec(),
        weather: HalfHours {
            start,
            step: HALF,
            ghi: column(|w| w.ghi),
            dni: column(|w| w.dni),
            dhi: column(|w| w.dhi),
            temperature: column(|w| w.temperature),
            wind: halves.iter().map(|w| w.wind).collect(),
        },
    })
}

type Served = State<(PlantLocation, TypicalYears)>;

/// The plant's rounded location's typical year at half hours (ADR 17), made once per location
/// and kept. Without a location, `location.none`; while it is made, `typical-year.pending`; with
/// fewer than twenty whole years in the archive, `typical-year.archive`.
#[utoipa::path(get, path = "/api/v1/typical-year", responses(
    (status = 200, body = TypicalYear),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn served(State((location, years)): Served) -> Result<Response, Problem> {
    let at = (*location.watch().borrow()).ok_or(NONE)?;
    match years.made(at).await.map_err(internal)? {
        Made::Year(year) => {
            let body = serde_json::to_vec(&year).map_err(internal)?;
            Ok(([(header::CONTENT_TYPE, "application/json")], body).into_response())
        }
        Made::Pending => Err(PENDING),
        Made::Short(_) => Err(SHORT),
    }
}

#[cfg(test)]
mod tests;
