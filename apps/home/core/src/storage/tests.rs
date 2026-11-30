//! The storage thread over a real SQLite file.

use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sunreye_profile::RoleKind;

use super::{ChangePoint, Error, Issue, Keep, Policy, Problem, Storage};
use crate::bus::{Bus, DeviceId, Reading, SeriesId};

mod import;
mod pages;
mod retention;
mod rollups;

/// 2026-08-26 12:00 UTC, on an hour.
const T0: u64 = 1_787_745_600;
const DEVICE: DeviceId = DeviceId(7);

fn at(seconds: f64) -> SystemTime {
    let t0 = UNIX_EPOCH + Duration::from_secs(T0);
    if seconds < 0.0 {
        t0 - Duration::from_secs_f64(-seconds)
    } else {
        t0 + Duration::from_secs_f64(seconds)
    }
}

fn policy() -> Policy {
    Policy {
        kind: RoleKind::Measurement,
        unit: None,
        step: 0.1,
        deadband: 0.0,
        cadence: Duration::from_secs(5),
    }
}

struct Plant {
    bus: Bus,
    power: SeriesId,
}

impl Plant {
    fn new() -> Self {
        let bus = Bus::default();
        let power = bus.intern("pv.mppt.power", Some(2));
        Self { bus, power }
    }

    async fn open(&self, path: &Path, build: SystemTime) -> Storage {
        let storage = Storage::open(path, build, "UTC", &self.bus).unwrap();
        storage.declare(DEVICE, self.power, policy()).await.unwrap();
        storage
    }

    fn reading(&self, seconds: f64, value: f64) -> Reading {
        Reading {
            device: DEVICE,
            series: self.power,
            value,
            unit: None,
            time: at(seconds),
            cadence: crate::endpoint::CADENCE,
        }
    }

    /// Records one reading per entry.
    async fn record(&self, storage: &Storage, readings: &[(f64, f64)]) {
        for &(seconds, value) in readings {
            storage.record(self.reading(seconds, value)).await.unwrap();
        }
    }

    /// The stored history from `from` to `to` seconds, as seconds and values.
    async fn history(&self, storage: &Storage, from: f64, to: f64) -> Vec<(f64, Option<f64>)> {
        storage
            .history(DEVICE, self.power, at(from), at(to))
            .await
            .unwrap()
            .into_iter()
            .map(|ChangePoint { time, value }| {
                let seconds = time.duration_since(at(0.0)).unwrap().as_secs_f64();
                (seconds, value.map(|v| (v * 1e6).round() / 1e6))
            })
            .collect()
    }
}

fn epoch() -> SystemTime {
    UNIX_EPOCH
}

#[tokio::test]
async fn a_bucket_is_written_when_it_closes() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant
        .record(
            &storage,
            &[
                (0.0, 10.0),
                (10.0, 12.5),
                (20.0, 12.5),
                (30.0, 12.5),
                (40.0, 12.5),
                (55.0, 13.0),
            ],
        )
        .await;
    assert_eq!(plant.history(&storage, 0.0, 3600.0).await, []);

    plant.record(&storage, &[(60.0, 14.0)]).await;
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(0.0, Some(10.0)), (10.0, Some(12.5)), (55.0, Some(13.0))]
    );
}

#[tokio::test]
async fn a_crash_mid_bucket_loses_at_most_the_open_bucket() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant
        .record(
            &storage,
            &[(50.0, 1.0), (55.0, 2.0), (60.0, 3.0), (65.0, 4.0)],
        )
        .await;
    // Every reading handled, then dropped without a shutdown, as a crash.
    storage.problems().await.unwrap();
    drop(storage);

    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(50.0, Some(1.0)), (55.0, Some(2.0))]
    );
}

#[tokio::test]
async fn shutdown_writes_the_open_bucket() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant.record(&storage, &[(0.0, 1.0), (5.0, 2.0)]).await;
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(0.0, Some(1.0)), (5.0, Some(2.0))]
    );
}

#[tokio::test]
async fn a_restart_ends_the_held_value_one_cadence_after_the_last_flush() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant
        .record(
            &storage,
            &[(0.0, 1.0), (10.0, 1.0), (20.0, 1.0), (30.0, 1.0)],
        )
        .await;
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    plant.record(&storage, &[(600.0, 1.0)]).await;
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(0.0, Some(1.0)), (35.0, None), (600.0, Some(1.0))]
    );
}

#[tokio::test]
async fn a_silent_series_gets_a_gap_when_the_clock_ticks() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant.record(&storage, &[(0.0, 1.0), (10.0, 1.0)]).await;
    storage.tick(at(120.0)).await.unwrap();
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(0.0, Some(1.0)), (15.0, None)]
    );
}

