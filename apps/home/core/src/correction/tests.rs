//! The learner through storage, on the recorded Open-Meteo archive answer for Berlin on
//! 2026-06-20 and 21 (`fixtures/open-meteo-archive.json`). The modelled hours come from the solar
//! forecast run on the same weather, so measured and modelled agree to its 1 W step.

use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use jiff::tz::TimeZone;
use sunreye_profile::{Profile, RoleKind, Unit};
use tokio::sync::watch;
use tokio::time::Instant;

use super::{Corrections, Learner};
use crate::bus::{Bus, DeviceId};
use crate::layout::{Datasheet, Draft, Inverters, Layouts, StringDraft, Wiring};
use crate::location::Location;
use crate::solar::SolarForecast;
use crate::storage::{ChangePoint, Issue, Keep, Policy, Storage};
use crate::weather::fake::FakeArchive;
use crate::weather::{self, Past, Slot};

const INVERTER: DeviceId = DeviceId(1);
const WEATHER: DeviceId = DeviceId(3);
const HOUR: u64 = 3600;
const DAY: u64 = 24 * HOUR;
/// 2026-06-20 00:00 UTC, the archive's first hour.
const FIRST: u64 = 1_781_913_600;
/// 2026-06-24 12:00 UTC: 2026-06-21 is the last settled day.
const NOW: u64 = FIRST + 4 * DAY + 12 * HOUR;
const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};

fn at(seconds: u64) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(seconds)
}

fn seconds(time: SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH).unwrap().as_secs()
}

fn berlin() -> TimeZone {
    TimeZone::get("Europe/Berlin").unwrap()
}

fn archive() -> Vec<Slot> {
    weather::parse_archive(include_str!("../../fixtures/open-meteo-archive.json")).unwrap()
}

/// One quantity of a slot.
type Value = fn(&Slot) -> f64;

struct Plant {
    _dir: tempfile::TempDir,
    bus: Bus,
    storage: Storage,
    layouts: Layouts,
}

/// Berlin, the owner's Deye as device 1 with 16 modules of 400 Wp facing south on input 1.
async fn plant() -> Plant {
    plant_of(None).await
}

/// The Deye family, declaring an AC `rating` in place of its 20 kW when given.
fn deye(rating: Option<f64>) -> Profile {
    let mut family: serde_json::Value =
        serde_json::from_str(include_str!("../../../../../profiles/deye-sg05lp3.json")).unwrap();
    if let Some(rating) = rating {
        family["inverter"]["acRating"] = rating.into();
        // No variant may exceed its base.
        family["variants"] = serde_json::json!([]);
    }
    Profile::load(&family.to_string()).unwrap()
}

/// [`plant`] with the Deye declaring an AC `rating` in place of its 20 kW, when given.
async fn plant_of(rating: Option<f64>) -> Plant {
    let dir = tempfile::tempdir().unwrap();
    let bus = Bus::default();
    let storage = Storage::open(&dir.path().join("core.sqlite"), UNIX_EPOCH, "UTC", &bus).unwrap();
    let deye = deye(rating);
    let inverters: Inverters = std::iter::once((INVERTER, Arc::new(deye))).collect();
    let layouts = Layouts::new(storage.database(), inverters);
    let datasheet = Datasheet {
        name: "fixture".into(),
        pmax: 400.0,
        vmp: 34.0,
        imp: 11.76,
        voc: 41.0,
        isc: 12.5,
        power_coefficient: -0.35,
        voltage_coefficient: -0.27,
        current_coefficient: 0.05,
        width: 1.134,
        height: 1.722,
        bypass_diodes: 3,
    };
    let string = StringDraft {
        id: None,
        wiring: Wiring {
            name: "south".into(),
            datasheet,
            module_type: None,
            device: INVERTER.0,
            input: 1,
            modules: 16,
            optimized: 0,
            optimizer_type: None,
            tilt: 35.0,
            azimuth: 0.0,
            loss: 2.0,
        },
    };
    layouts
        .change(at(0), Draft::new(vec![string]), at(0))
        .await
        .unwrap();
    Plant {
        _dir: dir,
        bus,
        storage,
        layouts,
    }
}

