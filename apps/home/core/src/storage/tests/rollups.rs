//! Hourly and daily rollups through the storage interface.

use std::path::Path;
use std::time::{Duration, SystemTime};

use sunreye_profile::RoleKind;

use super::{DEVICE, Plant, at, epoch, policy};
use crate::bus::{DeviceId, Reading, SeriesId};
use crate::storage::{Aggregate, ChangePoint, Policy, Rollup, Storage, Tier};

/// A measurement rollup as hours from `T0`, hours covered, mean, min, max and integral.
type Measured = (f64, f64, f64, f64, f64, f64);

fn round(v: f64) -> f64 {
    (v * 1e3).round() / 1e3
}

fn hours(time: SystemTime) -> f64 {
    let base = at(0.0);
    match time.duration_since(base) {
        Ok(d) => round(d.as_secs_f64() / 3600.0),
        Err(e) => -round(e.duration().as_secs_f64() / 3600.0),
    }
}

pub(super) fn measured(rollups: &[Rollup]) -> Vec<Measured> {
    rollups
        .iter()
        .map(|r| match r.aggregate {
            Aggregate::Measurement {
                duration,
                mean,
                min,
                max,
                integral,
            } => (
                hours(r.start),
                round(duration.as_secs_f64() / 3600.0),
                round(mean),
                round(min),
                round(max),
                round(integral),
            ),
            Aggregate::Counter { .. } | Aggregate::Held { .. } => panic!("no measurement rollup"),
        })
        .collect()
}

/// A counter rollup as hours from `T0`, first, last and delta.
pub(super) fn counted(rollups: &[Rollup]) -> Vec<(f64, f64, f64, f64)> {
    rollups
        .iter()
        .map(|r| match r.aggregate {
            Aggregate::Counter { first, last, delta } => {
                (hours(r.start), round(first), round(last), round(delta))
            }
            Aggregate::Measurement { .. } | Aggregate::Held { .. } => panic!("no counter rollup"),
        })
        .collect()
}

pub(super) async fn rollups(
    storage: &Storage,
    series: SeriesId,
    tier: Tier,
    from: f64,
    to: f64,
) -> Vec<Rollup> {
    storage
        .rollups(DEVICE, series, tier, at(from)..at(to))
        .await
        .unwrap()
}

/// `count` readings, every `every` seconds from `from`.
fn steady(from: f64, count: u32, every: f64, value: impl Fn(f64) -> f64) -> Vec<(f64, f64)> {
    (0..count)
        .map(|i| {
            let t = f64::from(i).mul_add(every, from);
            (t, value(t))
        })
        .collect()
}

#[tokio::test]
async fn hourly_rollups_are_cut_on_utc_hours() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant.open(&dir.path().join("h.sqlite"), epoch()).await;
    // 1000 W, then 2000 W from half past the first hour, into a third hour.
    let readings = steady(0.0, 1460, 5.0, |t| if t < 1800.0 { 1000.0 } else { 2000.0 });
    plant.record(&storage, &readings).await;

    assert_eq!(
        measured(&rollups(&storage, plant.power, Tier::Hour, 0.0, 86_400.0).await),
        [
            (0.0, 1.0, 1500.0, 1000.0, 2000.0, 1500.0),
            (1.0, 1.0, 2000.0, 2000.0, 2000.0, 2000.0),
            // The open third hour, to the latest reading.
            (2.0, 0.026, 2000.0, 2000.0, 2000.0, 52.778),
        ]
    );
}

#[tokio::test]
async fn todays_rollup_runs_to_the_latest_reading() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant.open(&dir.path().join("t.sqlite"), epoch()).await;
    // 1000 W for an hour and a half; the second hour is still open, its last minute unflushed.
    let readings = steady(0.0, 1081, 5.0, |_| 1000.0);
    plant.record(&storage, &readings).await;

    let day = rollups(&storage, plant.power, Tier::Day, -43_200.0, 43_200.0).await;

    assert_eq!(
        measured(&day),
        [(-12.0, 1.5, 1000.0, 1000.0, 1000.0, 1500.0)]
    );
}