#[tokio::test]
async fn closed_hours_pack_into_one_block_per_device_and_series() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    // Hour 0 changes twice, hour 1 holds flat, hour 2 changes once and stays open.
    let mut readings: Vec<(f64, f64)> = (0..2160)
        .map(|i| {
            let t = f64::from(i) * 5.0;
            (t, if t < 1800.0 { 1.0 } else { 2.0 })
        })
        .collect();
    readings.push((10_800.0, 3.0));
    readings.push((10_805.0, 4.0));
    plant.record(&storage, &readings).await;
    storage.shutdown().await.unwrap();

    let db = rusqlite::Connection::open(&path).unwrap();
    let count = |sql: &str| -> i64 { db.query_row(sql, [], |row| row.get(0)).unwrap() };
    assert_eq!(count("SELECT count(*) FROM block"), 1);
    assert_eq!(count("SELECT count(*) FROM hot"), 2);
    drop(db);

    let storage = plant.open(&path, epoch()).await;
    // The flat hour carries the value forward from the block before it.
    assert_eq!(
        plant.history(&storage, 5400.0, 11_000.0).await,
        [
            (1800.0, Some(2.0)),
            (10_800.0, Some(3.0)),
            (10_805.0, Some(4.0))
        ]
    );
    assert_eq!(
        plant.history(&storage, 0.0, 1800.0).await,
        [(0.0, Some(1.0))]
    );
}

#[tokio::test]
async fn until_the_clock_passes_the_build_time_history_is_held() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, at(3600.0)).await;
    assert_eq!(storage.problems().await.unwrap(), []);
    plant.record(&storage, &[(0.0, 1.0)]).await;
    assert_eq!(storage.problems().await.unwrap(), [Problem::ClockUnsynced]);
    assert_eq!(Problem::ClockUnsynced.code(), "clock.unsynced");

    plant.record(&storage, &[(3605.0, 2.0)]).await;
    assert_eq!(storage.problems().await.unwrap(), []);
    storage.shutdown().await.unwrap();
    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        plant.history(&storage, 0.0, 7200.0).await,
        [(3605.0, Some(2.0))]
    );
}

#[tokio::test]
async fn until_the_clock_passes_the_last_stored_instant_history_is_held() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant.record(&storage, &[(600.0, 1.0)]).await;
    storage.shutdown().await.unwrap();

    // Rebooted with the clock behind, for a new series too.
    let storage = plant.open(&path, epoch()).await;
    let soc = plant.bus.intern("battery.soc", None);
    storage.declare(DEVICE, soc, policy()).await.unwrap();
    storage
        .record(Reading {
            series: soc,
            ..plant.reading(300.0, 50.0)
        })
        .await
        .unwrap();
    storage.tick(at(310.0)).await.unwrap();
    assert_eq!(storage.problems().await.unwrap(), [Problem::ClockUnsynced]);
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    let soc_history = storage
        .history(DEVICE, soc, at(0.0), at(3600.0))
        .await
        .unwrap();
    assert_eq!(soc_history, []);
}

#[tokio::test]
async fn a_changed_step_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;
    let coarser = Policy {
        step: 1.0,
        ..policy()
    };
    assert!(matches!(
        storage.declare(DEVICE, plant.power, coarser).await,
        Err(Error::StepChanged)
    ));
}

#[tokio::test]
async fn a_changed_deadband_writes_the_pending_points_and_applies_without_a_gap() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant
        .record(
            &storage,
            &[
                (0.0, 10.0),
                (10.0, 10.0),
                (20.0, 11.0),
                (30.0, 11.0),
                (40.0, 11.0),
                (50.0, 11.0),
            ],
        )
        .await;
    let wider = Policy {
        deadband: 5.0,
        ..policy()
    };

    storage.declare(DEVICE, plant.power, wider).await.unwrap();

    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [(0.0, Some(10.0)), (20.0, Some(11.0))]
    );
    plant.record(&storage, &[(55.0, 15.0), (60.0, 16.0)]).await;
    storage.tick(at(180.0)).await.unwrap();
    assert_eq!(
        plant.history(&storage, 0.0, 3600.0).await,
        [
            (0.0, Some(10.0)),
            (20.0, Some(11.0)),
            (60.0, Some(16.0)),
            (65.0, None)
        ]
    );
}

#[tokio::test]
async fn readings_on_the_bus_reach_storage() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    plant.bus.publish(plant.reading(0.0, 1.0));
    plant.bus.publish(plant.reading(5.0, 2.0));
    tokio::task::yield_now().await;
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        plant.history(&storage, 0.0, 60.0).await,
        [(0.0, Some(1.0)), (5.0, Some(2.0))]
    );
}