/// [`plant`] with the scene of a saved document in place of the string by form: two strings in
/// parallel on input 1, one of them under a tower where `shaded`.
async fn plant_drawn(shaded: bool) -> Plant {
    let dir = tempfile::tempdir().unwrap();
    let bus = Bus::default();
    let storage = Storage::open(&dir.path().join("core.sqlite"), UNIX_EPOCH, "UTC", &bus).unwrap();
    let inverters: Inverters = std::iter::once((INVERTER, Arc::new(deye(None)))).collect();
    let layouts = Layouts::new(storage.database(), inverters);
    layouts
        .draw(at(0), &crate::solar::scenes::document(shaded), at(0))
        .await
        .unwrap();
    Plant {
        _dir: dir,
        bus,
        storage,
        layouts,
    }
}

impl Plant {
    /// The solar forecast of `role` on the archive's weather, by hour, in watts.
    async fn modelled(&self, role: &str, index: Option<u32>) -> BTreeMap<u64, f64> {
        let slots = archive();
        let quantities: [(&str, Value); 4] = [
            ("weather.ghi", |s| s.ghi),
            ("weather.dni", |s| s.dni),
            ("weather.dhi", |s| s.dhi),
            ("weather.temperature", |s| s.temperature),
        ];
        for (name, value) in quantities {
            let issue = Issue {
                issued: at(FIRST - DAY),
                step: 0.1,
                values: slots.iter().map(|s| (s.target, value(s))).collect(),
                keep: Keep::Ahead,
            };
            let series = self.bus.intern(name, None);
            self.storage.forecast(WEATHER, series, issue).await.unwrap();
        }
        let issue = Issue {
            issued: at(FIRST - DAY),
            step: 0.01,
            values: slots.iter().map(|s| (s.target, s.wind.unwrap())).collect(),
            keep: Keep::Ahead,
        };
        let wind = self.bus.intern("weather.wind", None);
        self.storage.forecast(WEATHER, wind, issue).await.unwrap();
        SolarForecast::new(self.layouts.clone(), WEATHER, &self.bus)
            .refresh(&self.storage, &HashMap::new(), BERLIN, at(FIRST))
            .await
            .unwrap();
        let series = self.bus.intern(role, index);
        let forecasts = self
            .storage
            .forecasts(INVERTER, series, at(FIRST), at(FIRST + 2 * DAY))
            .await
            .unwrap();
        forecasts
            .into_iter()
            .map(|f| (seconds(f.target), f.value))
            .collect()
    }

    /// Stores hourly means of `role` at `index` in the forecast's 1 W step: `measured` of each
    /// hour's modelled mean, the mean of the model at the hour's start and end.
    async fn measure(
        &self,
        role: &str,
        index: Option<u32>,
        modelled: &BTreeMap<u64, f64>,
        measured: impl Fn(f64) -> f64,
    ) {
        let series = self.bus.intern(role, index);
        let policy = Policy::new(
            RoleKind::Measurement,
            Some(Unit::Watt),
            1.0,
            Duration::from_secs(10),
        );
        self.storage
            .declare(INVERTER, series, policy)
            .await
            .unwrap();
        let mut points: Vec<ChangePoint> = hourly(modelled)
            .map(|(hour, mean)| ChangePoint {
                time: at(hour),
                value: Some(measured(mean)),
            })
            .collect();
        let end = at(FIRST + 2 * DAY - HOUR);
        points.push(ChangePoint {
            time: end,
            value: None,
        });
        self.storage
            .replace(
                INVERTER,
                series,
                at(FIRST)..end + Duration::from_secs(1),
                points,
            )
            .await
            .unwrap();
        // Hours are rolled up once the clock has passed them.
        self.storage.tick(at(NOW)).await.unwrap();
    }

    fn learner(&self, archive: FakeArchive) -> Learner<FakeArchive> {
        Learner::new(
            Arc::new(Past::new(archive, WEATHER, &self.bus)),
            WEATHER,
            self.layouts.clone(),
            &self.storage,
        )
    }
}