#[tokio::test]
async fn the_open_hours_rollup_runs_to_the_latest_reading() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant.open(&dir.path().join("t.sqlite"), epoch()).await;
    // 1000 W for an hour and a half; the second hour is still open, its last minute unflushed.
    let readings = steady(0.0, 1081, 5.0, |_| 1000.0);
    plant.record(&storage, &readings).await;

    let hours = rollups(&storage, plant.power, Tier::Hour, 0.0, 7200.0).await;

    assert_eq!(
        measured(&hours),
        [
            (0.0, 1.0, 1000.0, 1000.0, 1000.0, 1000.0),
            (1.0, 0.5, 1000.0, 1000.0, 1000.0, 500.0)
        ]
    );
}

/// 2026-10-24 00:00 in Berlin (CEST, UTC+2), in seconds from `T0`.
const BERLIN_OCT_24: f64 = 1_792_792_800.0 - 1_787_745_600.0;
/// 2026-03-28 00:00 in Berlin (CET, UTC+1), in seconds from `T0`.
const BERLIN_MAR_28: f64 = 1_774_652_400.0 - 1_787_745_600.0;

async fn berlin_days(path: &Path, first: f64) -> Vec<Measured> {
    let plant = Plant::new();
    let storage = Storage::open(path, epoch(), "Europe/Berlin", &plant.bus).unwrap();
    // Hourly readings keep the test fast; the gap threshold is three cadences.
    let hourly = Policy {
        cadence: Duration::from_secs(3600),
        ..policy()
    };
    storage.declare(DEVICE, plant.power, hourly).await.unwrap();
    // A steady 1 kW over three local days and a bit.
    let readings = steady(first, 74, 3600.0, |_| 1000.0);
    plant.record(&storage, &readings).await;
    let to = 2.5f64.mul_add(86_400.0, first);
    measured(&rollups(&storage, plant.power, Tier::Day, first, to).await)
}

#[tokio::test]
async fn a_25_hour_day_rolls_up_25_hours() {
    let dir = tempfile::tempdir().unwrap();
    let start = BERLIN_OCT_24;
    let h = start / 3600.0;
    assert_eq!(
        berlin_days(&dir.path().join("d.sqlite"), start).await,
        [
            (h, 24.0, 1000.0, 1000.0, 1000.0, 24_000.0),
            (h + 24.0, 25.0, 1000.0, 1000.0, 1000.0, 25_000.0),
            (h + 49.0, 24.0, 1000.0, 1000.0, 1000.0, 24_000.0),
        ]
    );
}

#[tokio::test]
async fn a_23_hour_day_rolls_up_23_hours() {
    let dir = tempfile::tempdir().unwrap();
    let start = BERLIN_MAR_28;
    let h = start / 3600.0;
    assert_eq!(
        berlin_days(&dir.path().join("d.sqlite"), start).await,
        [
            (h, 24.0, 1000.0, 1000.0, 1000.0, 24_000.0),
            (h + 24.0, 23.0, 1000.0, 1000.0, 1000.0, 23_000.0),
            (h + 47.0, 24.0, 1000.0, 1000.0, 1000.0, 24_000.0),
        ]
    );
}

#[tokio::test]
async fn a_late_gap_recomputes_the_hour_it_falls_in() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = Storage::open(&dir.path().join("l.sqlite"), epoch(), "UTC", &plant.bus).unwrap();
    let minutely = Policy {
        cadence: Duration::from_secs(60),
        ..policy()
    };
    storage
        .declare(DEVICE, plant.power, minutely)
        .await
        .unwrap();
    plant
        .record(&storage, &steady(0.0, 59, 60.0, |_| 1000.0))
        .await;
    // The hour closes before the silence is long enough to be a gap.
    storage.tick(at(3600.0)).await.unwrap();
    storage.tick(at(3780.0)).await.unwrap();
    storage.tick(at(7200.0)).await.unwrap();

    assert_eq!(
        measured(&rollups(&storage, plant.power, Tier::Hour, 0.0, 7200.0).await),
        [(0.0, 0.983, 1000.0, 1000.0, 1000.0, 983.333)]
    );
}