#[tokio::test]
async fn a_feature_module_runs_its_sql_on_the_storage_connection() {
    let dir = tempfile::tempdir().unwrap();
    let storage = Plant::new()
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;

    let journal: String = storage
        .database()
        .run(|db| db.query_row("PRAGMA journal_mode", [], |row| row.get(0)))
        .await
        .unwrap();

    assert_eq!(journal, "wal");
}

/// A forecast as seconds since `T0`: target, issue, value.
type Issued = (f64, f64, f64);

async fn forecasts(storage: &Storage, series: SeriesId) -> Vec<Issued> {
    let seconds = |time: SystemTime| time.duration_since(at(0.0)).unwrap().as_secs_f64();
    storage
        .forecasts(DEVICE, series, epoch(), at(86_400.0))
        .await
        .unwrap()
        .into_iter()
        .map(|f| {
            (
                seconds(f.target),
                seconds(f.issued),
                (f.value * 1e6).round() / 1e6,
            )
        })
        .collect()
}

async fn issue(storage: &Storage, series: SeriesId, issued: f64, values: &[(f64, f64)]) {
    kept(storage, series, Keep::Ahead, issued, values).await;
}

async fn kept(storage: &Storage, series: SeriesId, keep: Keep, issued: f64, values: &[(f64, f64)]) {
    let issue = Issue {
        issued: at(issued),
        step: 0.1,
        values: values.iter().map(|&(t, v)| (at(t), v)).collect(),
        keep,
    };
    storage.forecast(DEVICE, series, issue).await.unwrap();
}

#[tokio::test]
async fn a_forecast_reads_back_with_its_issue_time() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("history.sqlite");
    let plant = Plant::new();
    let storage = plant.open(&path, epoch()).await;
    let ghi = plant.bus.intern("weather.ghi", None);
    issue(&storage, ghi, 60.0, &[(900.0, 412.34), (1800.0, 405.0)]).await;
    storage.shutdown().await.unwrap();

    let storage = plant.open(&path, epoch()).await;
    assert_eq!(
        forecasts(&storage, ghi).await,
        [(900.0, 60.0, 412.3), (1800.0, 60.0, 405.0)]
    );
}

#[tokio::test]
async fn an_issue_keeps_its_targets_from_the_start_of_its_hour() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;
    let ghi = plant.bus.intern("weather.ghi", None);
    issue(
        &storage,
        ghi,
        3720.0,
        &[(2700.0, 1.0), (3600.0, 2.0), (4500.0, 3.0)],
    )
    .await;
    assert_eq!(
        forecasts(&storage, ghi).await,
        [(3600.0, 3720.0, 2.0), (4500.0, 3720.0, 3.0)]
    );
}

/// Each target keeps its latest issue made before its hour (ADR 15); an issue within the hour
/// fills only a target nothing forecast.
#[tokio::test]
async fn a_target_keeps_its_latest_issue_made_before_its_hour() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;
    let pv = plant.bus.intern("pv.power", None);
    let hours = [(0.0, 1.0), (1800.0, 1.0), (3600.0, 1.0), (7200.0, 1.0)];
    issue(&storage, pv, 0.0, &hours).await;
    let hours = [(0.0, 2.0), (1800.0, 2.0), (3600.0, 2.0), (7200.0, 2.0)];
    issue(&storage, pv, 60.0, &hours).await;
    issue(&storage, pv, 3660.0, &[(3600.0, 3.0), (7200.0, 3.0)]).await;
    issue(&storage, pv, 7260.0, &[(7200.0, 4.0), (8100.0, 4.0)]).await;
    assert_eq!(
        forecasts(&storage, pv).await,
        [
            (0.0, 0.0, 1.0),
            (1800.0, 0.0, 1.0),
            (3600.0, 60.0, 2.0),
            (7200.0, 3660.0, 3.0),
            (8100.0, 7260.0, 4.0),
        ]
    );
}

/// A value an issue leaves unchanged keeps its row and earlier issue time, and a target an
/// issue lacks keeps its own.
#[tokio::test]
async fn an_unchanged_or_missing_target_keeps_its_earlier_issue() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;
    let pv = plant.bus.intern("pv.power", None);
    let quarters = [(3600.0, 1.0), (4500.0, 1.0), (5400.0, 1.0)];
    issue(&storage, pv, 0.0, &quarters).await;
    issue(&storage, pv, 60.0, &[(3600.0, 1.0), (4500.0, 2.0)]).await;
    assert_eq!(
        forecasts(&storage, pv).await,
        [(3600.0, 0.0, 1.0), (4500.0, 60.0, 2.0), (5400.0, 0.0, 1.0)]
    );
}