/// Each hour's start and its modelled mean, the mean of the model at its start and end.
fn hourly(modelled: &BTreeMap<u64, f64>) -> impl Iterator<Item = (u64, f64)> + '_ {
    modelled.iter().filter_map(|(&hour, &start)| {
        Some((hour, f64::midpoint(start, *modelled.get(&(hour + HOUR))?)))
    })
}

/// The plant-local hours of the cells learned for input 1, each with its ratio and weight.
async fn learned(learner: &Learner<FakeArchive>) -> Vec<(u8, u8, f64, f64)> {
    learner
        .grid(INVERTER, 1)
        .await
        .unwrap()
        .cells()
        .map(|(month, hour, cell)| (month, hour, cell.ratio, cell.weight))
        .collect()
}

#[tokio::test]
async fn an_input_learns_its_measured_share_of_the_model_by_plant_local_hour() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    // Ignored while the input is measured.
    plant
        .measure("pv.power", None, &modelled, |w| 0.5 * w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);

    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();

    let cells = learned(&learner).await;
    let hours: Vec<u8> = cells.iter().map(|c| c.1).collect();
    // From 06:00 to 19:00 Berlin summer time; earlier and later the model is under 3 % of
    // 6.4 kWp, and at noon over 85 %.
    assert!(hours.contains(&6) && hours.contains(&19), "{hours:?}");
    assert!(!hours.contains(&3) && !hours.contains(&22), "{hours:?}");
    let two_days = 1.0 + (-1.0f64 / 30.0).exp2();
    for (month, hour, ratio, weight) in cells {
        assert_eq!(month, 6);
        assert!((ratio - 0.8).abs() < 1e-2, "{hour}: {ratio}");
        assert!(
            (weight - 1.0).abs() < 1e-9 || (weight - two_days).abs() < 1e-9,
            "{hour}: {weight}"
        );
    }
}

#[tokio::test]
async fn an_occluder_in_the_saved_document_makes_the_input_read_stronger_than_the_model() {
    // What the plant made unshaded, measured; the saved document's tower is what the model knows.
    let modelled = plant_drawn(false)
        .await
        .modelled("pv.mppt.power", Some(1))
        .await;
    let plant = plant_drawn(true).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);

    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();

    let ratios: Vec<f64> = learned(&learner).await.iter().map(|c| c.2).collect();
    let most = ratios.iter().copied().fold(0.0, f64::max);
    assert!(most > 1.2, "{ratios:?}");
}

#[tokio::test]
async fn an_input_without_its_own_power_learns_against_the_inverters() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.power", None).await;
    plant
        .measure("pv.power", None, &modelled, |w| 0.7 * w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);

    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();

    let cells = learned(&learner).await;
    assert_ne!(cells, []);
    for (_, hour, ratio, _) in cells {
        assert!((ratio - 0.7).abs() < 1e-2, "{hour}: {ratio}");
    }
}

#[tokio::test]
async fn hours_with_the_inverter_at_its_ac_limit_are_skipped() {
    const LIMIT: f64 = 2000.0;
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    plant
        .measure("pv.power", None, &modelled, |w| (0.8 * w).min(LIMIT))
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);

    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();

    let local = |hour: u64| {
        let time = jiff::Timestamp::from_second(i64::try_from(hour).unwrap()).unwrap();
        u8::try_from(time.to_zoned(berlin()).hour()).unwrap()
    };
    // Each local hour's days: clipped, or clearly under the limit; none near the limit or 85 % of
    // nameplate, where either rule may skip it.
    let mut days: BTreeMap<u8, Vec<Option<bool>>> = BTreeMap::new();
    for (hour, mean) in hourly(&modelled) {
        let clipped = 0.8 * mean >= LIMIT && mean < 5000.0;
        let known = clipped || (300.0..2000.0).contains(&mean);
        days.entry(local(hour))
            .or_default()
            .push(known.then_some(clipped));
    }
    let weights: BTreeMap<u8, f64> = learned(&learner).await.iter().map(|c| (c.1, c.3)).collect();
    let mut checked = (0, 0);
    for (hour, days) in days {
        let Some(days) = days.into_iter().collect::<Option<Vec<bool>>>() else {
            continue;
        };
        match days.iter().filter(|clipped| !**clipped).count() {
            0 => {
                checked.0 += 1;
                assert!(!weights.contains_key(&hour), "{hour} learned");
            }
            1 => {
                checked.1 += 1;
                assert_eq!(weights.get(&hour), Some(&1.0), "{hour}: one day clipped");
            }
            _ => {}
        }
    }
    assert!(checked.0 > 0 && checked.1 > 0, "{checked:?}");
}