#[tokio::test]
async fn a_restart_gap_invents_no_energy() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("r.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant
        .record(&storage, &steady(0.0, 240, 5.0, |_| 1000.0))
        .await;
    // A crash once every reading is handled: the open bucket is lost, and the value is held to
    // one cadence past the last flush.
    storage.problems().await.unwrap();
    drop(storage);

    let storage = plant.open(&path, epoch()).await;
    plant
        .record(&storage, &steady(2400.0, 260, 5.0, |_| 1000.0))
        .await;
    let rolled = measured(&rollups(&storage, plant.power, Tier::Hour, 0.0, 3600.0).await);
    // Flushed up to 1135 s and held one cadence past it, then 2400 s to 3600 s.
    assert_eq!(rolled, [(0.0, 0.65, 1000.0, 1000.0, 1000.0, 650.0)]);
}

#[tokio::test]
async fn a_counter_rolls_up_its_delta_and_a_reset_is_never_negative() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = Storage::open(&dir.path().join("c.sqlite"), epoch(), "UTC", &plant.bus).unwrap();
    let total = plant.bus.intern("pv.energy.total", None);
    let counter = Policy {
        kind: RoleKind::Counter,
        unit: None,
        step: 0.1,
        deadband: 0.0,
        cadence: Duration::from_secs(60),
    };
    storage.declare(DEVICE, total, counter).await.unwrap();
    // Rising 0.1 kWh a minute from 1000 kWh, reset to zero at 90 min, then rising again.
    let readings = steady(0.0, 121, 60.0, |t| {
        let minute = (t / 60.0).round();
        if t < 5400.0 {
            minute.mul_add(0.1, 1000.0)
        } else {
            (minute - 90.0) * 0.1
        }
    });
    for (seconds, value) in readings {
        storage
            .record(Reading {
                series: total,
                ..plant.reading(seconds, value)
            })
            .await
            .unwrap();
    }

    assert_eq!(
        counted(&rollups(&storage, total, Tier::Hour, 0.0, 7200.0).await),
        [(0.0, 1000.0, 1005.9, 5.9), (1.0, 1005.9, 2.9, 5.9)]
    );
}

#[tokio::test]
async fn a_held_value_stores_no_rollup_and_reads_as_the_last_value_of_each_window() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = Storage::open(&dir.path().join("s.sqlite"), epoch(), "UTC", &plant.bus).unwrap();
    let held = Policy::new(RoleKind::Held, None, 1.0, Duration::from_secs(5));
    storage.declare(DEVICE, plant.power, held).await.unwrap();
    // 50 until half past the first hour, then 51, into a third hour.
    let readings = steady(0.0, 1460, 5.0, |t| if t < 1800.0 { 50.0 } else { 51.0 });
    plant.record(&storage, &readings).await;

    assert_eq!(
        plant.history(&storage, 0.0, 7200.0).await,
        [(0.0, Some(50.0)), (1800.0, Some(51.0))]
    );
    let stored = |db: &rusqlite::Connection| {
        db.query_row(
            "SELECT (SELECT count(*) FROM rollup_hour) + (SELECT count(*) FROM rollup_day)",
            [],
            |row| row.get::<_, i64>(0),
        )
    };
    assert_eq!(storage.database().run(stored).await.unwrap(), 0);
    for tier in [Tier::Hour, Tier::Day] {
        let held: Vec<_> = rollups(&storage, plant.power, tier, -86_400.0, 86_400.0)
            .await
            .into_iter()
            .map(|r| (hours(r.start), r.aggregate))
            .collect();
        let value = Aggregate::Held { value: 51.0 };
        let expected = match tier {
            Tier::Hour => vec![(0.0, value), (1.0, value), (2.0, value)],
            // The UTC day `T0`'s noon falls in.
            Tier::Day => vec![(-12.0, value)],
        };
        assert_eq!(held, expected, "{tier:?}");
    }
}