/// A value an issue leaves unchanged keeps its row and earlier issue time (ADR 15), also once its
/// hour has passed beside a value issued later.
#[tokio::test]
async fn an_issue_kept_alone_replaces_the_earlier_issues_of_its_targets() {
    let dir = tempfile::tempdir().unwrap();
    let plant = Plant::new();
    let storage = plant
        .open(&dir.path().join("history.sqlite"), epoch())
        .await;
    let ghi = plant.bus.intern("weather.ghi", None);
    let quarters = [(0.0, 1.0), (900.0, 1.0), (1800.0, 1.0), (3600.0, 1.0)];
    kept(&storage, ghi, Keep::Latest, 0.0, &quarters).await;
    let quarters = [(0.0, 1.0), (900.0, 2.0), (1800.0, 1.0), (3600.0, 2.0)];
    kept(&storage, ghi, Keep::Latest, 60.0, &quarters).await;
    let later = [(3600.0, 2.0), (4500.0, 3.0)];
    kept(&storage, ghi, Keep::Latest, 3660.0, &later).await;
    assert_eq!(
        forecasts(&storage, ghi).await,
        [
            (0.0, 0.0, 1.0),
            (900.0, 60.0, 2.0),
            (1800.0, 0.0, 1.0),
            (3600.0, 60.0, 2.0),
            (4500.0, 3660.0, 3.0),
        ]
    );
}

/// The weather forecasts stored before a weather target kept its latest issue alone (ADR 15) keep
/// only that issue on upgrade.
#[tokio::test]
async fn weather_forecasts_keep_their_latest_issue_on_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..35] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 35).unwrap();
    old.execute_batch(
        "INSERT INTO forecast (device, series, target, issued, value) VALUES
           (4294967295, 1, 100, 10, 1), (4294967295, 1, 100, 20, 2), (4294967295, 1, 200, 10, 3),
           (4294967295, 2, 100, 30, 4), (4294967295, 2, 100, 20, 5),
           (7, 1, 100, 10, 6), (7, 1, 100, 20, 7);",
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let rows: Vec<(u32, i64, i64, i64, i64)> = rusqlite::Connection::open(&path)
        .unwrap()
        .prepare("SELECT device, series, target, issued, value FROM forecast")
        .unwrap()
        .query_map([], |row| {
            Ok((
                row.get(0)?,
                row.get(1)?,
                row.get(2)?,
                row.get(3)?,
                row.get(4)?,
            ))
        })
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(
        rows,
        [
            (7, 1, 100, 20, 7),
            (4_294_967_295, 1, 100, 20, 2),
            (4_294_967_295, 1, 200, 10, 3),
            (4_294_967_295, 2, 100, 30, 4),
        ]
    );
}

/// Every forecast keeps only its latest issue of each target on upgrade (ADR 15).
#[tokio::test]
async fn forecasts_keep_their_latest_issue_of_each_target_on_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..37] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 37).unwrap();
    old.execute_batch(
        "INSERT INTO forecast (device, series, target, issued, value) VALUES
           (7, 1, 100, 10, 6), (7, 1, 100, 20, 7), (7, 1, 200, 10, 8), (7, 2, 100, 5, 9);",
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let rows: Vec<(i64, i64, i64, i64)> = rusqlite::Connection::open(&path)
        .unwrap()
        .prepare("SELECT series, target, issued, value FROM forecast")
        .unwrap()
        .query_map([], |row| {
            Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?))
        })
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(rows, [(1, 100, 20, 7), (1, 200, 10, 8), (2, 100, 5, 9)]);
}

/// The weather forecasts stored for hours archive weather answers (ADR 17) go on upgrade: the
/// archive's last block, its closing gap, is where it ends. Another device's forecasts stay.
#[tokio::test]
async fn weather_forecasts_of_archived_hours_go_on_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..36] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 36).unwrap();
    // Archive weather to hour 3, the clear-sky index measured to hour 9.
    old.execute_batch(
        "INSERT INTO series (name, id) VALUES ('weather.ghi', 1), ('weather.clearness', 2);
         INSERT INTO step (device, series, step, kind, cadence) VALUES
           (4294967295, 1, 0.1, 'measurement', 3600), (4294967295, 2, 0.001, 'measurement', 300);
         INSERT INTO block (device, series, hour, data) VALUES
           (4294967295, 1, 1, X'00'), (4294967295, 1, 3, X'00'), (4294967295, 2, 9, X'00');
         INSERT INTO forecast (device, series, target, issued, value) VALUES
           (4294967295, 1, 107999, 1, 1), (4294967295, 1, 108000, 1, 2),
           (4294967295, 3, 9000, 1, 3), (7, 1, 9000, 1, 4);",
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let rows: Vec<(u32, i64, i64)> = rusqlite::Connection::open(&path)
        .unwrap()
        .prepare("SELECT device, series, target FROM forecast")
        .unwrap()
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(rows, [(7, 1, 9000), (4_294_967_295, 1, 108_000)]);
}