/// The model the learner compares against is not capped at the AC rating, or an hour clipped at
/// the rating would never be modelled above the peak it was measured at.
#[tokio::test]
async fn hours_clipped_at_the_declared_ac_rating_are_skipped() {
    const RATING: f64 = 3000.0;
    // 20 kW never caps this string, so its forecast is the model.
    let modelled = plant().await.modelled("pv.mppt.power", Some(1)).await;
    let plant = plant_of(Some(RATING)).await;
    for (role, index) in [("pv.mppt.power", Some(1)), ("pv.power", None)] {
        plant
            .measure(role, index, &modelled, |w| w.min(RATING))
            .await;
    }
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);

    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();

    let local = |hour: u64| {
        let time = jiff::Timestamp::from_second(i64::try_from(hour).unwrap()).unwrap();
        u8::try_from(time.to_zoned(berlin()).hour()).unwrap()
    };
    // Clipped, and clear of 85 % of the 6.4 kWp nameplate, which skips an hour by itself.
    let clipped: Vec<u8> = hourly(&modelled)
        .filter(|(_, mean)| (3050.0..5000.0).contains(mean))
        .map(|(hour, _)| local(hour))
        .collect();
    let unclipped: Vec<u8> = hourly(&modelled)
        .filter(|(_, mean)| *mean < 3050.0)
        .map(|(hour, _)| local(hour))
        .collect();
    let cells: Vec<u8> = learned(&learner).await.iter().map(|c| c.1).collect();
    let only_clipped: Vec<_> = clipped.iter().filter(|h| !unclipped.contains(h)).collect();
    assert!(!only_clipped.is_empty(), "{clipped:?} {unclipped:?}");
    for hour in only_clipped {
        assert!(!cells.contains(hour), "{hour} learned: {cells:?}");
    }
    // Hours under the rating still learn.
    assert!(cells.contains(&8), "{cells:?}");
}

#[tokio::test]
async fn a_learned_day_is_not_fetched_again_and_an_unsettled_one_is_retried() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    let (archive, mut calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);
    let day = |d: u64| {
        let time = jiff::Timestamp::from_second(i64::try_from(FIRST + d * DAY).unwrap()).unwrap();
        time.to_zoned(TimeZone::UTC).date()
    };
    let learn = async |now: u64| {
        learner
            .learn(&plant.storage, BERLIN, &berlin(), at(now))
            .await
            .unwrap();
    };

    learn(NOW).await;
    learn(NOW).await;
    learn(NOW + DAY).await;
    learn(NOW + DAY).await;

    let mut asked = Vec::new();
    while let Ok((_, _, from, to)) = calls.try_recv() {
        asked.push((from, to));
    }
    // The first run reaches 90 days back; 2026-06-22 has no archive weather yet.
    let back = day(1).checked_sub(jiff::Span::new().days(90)).unwrap();
    assert_eq!(asked, [(back, day(1)), (day(2), day(2)), (day(2), day(2))]);
}

#[tokio::test(start_paused = true)]
async fn it_learns_once_the_plant_has_a_location_and_twice_a_day_from_then() {
    let plant = plant().await;
    let (archive, mut calls) = FakeArchive::new(Vec::new());
    let learner = plant.learner(archive);
    let (location, watched) = watch::channel(None);
    let (_zone, zone) = watch::channel(berlin());
    let start = Instant::now();
    let clock = move || at(NOW) + (Instant::now() - start);

    let mut seen = Vec::new();
    tokio::select! {
        () = learner.run(&plant.storage, watched, zone, clock) => panic!("the learner stopped"),
        () = async {
            tokio::time::sleep(Duration::from_hours(13)).await;
            location.send_replace(Some(BERLIN));
            for _ in 0..3 {
                seen.push(calls.recv().await.unwrap().0 - start);
            }
        } => {}
    }

    assert_eq!(
        seen,
        [
            Duration::from_hours(13),
            Duration::from_hours(25),
            Duration::from_hours(37)
        ]
    );
}