#[tokio::test]
async fn a_held_value_carries_forward_once_its_device_is_no_longer_declared() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    for kind in [RoleKind::Held, RoleKind::Status] {
        let path = dir.path().join(format!("{kind:?}.sqlite"));
        let series = plant.bus.intern(&format!("{kind:?}"), None);
        let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
        let policy = Policy::new(kind, None, 1.0, Duration::from_secs(5));
        storage.declare(DEVICE, series, policy).await.unwrap();
        // 50 until half past the first hour, then 51, into a third hour.
        for (seconds, value) in steady(0.0, 1460, 5.0, |t| if t < 1800.0 { 50.0 } else { 51.0 }) {
            let reading = Reading {
                series,
                ..plant.reading(seconds, value)
            };
            storage.record(reading).await.unwrap();
        }
        storage.shutdown().await.unwrap();

        // The device is removed, or its profile is gone: nothing declares the series.
        let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
        let value = Aggregate::Held { value: 51.0 };
        for (tier, expected) in [
            (Tier::Hour, vec![(0.0, value), (1.0, value), (2.0, value)]),
            (Tier::Day, vec![(-12.0, value)]),
        ] {
            let held: Vec<_> = rollups(&storage, series, tier, -86_400.0, 86_400.0)
                .await
                .into_iter()
                .map(|r| (hours(r.start), r.aggregate))
                .collect();
            assert_eq!(held, expected, "{kind:?} {tier:?}");
        }
        storage.shutdown().await.unwrap();
    }
}

#[tokio::test]
async fn a_low_reading_at_the_end_of_an_hour_is_not_a_reset_in_the_next() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = Storage::open(&dir.path().join("c.sqlite"), epoch(), "UTC", &plant.bus).unwrap();
    let total = plant.bus.intern("pv.energy.total", None);
    let counter = Policy {
        kind: RoleKind::Counter,
        unit: None,
        step: 0.1,
        deadband: 0.0,
        cadence: Duration::from_secs(60),
    };
    storage.declare(DEVICE, total, counter).await.unwrap();
    // 1000 kWh, misread as 0 for the last minute of the first hour, then 1000.3 kWh.
    let mut readings = steady(0.0, 59, 60.0, |_| 1000.0);
    readings.extend([(3540.0, 0.0), (3600.0, 1000.0), (3660.0, 1000.3)]);
    readings.extend(steady(3720.0, 60, 60.0, |_| 1000.3));
    for (seconds, value) in readings {
        storage
            .record(Reading {
                series: total,
                ..plant.reading(seconds, value)
            })
            .await
            .unwrap();
    }

    assert_eq!(
        counted(&rollups(&storage, total, Tier::Hour, 0.0, 7200.0).await),
        [(0.0, 1000.0, 0.0, 0.0), (1.0, 0.0, 1000.3, 0.3)]
    );
}

#[tokio::test]
async fn a_dropped_rollup_rebuilds_to_the_same_values() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("b.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    let readings = steady(0.0, 2200, 5.0, |t| {
        (t / 600.0).floor().mul_add(100.0, 1000.0)
    });
    plant.record(&storage, &readings).await;
    let hourly = rollups(&storage, plant.power, Tier::Hour, 0.0, 86_400.0).await;
    let daily = rollups(&storage, plant.power, Tier::Day, -86_400.0, 86_400.0).await;
    // Three closed hours and the open one.
    assert_eq!(hourly.len(), 4);
    assert_eq!(daily.len(), 1);
    storage.shutdown().await.unwrap();

    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch("DELETE FROM rollup_hour; DELETE FROM rollup_day;")
        .unwrap();
    drop(db);

    let storage = plant.open(&path, epoch()).await;
    storage
        .rebuild(DEVICE, plant.power, at(0.0)..at(86_400.0))
        .await
        .unwrap();
    assert_eq!(
        rollups(&storage, plant.power, Tier::Hour, 0.0, 86_400.0).await,
        hourly
    );
    assert_eq!(
        rollups(&storage, plant.power, Tier::Day, -86_400.0, 86_400.0).await,
        daily
    );
}