#[tokio::test]
async fn a_database_with_a_newer_schema_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let newer = super::SCHEMA + 1;
    rusqlite::Connection::open(&path)
        .unwrap()
        .pragma_update(None, "user_version", newer)
        .unwrap();

    let opened = Storage::open(&path, epoch(), "UTC", &Bus::default());

    assert!(
        matches!(opened, Err(super::Error::Newer(v)) if v == newer),
        "{opened:?}"
    );
}

/// A connection stored before the poll cycle was a setting (#776) keeps polling every 5 s.
#[tokio::test]
async fn a_connection_stored_before_the_poll_cycle_gets_5_s() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..28] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 28).unwrap();
    old.execute(
        "INSERT INTO connection (name, transport, host, port)
         VALUES ('gateway', 'modbus-tcp', '10.0.0.2', 502)",
        [],
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let seconds: u32 = rusqlite::Connection::open(&path)
        .unwrap()
        .query_row("SELECT poll_seconds FROM connection", [], |row| row.get(0))
        .unwrap();
    assert_eq!(seconds, 5);
}

/// A plant saved before one version per date (#785) keeps the newest of each date, and a scene
/// today's schema rejects is never read.
#[tokio::test]
async fn a_layout_keeps_its_newest_version_per_date() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..29] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 29).unwrap();
    old.execute_batch(
        "INSERT INTO module_type (name, pmax, vmp, imp, voc, isc, power_coefficient,
           voltage_coefficient, current_coefficient, width, height, bypass_diodes)
         VALUES ('m', 400, 34, 11.76, 41, 12.5, -0.35, -0.27, 0.05, 1.134, 1.722, 3);
         INSERT INTO pv_string DEFAULT VALUES;
         INSERT INTO layout (applies_from, changed, actor) VALUES
           (100, 1, 'admin'), (200, 2, 'admin'), (100, 3, 'admin'), (200, 4, 'admin'),
           (100, 5, 'admin');
         INSERT INTO layout_string (layout, string, name, module_type, device, input, modules,
           optimized, tilt, azimuth, loss)
         SELECT id, 1, 's', 1, 1, 1, 16, 0, 35, 0, 2 FROM layout;
         INSERT INTO layout_scene (layout, scene) SELECT id, '{\"imported\": 1}' FROM layout;",
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let db = rusqlite::Connection::open(&path).unwrap();
    let ids = |table: &str, column: &str| -> Vec<i64> {
        db.prepare(&format!("SELECT {column} FROM {table} ORDER BY {column}"))
            .unwrap()
            .query_map([], |row| row.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    };
    assert_eq!(ids("layout", "id"), [4, 5]);
    assert_eq!(ids("layout_string", "layout"), [4, 5]);
    // The old builder's scenes went with a later migration (ADR 30, *Start fresh*).
    let scenes: i64 = db
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'layout_scene'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(scenes, 0);
}

/// A device removed before tombstones (ADR 22) is named by its last logged state; one the log
/// never named gets none.
#[tokio::test]
async fn a_device_removed_before_tombstones_gets_one_from_the_change_log() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..31] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 31).unwrap();
    old.execute_batch(
        "INSERT INTO change (changed, applies_from, actor, subject, subject_id, action, state)
         VALUES
           (100, 100, 'admin', 'device', 3, 'add', '{\"id\": 3, \"name\": \"Roof\"}'),
           (200, 200, 'admin', 'device', 3, 'change', '{\"id\": 3, \"name\": \"Garage\"}'),
           (250, 250, 'admin', 'device', 4, 'add', '{\"id\": 4, \"name\": \"Kept\"}'),
           (300, 300, 'admin', 'device', 3, 'remove', NULL),
           (400, 400, 'admin', 'device', 5, 'remove', NULL);",
    )
    .unwrap();
    drop(old);

    drop(Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap());

    let tombstones: Vec<(u32, String, i64)> = rusqlite::Connection::open(&path)
        .unwrap()
        .prepare("SELECT id, name, removed FROM device_tombstone ORDER BY id")
        .unwrap()
        .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    assert_eq!(tombstones, [(3, "Garage".to_owned(), 300)]);
}

