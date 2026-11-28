//! The live stream over SSE (ADR 9).

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::BodyDataStream;
use axum::http::{StatusCode, header};
use futures_util::StreamExt;
use serde_json::{Value, json};
use tempfile::TempDir;

use super::{Core, get, with_cookie};
use sunreye_profile::RoleKind;

use crate::bus::{DeviceId, Reading};
use crate::storage::{Policy, Problem};

const SECOND: Duration = Duration::from_secs(1);
const MINUTE: Duration = Duration::from_secs(60);

/// A signed-in core with paused time, from before its live task starts: the task's ticks are
/// then whole seconds from the first, however long the setup took.
async fn core() -> (TempDir, Core, String) {
    tokio::time::pause();
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    // The live task subscribes to the bus on its first poll; a reading before it is lost.
    tokio::task::yield_now().await;
    (dir, core, set_cookie)
}

impl Core {
    pub(super) fn publish(&self, device: u32, role: &str, index: Option<u32>, value: f64) {
        self.bus.publish(Reading {
            device: DeviceId(device),
            series: self.bus.intern(role, index),
            value,
            unit: None,
            time: SystemTime::now(),
            cadence: crate::endpoint::CADENCE,
        });
    }

    /// Runs `publish`, then waits for the live task's tick to fold its readings in, which a
    /// delta announces: a new connection's snapshot then holds them. The clock cannot stand in
    /// for the fold, for a sleep ends on the tick's own instant.
    async fn publishing(&self, set_cookie: &str, publish: impl FnOnce(&Self)) {
        let mut watcher = self.live(set_cookie).await;
        watcher.next().await;
        publish(self);
        watcher.next().await;
    }

    async fn live(&self, set_cookie: &str) -> Events {
        let response = self
            .send(with_cookie(set_cookie, get("/api/v1/live")))
            .await;
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(
            response.headers()[header::CONTENT_TYPE],
            "text/event-stream"
        );
        Events {
            body: response.into_body().into_data_stream(),
            buffer: String::new(),
        }
    }
}

struct Events {
    body: BodyDataStream,
    buffer: String,
}

impl Events {
    /// The next event's name and data; comments are skipped.
    async fn next(&mut self) -> (String, Value) {
        loop {
            if let Some(event) = self.buffered() {
                return event;
            }
            let chunk = self.body.next().await.unwrap().unwrap();
            self.buffer.push_str(std::str::from_utf8(&chunk).unwrap());
        }
    }

    /// The first complete event in the buffer, dropping comments before it.
    fn buffered(&mut self) -> Option<(String, Value)> {
        while let Some(end) = self.buffer.find("\n\n") {
            let event: String = self.buffer.drain(..end + 2).collect();
            if let Some(event) = parse(&event) {
                return Some(event);
            }
        }
        None
    }

    /// Whether no event arrives within `wait`.
    async fn silent_for(&mut self, wait: Duration) -> bool {
        tokio::time::timeout(wait, self.next()).await.is_err()
    }
}

/// An event's name and data; `None` for a comment.
fn parse(event: &str) -> Option<(String, Value)> {
    let name = event.lines().find_map(|l| l.strip_prefix("event: "))?;
    let data = event.lines().find_map(|l| l.strip_prefix("data: "))?;
    Some((name.to_owned(), serde_json::from_str(data).unwrap()))
}

#[tokio::test]
async fn a_client_gets_a_full_snapshot_on_connect() {
    let (_dir, core, set_cookie) = core().await;
    core.publishing(&set_cookie, |core| {
        core.publish(7, "battery.power", None, -1000.0);
        core.publish(7, "pv.mppt.power", Some(1), 1234.0);
        core.publish(8, "grid.power", None, 50.0);
    })
    .await;

    let mut events = core.live(&set_cookie).await;

    assert_eq!(
        events.next().await,
        (
            "snapshot".to_owned(),
            json!({ "devices": {
                "7": { "battery.power": -1000.0, "pv.mppt.power[1]": 1234.0 },
                "8": { "grid.power": 50.0 },
            }})
        )
    );
}

#[tokio::test]
async fn a_tick_sends_only_the_last_value_of_each_series_changed_in_it() {
    let (_dir, core, set_cookie) = core().await;
    core.publishing(&set_cookie, |core| {
        core.publish(7, "battery.power", None, -1000.0);
        core.publish(7, "grid.power", None, 10.0);
    })
    .await;
    let mut events = core.live(&set_cookie).await;
    events.next().await;

    core.publish(7, "battery.power", None, -900.0);
    core.publish(7, "battery.power", None, -800.0);
    core.publish(7, "grid.power", None, 10.0);

    assert_eq!(
        events.next().await,
        (
            "delta".to_owned(),
            json!({ "devices": { "7": { "battery.power": -800.0 } } })
        )
    );
}