#[tokio::test]
async fn replaced_change_points_are_history_and_their_rollups_rebuilt() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant.open(&dir.path().join("r.sqlite"), epoch()).await;
    // 1000 W, 100 W more each half hour, until hour 1 is rolled up.
    let readings = steady(0.0, 1461, 5.0, |t| {
        (t / 1800.0).floor().mul_add(100.0, 1000.0)
    });
    plant.record(&storage, &readings).await;

    let points = [(1800.0, Some(500.0)), (3600.0, None)]
        .map(|(s, value)| ChangePoint { time: at(s), value });
    storage
        .replace(DEVICE, plant.power, at(1800.0)..at(5400.0), points.to_vec())
        .await
        .unwrap();

    assert_eq!(
        plant.history(&storage, 0.0, 7200.0).await,
        [
            (0.0, Some(1000.0)),
            (1800.0, Some(500.0)),
            (3600.0, None),
            (5400.0, Some(1300.0))
        ]
    );
    assert_eq!(
        measured(&rollups(&storage, plant.power, Tier::Hour, 0.0, 7200.0).await),
        [
            (0.0, 1.0, 750.0, 500.0, 1000.0, 750.0),
            (1.0, 0.5, 1300.0, 1300.0, 1300.0, 650.0)
        ]
    );
}

#[tokio::test]
async fn a_zone_the_admin_sets_cuts_the_days_after_it_and_outlives_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("z.sqlite");
    let plant = Plant::new();
    let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
    let zones = storage.zones();
    let logged = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let log = std::sync::Arc::clone(&logged);

    let unknown = zones.set("Mars/Olympus", Box::new(|_| Ok(()))).await;
    let set = zones
        .set(
            "Europe/Berlin",
            Box::new(move |_| {
                log.store(true, std::sync::atomic::Ordering::SeqCst);
                Ok(())
            }),
        )
        .await;

    assert!(matches!(unknown, Err(crate::storage::Error::Zone)));
    assert!(set.is_ok());
    assert!(logged.load(std::sync::atomic::Ordering::SeqCst));
    assert_eq!(zones.watch().borrow().iana_name(), Some("Europe/Berlin"));
    drop(storage);

    let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
    assert_eq!(
        storage.zones().watch().borrow().iana_name(),
        Some("Europe/Berlin")
    );
    let hourly = Policy {
        cadence: Duration::from_secs(3600),
        ..policy()
    };
    storage.declare(DEVICE, plant.power, hourly).await.unwrap();
    let first = BERLIN_OCT_24;
    plant
        .record(&storage, &steady(first, 30, 3600.0, |_| 1000.0))
        .await;
    let days = measured(&rollups(&storage, plant.power, Tier::Day, first, first + 86_400.0).await);

    // Cut at Berlin's midnight, not UTC's two hours later.
    assert_eq!(
        days,
        [(first / 3600.0, 24.0, 1000.0, 1000.0, 1000.0, 24_000.0)]
    );
}

/// 100 from hour 0 and 200 from hour 1 until a gap at hour 2, as hourly rollups read them.
const TWO_HOURS: [Measured; 2] = [
    (0.0, 1.0, 100.0, 100.0, 100.0, 100.0),
    (1.0, 1.0, 200.0, 200.0, 200.0, 200.0),
];