/// A profile unit is stored as profiles spell it.
/// A series last declared before kinds were stored (migration 0028) takes its named role's kind;
/// an extra declares its own, so it stays unknown.
#[tokio::test]
async fn a_series_without_a_stored_kind_takes_its_roles() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let bus = Bus::default();
    let storage = Storage::open(&path, epoch(), "UTC", &bus).unwrap();
    let roles = [
        ("battery.mode", None),
        ("extra.pump", None),
        ("pv.energy.total", None),
        ("pv.mppt.power", Some(2)),
    ];
    for (role, index) in roles {
        let series = bus.intern(role, index);
        storage.declare(DEVICE, series, policy()).await.unwrap();
        let reading = Reading {
            device: DEVICE,
            series,
            value: 1.0,
            unit: None,
            time: at(0.0),
            cadence: crate::endpoint::CADENCE,
        };
        storage.record(reading).await.unwrap();
    }
    storage.tick(at(86_400.0)).await.unwrap();
    rusqlite::Connection::open(&path)
        .unwrap()
        .execute("UPDATE step SET kind = NULL", [])
        .unwrap();

    let kinds: Vec<(String, Option<RoleKind>)> = storage
        .reader()
        .catalog()
        .await
        .unwrap()
        .into_iter()
        .map(|c| (c.series, c.kind))
        .collect();

    assert_eq!(
        kinds,
        [
            ("battery.mode".to_owned(), Some(RoleKind::Status)),
            ("extra.pump".to_owned(), None),
            ("pv.energy.total".to_owned(), Some(RoleKind::Counter)),
            ("pv.mppt.power[2]".to_owned(), Some(RoleKind::Measurement)),
        ]
    );
}

#[tokio::test(start_paused = true)]
async fn paused_time_holds_while_the_storage_thread_works() {
    // Tests on paused time see storage as instant: its real time never jumps their timers.
    let dir = tempfile::tempdir().unwrap();
    let storage = Storage::open(
        &dir.path().join("core.sqlite"),
        epoch(),
        "UTC",
        &Bus::default(),
    )
    .unwrap();
    let pending = tokio::spawn(tokio::time::sleep(Duration::from_secs(3600)));
    let start = tokio::time::Instant::now();

    storage
        .database()
        .run(|_| {
            // real-time: the work whose wall-clock time the paused clock must not see.
            std::thread::sleep(Duration::from_millis(50));
            Ok(())
        })
        .await
        .unwrap();

    pending.abort();
    assert_eq!(start.elapsed(), Duration::ZERO);
}

/// A file at migration 42 holding three versions: a house with an inverter type, a battery type
/// with no document, and an empty document; `house`'s and the types' JSON.
fn seed_types_at_42(path: &std::path::Path) -> (sunreye_scene::Engine, String, &'static str) {
    let old = rusqlite::Connection::open(path).unwrap();
    for sql in &super::thread::MIGRATIONS[..42] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 42).unwrap();
    let input = r#"{"maxCurrent":16.0,"minVoltage":120.0,"maxVoltage":550.0,"startVoltage":150.0}"#;
    let inverter = format!(
        r#"{{"maker":"Maker","model":"X6","maxInputVoltage":600.0,"acRating":6000.0,"efficiency":97.5,"inputs":[{input}]}}"#
    );
    let battery = r#"{"maker":"Maker","model":"B10","usableCapacity":9600.0,"chargePower":5000.0,"dischargePower":6000.0,"roundTripEfficiency":95.0}"#;
    let mut house = sunreye_scene::Engine::default();
    house
        .apply(
            &serde_json::from_value(serde_json::json!({
                "op": "drawRectangle", "corners": [[0.0, 0.0], [4.0, -3.0]], "eaveHeight": 3.0,
            }))
            .unwrap(),
        )
        .unwrap();
    old.execute(
        "INSERT INTO layout (id, applies_from, changed, actor) VALUES
           (1, 0, 0, 'admin'), (2, 86400, 0, 'admin'), (3, 172800, 0, 'admin')",
        [],
    )
    .unwrap();
    old.execute(
        "INSERT INTO layout_document (layout, document) VALUES (1, ?1), (3, ?2)",
        [
            house.save().unwrap(),
            sunreye_scene::Engine::default().save().unwrap(),
        ],
    )
    .unwrap();
    old.execute(
        "INSERT INTO layout_types (layout, types) VALUES (1, ?1), (2, ?2)",
        [
            format!(r#"{{"inverterTypes":{{"7":{inverter}}}}}"#),
            format!(r#"{{"batteryTypes":{{"8":{battery}}}}}"#),
        ],
    )
    .unwrap();
    drop(old);
    (house, inverter, battery)
}

/// The devices' types a version stored beside its document move into it (ADR 34); a version
/// without a document gains one holding only them.
#[tokio::test]
async fn layout_types_move_into_their_documents_on_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let (house, inverter, battery) = seed_types_at_42(&path);

    let storage = Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap();
    let layouts =
        crate::layout::Layouts::new(storage.database(), crate::layout::Inverters::default());
    let versions = layouts.versions().await.unwrap();
    let loaded = |at: usize| {
        let mut engine = sunreye_scene::Engine::default();
        engine
            .load(versions[at].document.as_deref().unwrap())
            .unwrap();
        engine
    };
    let parsed = |text: &str| serde_json::from_str::<serde_json::Value>(text).unwrap();

    assert_eq!(versions.len(), 3);
    assert_eq!(loaded(0).elements().len(), house.elements().len());
    assert_eq!(
        serde_json::to_value(&versions[0].types.inverter_types[&7]).unwrap(),
        parsed(&inverter)
    );
    assert_eq!(
        serde_json::to_value(&loaded(1).types().battery_types[&8]).unwrap(),
        parsed(battery)
    );
    assert!(loaded(2).types().inverter_types.is_empty());
    let tables: i64 = rusqlite::Connection::open(&path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'layout_types'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tables, 0);
}