#[tokio::test]
async fn a_tick_without_a_change_sends_nothing() {
    let (_dir, core, set_cookie) = core().await;
    core.publishing(&set_cookie, |core| {
        core.publish(7, "battery.power", None, -1000.0);
    })
    .await;
    let mut events = core.live(&set_cookie).await;
    events.next().await;

    core.publish(7, "battery.power", None, -1000.0);

    assert!(events.silent_for(SECOND * 5).await);
}

#[tokio::test]
async fn a_change_arrives_within_one_tick() {
    let (_dir, core, set_cookie) = core().await;
    let mut events = core.live(&set_cookie).await;
    assert_eq!(
        events.next().await,
        ("snapshot".to_owned(), json!({ "devices": {} }))
    );

    core.publish(7, "battery.power", None, -1000.0);

    let published = tokio::time::Instant::now();
    let delta = events.next().await;
    assert!(published.elapsed() <= SECOND, "{:?}", published.elapsed());
    assert_eq!(
        delta,
        (
            "delta".to_owned(),
            json!({ "devices": { "7": { "battery.power": -1000.0 } } })
        )
    );
}

/// A device that dropped out keeps its last value, marked stale with its age in seconds once
/// past the gap threshold (ADR 3), 15 s at the 5 s poll cadence: the first tick after it, with
/// the age in whole seconds rounded down.
#[tokio::test]
async fn a_value_past_the_gap_threshold_is_marked_stale_with_its_age() {
    let (_dir, core, set_cookie) = core().await;
    core.publishing(&set_cookie, |core| {
        core.publish(7, "grid.power", None, 300.0);
        core.publish(7, "battery.power", None, -1000.0);
    })
    .await;
    let mut events = core.live(&set_cookie).await;
    events.next().await;
    tokio::time::sleep(SECOND * 10).await;
    core.publish(7, "battery.power", None, -1000.0);

    let delta = events.next().await;

    assert_eq!(
        delta,
        (
            "delta".to_owned(),
            json!({ "devices": {}, "stale": { "7": { "grid.power": 15 } } })
        )
    );
}

#[tokio::test]
async fn a_snapshot_marks_a_stale_value_with_its_age() {
    let (_dir, core, set_cookie) = core().await;
    core.publish(7, "grid.power", None, 300.0);
    tokio::time::sleep(SECOND * 40).await;

    let mut events = core.live(&set_cookie).await;

    assert_eq!(
        events.next().await,
        (
            "snapshot".to_owned(),
            json!({
                "devices": { "7": { "grid.power": 300.0 } },
                "stale": { "7": { "grid.power": 40 } },
            })
        )
    );
}

/// A reading after the gap is sent even unchanged: a value in a delta is fresh.
#[tokio::test]
async fn a_stale_value_read_again_is_sent_unchanged() {
    let (_dir, core, set_cookie) = core().await;
    core.publish(7, "grid.power", None, 300.0);
    tokio::time::sleep(SECOND * 20).await;
    let mut events = core.live(&set_cookie).await;
    events.next().await;

    core.publish(7, "grid.power", None, 300.0);

    assert_eq!(
        events.next().await,
        (
            "delta".to_owned(),
            json!({ "devices": { "7": { "grid.power": 300.0 } } })
        )
    );
}

#[tokio::test]
async fn live_needs_a_session() {
    let (_dir, core, _) = core().await;

    let response = core.send(get("/api/v1/live")).await;

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn live_values_flow_while_the_disk_is_full() {
    let (_dir, core, set_cookie) = core().await;
    let power = core.bus.intern("battery.power", None);
    let policy = Policy::new(RoleKind::Measurement, None, 1.0, SECOND);
    core.storage
        .declare(DeviceId(7), power, policy)
        .await
        .unwrap();
    // The file may grow no further, its free pages returned first.
    core.storage
        .database()
        .run(|db| {
            db.prepare("PRAGMA incremental_vacuum")?
                .query_map([], |_| Ok(()))?
                .for_each(drop);
            let pages: i64 = db.query_row("PRAGMA page_count", [], |row| row.get(0))?;
            db.pragma_update(None, "max_page_count", pages)
        })
        .await
        .unwrap();
    // A minute of changes from the next minute on, all written in one bucket.
    let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap();
    let start = UNIX_EPOCH + MINUTE * (u32::try_from(now.as_secs() / 60).unwrap() + 1);
    for i in 0..600_u32 {
        let reading = Reading {
            device: DeviceId(7),
            series: power,
            value: f64::from(i),
            unit: None,
            time: start + SECOND / 10 * i,
            cadence: crate::endpoint::CADENCE,
        };
        core.storage.record(reading).await.unwrap();
    }
    core.storage.tick(start + 2 * MINUTE).await.unwrap();
    assert_eq!(
        core.storage.problems().await.unwrap(),
        [Problem::StorageFull]
    );

    core.publishing(&set_cookie, |core| {
        core.publish(7, "battery.power", None, -1000.0);
    })
    .await;
    let mut events = core.live(&set_cookie).await;

    assert_eq!(
        events.next().await,
        (
            "snapshot".to_owned(),
            json!({ "devices": { "7": { "battery.power": -1000.0 } } })
        )
    );
}