/// Declares `series` of `device` under `policy` and stores [`TWO_HOURS`] as its history.
async fn two_hours(storage: &Storage, device: DeviceId, series: SeriesId, policy: Policy) {
    storage.declare(device, series, policy).await.unwrap();
    let points = [(0.0, Some(100.0)), (3600.0, Some(200.0)), (7200.0, None)]
        .map(|(s, value)| ChangePoint { time: at(s), value });
    storage
        .replace(device, series, at(0.0)..at(7201.0), points.to_vec())
        .await
        .unwrap();
}

fn hourly() -> Policy {
    Policy {
        cadence: Duration::from_secs(3600),
        ..policy()
    }
}

/// The hourly rollups stored for the series `name`.
fn stored_hours(path: &Path, name: &str) -> i64 {
    rusqlite::Connection::open(path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM rollup_hour JOIN series ON series.id = rollup_hour.series
             WHERE series.name = ?1",
            [name],
            |row| row.get(0),
        )
        .unwrap()
}

/// Its change points already are hourly (ADR 3): hours read from them, days are stored.
#[tokio::test]
async fn a_series_at_an_hourly_cadence_stores_no_hourly_rollups_and_reads_hours_from_its_points() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("w.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    let ghi = plant.bus.intern("weather.ghi", None);
    two_hours(&storage, DEVICE, ghi, hourly()).await;
    storage.tick(at(86_400.0)).await.unwrap();

    assert_eq!(
        measured(&rollups(&storage, ghi, Tier::Hour, 0.0, 86_400.0).await),
        TWO_HOURS
    );
    assert_eq!(
        measured(&rollups(&storage, ghi, Tier::Day, -86_400.0, 86_400.0).await),
        [(-12.0, 2.0, 150.0, 100.0, 200.0, 300.0)]
    );
    storage.shutdown().await.unwrap();
    assert_eq!(stored_hours(&path, "weather.ghi"), 0);
    // Undeclared after a restart, it still reads hourly.
    let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
    assert_eq!(
        measured(&rollups(&storage, ghi, Tier::Hour, 0.0, 86_400.0).await),
        TWO_HOURS
    );
}

/// Archive weather stored before hourly series read their hours from change points (ADR 3) drops
/// its hourly rollups on upgrade and still reads hourly, undeclared; the clear-sky index, cut in
/// quarters, keeps its own.
#[tokio::test]
async fn archive_weather_drops_its_stored_hours_on_upgrade_and_still_reads_hourly() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("u.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    let weather = crate::weather::DEVICE;
    let ghi = plant.bus.intern("weather.ghi", None);
    let clearness = plant.bus.intern("weather.clearness", None);
    two_hours(&storage, weather, ghi, hourly()).await;
    two_hours(&storage, weather, clearness, policy()).await;
    storage.tick(at(86_400.0)).await.unwrap();
    storage.shutdown().await.unwrap();
    // As the release before stored it: no cadence, and an hourly rollup of every weather hour.
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute_batch(
            "ALTER TABLE step DROP COLUMN cadence;
             ALTER TABLE location DROP COLUMN exact;
             DROP TABLE correction_recent;
             DROP TABLE layout_string_key;
             DROP TABLE layout_document;
             DROP TABLE typical_year;
             CREATE TABLE layout_scene (layout INTEGER PRIMARY KEY, scene TEXT NOT NULL) STRICT;
             INSERT INTO rollup_hour (device, series, hour, duration, sum, min, max)
             SELECT 4294967295, id, 496596, 36000, 360000, 1, 1 FROM series
             WHERE name = 'weather.ghi';
             PRAGMA user_version = 34;",
        )
        .unwrap();

    let storage = Storage::open(&path, epoch(), "UTC", &plant.bus).unwrap();
    for series in [ghi, clearness] {
        let rollups = storage
            .rollups(weather, series, Tier::Hour, at(0.0)..at(86_400.0))
            .await
            .unwrap();
        assert_eq!(measured(&rollups), TWO_HOURS);
    }
    storage.shutdown().await.unwrap();
    assert_eq!(stored_hours(&path, "weather.ghi"), 0);
    assert_eq!(stored_hours(&path, "weather.clearness"), 2);
}