/// A plant at staging's schema (42 migrations), two library types and three string rows over
/// two versions, opened by this build.
fn upgraded(dir: &Path) -> (Storage, crate::layout::Layouts) {
    let path = dir.join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..42] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 42).unwrap();
    old.execute_batch(
        "INSERT INTO module_type (name, pmax, vmp, imp, voc, isc, power_coefficient,
           voltage_coefficient, current_coefficient, width, height, bypass_diodes)
         VALUES ('a', 400, 34, 11.76, 41, 12.5, -0.35, -0.27, 0.05, 1.134, 1.722, 3),
                ('b', 440, 34.38, 12.8, 40.82, 13.92, -0.26, -0.22, 0.05, 1.134, 1.757, 3);
         INSERT INTO pv_string DEFAULT VALUES;
         INSERT INTO pv_string DEFAULT VALUES;
         INSERT INTO layout (applies_from, changed, actor) VALUES (100, 1, 'admin'),
           (200, 2, 'admin');
         INSERT INTO layout_string (layout, string, name, module_type, device, input, modules,
           optimized, tilt, azimuth, loss)
         VALUES (1, 1, 'south', 1, 1, 1, 16, 0, 35, 0, 2),
                (2, 1, 'south', 1, 1, 1, 16, 0, 35, 0, 2),
                (2, 2, 'north', 2, 1, 2, 14, 4, 30, 180, 1.5);",
    )
    .unwrap();
    drop(old);

    let storage = Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap();
    let profile = include_str!("../../../../../profiles/deye-sg05lp3.json");
    let profile = sunreye_profile::Profile::load(profile).unwrap();
    let inverters: crate::layout::Inverters =
        std::iter::once((DeviceId(1), std::sync::Arc::new(profile))).collect();
    let layouts = crate::layout::Layouts::new(storage.database(), inverters);
    (storage, layouts)
}

/// A plant upgraded from staging's schema keeps each string's module type, now by value
/// (ADR 34, amended 2026-11-30): copied from the library row it named, which it still names.
#[tokio::test]
async fn a_stored_string_keeps_its_module_type_by_value() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, layouts) = upgraded(dir.path());

    let versions = layouts.versions().await.unwrap();
    let library = layouts.module_types().await.unwrap();

    let typed: Vec<(u32, Option<u32>, &str)> = versions
        .iter()
        .flat_map(|v| &v.strings)
        .map(|s| (s.id, s.wiring.module_type, s.wiring.datasheet.name.as_str()))
        .collect();
    assert_eq!(
        typed,
        [(1, Some(1), "a"), (1, Some(1), "a"), (2, Some(2), "b")]
    );
    for string in versions.iter().flat_map(|v| &v.strings) {
        let named = library
            .iter()
            .find(|m| Some(m.id) == string.wiring.module_type);
        assert_eq!(Some(&string.wiring.datasheet), named.map(|m| &m.datasheet));
    }
    let north = &versions[1].strings[1].wiring;
    assert_eq!(
        (
            north.name.as_str(),
            north.device,
            north.input,
            north.modules,
            north.optimized
        ),
        ("north", 1, 2, 14, 4)
    );
    assert_eq!((north.tilt, north.azimuth, north.loss), (30.0, 180.0, 1.5));
}