#[tokio::test]
async fn each_input_reports_its_grid_and_the_last_30_days_its_learner_measured_against_the_model() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);
    learner
        .learn(&plant.storage, BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();
    // No archive under this device: a read that ran the model would compare nothing.
    let corrections = Corrections::new(plant.layouts.clone(), DeviceId(99), &plant.storage);

    let reports = corrections.report(true).await.unwrap();

    let [report] = reports.as_slice() else {
        panic!("{} inputs", reports.len());
    };
    assert_eq!((report.device, report.input), (INVERTER, 1));
    assert_eq!(report.grid, learner.grid(INVERTER, 1).await.unwrap());
    let unplaced = corrections.report(false).await.unwrap();
    assert_eq!(unplaced[0].recent, None);
    let recent = report.recent.unwrap();
    // Two June days of 6.4 kWp: tens of kWh.
    assert!(recent.modelled > 10.0, "{recent:?}");
    assert!(
        (recent.measured / recent.modelled - 0.8).abs() < 1e-2,
        "{recent:?}"
    );
}

#[tokio::test]
async fn without_a_location_or_readings_nothing_is_compared() {
    let plant = plant().await;
    let corrections = Corrections::new(plant.layouts.clone(), WEATHER, &plant.storage);

    let unplaced = corrections.report(false).await.unwrap();
    corrections
        .refresh(BERLIN, &berlin(), at(NOW))
        .await
        .unwrap();
    let unread = corrections.report(true).await.unwrap();

    for reports in [unplaced, unread] {
        let [report] = reports.as_slice() else {
            panic!("{} inputs", reports.len());
        };
        assert_eq!(report.grid, super::Grid::default());
        assert_eq!(report.recent, None);
    }
}

#[tokio::test]
async fn a_clock_between_seconds_still_compares_the_stored_hours() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);
    let corrections = Corrections::new(plant.layouts.clone(), WEATHER, &plant.storage);

    let now = at(NOW) + Duration::from_millis(500);
    learner
        .learn(&plant.storage, BERLIN, &berlin(), now)
        .await
        .unwrap();

    let reports = corrections.report(true).await.unwrap();
    let recent = reports[0].recent.expect("no hour compared");
    assert!(
        (recent.measured / recent.modelled - 0.8).abs() < 1e-2,
        "{recent:?}"
    );
}

#[tokio::test(start_paused = true)]
async fn a_layout_change_stores_the_last_30_days_again_at_once() {
    let plant = plant().await;
    let modelled = plant.modelled("pv.mppt.power", Some(1)).await;
    plant
        .measure("pv.mppt.power", Some(1), &modelled, |w| 0.8 * w)
        .await;
    let (archive, _calls) = FakeArchive::new(archive());
    let learner = plant.learner(archive);
    let (_location, located) = watch::channel(Some(BERLIN));
    let (_zone, zone) = watch::channel(berlin());
    let corrections = Corrections::new(plant.layouts.clone(), WEATHER, &plant.storage);
    let stored = async || {
        let reports = corrections.report(true).await.unwrap();
        reports.first().and_then(|r| r.recent).map(|r| r.modelled)
    };
    let changed = async |from: Option<f64>| loop {
        if let Some(now) = stored().await
            && Some(now) != from
        {
            return now;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    };

    let (before, after) = tokio::select! {
        () = learner.run(&plant.storage, located, zone, || at(NOW)) => panic!("the learner stopped"),
        found = tokio::time::timeout(Duration::from_secs(10), async {
            let before = changed(None).await;
            // The same string with half its modules, from the start.
            let mut string = plant.layouts.versions().await.unwrap()[0].strings[0].clone();
            string.wiring.modules = 8;
            let draft = StringDraft { id: Some(string.id), wiring: string.wiring };
            plant.layouts.change(at(0), Draft::new(vec![draft]), at(NOW)).await.unwrap();
            (before, changed(Some(before)).await)
        }) => found.expect("the last 30 days were not stored again"),
    };

    assert!((after / before - 0.5).abs() < 0.05, "{before} → {after}");
}