/// A plant upgraded from before optimizer types keeps each string's optimized count, which
/// names no type: ADR 17's optimizer at 99 % (ADR 34, amended 2026-11-30).
#[tokio::test]
async fn a_stored_strings_optimized_count_names_no_optimizer_type_after_the_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let old = rusqlite::Connection::open(&path).unwrap();
    for sql in &super::thread::MIGRATIONS[..44] {
        old.execute_batch(sql).unwrap();
    }
    old.pragma_update(None, "user_version", 44).unwrap();
    old.execute_batch(
        "INSERT INTO pv_string DEFAULT VALUES;
         INSERT INTO layout (applies_from, changed, actor) VALUES (100, 1, 'admin');
         INSERT INTO layout_string (layout, string, name, module_name, pmax, vmp, imp, voc, isc,
           power_coefficient, voltage_coefficient, current_coefficient, width, height,
           bypass_diodes, device, input, modules, optimized, tilt, azimuth, loss)
         VALUES (1, 1, 'north', 'b', 440, 34.38, 12.8, 40.82, 13.92, -0.26, -0.22, 0.05, 1.134,
           1.757, 3, 1, 2, 14, 4, 30, 180, 1.5);",
    )
    .unwrap();
    drop(old);

    let storage = Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap();
    let layouts =
        crate::layout::Layouts::new(storage.database(), crate::layout::Inverters::default());
    let versions = layouts.versions().await.unwrap();
    let north = &versions[0].strings[0].wiring;

    assert_eq!((north.modules, north.optimized), (14, 4));
    assert_eq!(north.optimizer_type, None);
}

/// A stored optimizer type the core cannot read, as another build might have written it, is
/// reckoned as ADR 17's optimizer and warned of once, however often the layouts are read.
#[tokio::test]
async fn an_unreadable_stored_optimizer_type_is_warned_of_once_and_reckoned_as_adr_17s() {
    use tracing_subscriber::util::SubscriberInitExt as _;

    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let storage = Storage::open(&path, epoch(), "UTC", &Bus::default()).unwrap();
    let db = rusqlite::Connection::open(&path).unwrap();
    db.execute_batch(
        "INSERT INTO pv_string DEFAULT VALUES;
         INSERT INTO layout (applies_from, changed, actor) VALUES (100, 1, 'admin');
         INSERT INTO layout_string (layout, string, name, module_name, pmax, vmp, imp, voc, isc,
           power_coefficient, voltage_coefficient, current_coefficient, width, height,
           bypass_diodes, device, input, modules, optimized, tilt, azimuth, loss, optimizer_type)
         VALUES (1, 1, 'north', 'b', 440, 34.38, 12.8, 40.82, 13.92, -0.26, -0.22, 0.05, 1.134,
           1.757, 3, 1, 2, 14, 4, 30, 180, 1.5, '{\"efficiency\": \"high\"}');",
    )
    .unwrap();
    drop(db);
    let logs = crate::logs::Logs::default();
    let subscriber = tracing_subscriber::fmt()
        .with_ansi(false)
        .without_time()
        .with_target(false)
        .with_writer(logs.clone())
        .finish();
    let logging = subscriber.set_default();
    let layouts =
        crate::layout::Layouts::new(storage.database(), crate::layout::Inverters::default());

    let versions = layouts.versions().await.unwrap();
    layouts.versions().await.unwrap();
    drop(logging);

    let north = &versions[0].strings[0].wiring;
    assert_eq!((north.optimized, north.optimizer_type.as_ref()), (4, None));
    let warned: Vec<String> = logs
        .lines()
        .into_iter()
        .filter(|line| line.contains("optimizer type"))
        .collect();
    assert_eq!(warned.len(), 1, "{warned:?}");
    assert!(warned[0].starts_with(" WARN"), "{warned:?}");
}

/// The served document of an upgraded plant, saved again, stores nothing new and adds nothing
/// to the library.
#[tokio::test]
async fn an_upgraded_plants_served_document_saved_again_stores_nothing() {
    let dir = tempfile::tempdir().unwrap();
    let (_storage, layouts) = upgraded(dir.path());
    let at = UNIX_EPOCH + Duration::from_secs(200);
    let served = layouts.served(at).await.unwrap().unwrap();
    let mut changes = layouts.changes();
    changes.mark_unchanged();

    let saved = layouts
        .draw(at, served.document.as_deref().unwrap(), at)
        .await
        .unwrap();

    assert_eq!(saved.strings, served.strings);
    assert!(!changes.has_changed().unwrap(), "nothing new is stored");
    assert_eq!(layouts.module_types().await.unwrap().len(), 2);
}
