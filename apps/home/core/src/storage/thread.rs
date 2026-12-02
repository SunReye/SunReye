//! The storage thread: the one owner of the SQLite connection.

use std::collections::HashMap;
use std::ops::Range;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use jiff::tz::TimeZone;
use rusqlite::{Connection, OptionalExtension, Transaction, params};
use sunreye_profile::RoleKind;
use tokio::sync::{mpsc, oneshot};

use super::encode::{Point, Tick, Track, quantise, ticks};
use super::{
    Backfill, Backfilled, Catalogued, ChangePoint, Error, Forecast, Issue, Policy, Problem,
    RETENTION, Rollup, Tier, block, forecast,
};
use crate::bus::{DeviceId, Reading, SeriesId};

mod catalog;
mod import;
mod rollups;

/// A bucket: 60 s in ticks.
const BUCKET: Tick = 600;
/// An hour in ticks.
const HOUR: Tick = 36_000;
/// Bytes in a page: a block of up to 2 KB stays in its leaf, where 4 KB pages spill it into an
/// overflow page left mostly empty (ADR 3).
const PAGE: i64 = 8192;
/// `PRAGMA auto_vacuum` of a file that returns freed pages on request.
const INCREMENTAL: i64 = 2;
/// Expired blocks deleted per transaction, each followed by an incremental vacuum.
const BATCH: usize = 256;
/// Expired blocks deleted per tick, so a shortened retention never holds the thread for long.
const PRUNE: usize = 16 * BATCH;
/// Forward-only, applied in order; `user_version` counts those applied.
pub(super) const MIGRATIONS: &[&str] = &[
    include_str!("migrations/0001.sql"),
    include_str!("migrations/0002.sql"),
    include_str!("migrations/0003.sql"),
    include_str!("migrations/0004.sql"),
    include_str!("migrations/0005.sql"),
    include_str!("migrations/0006.sql"),
    include_str!("migrations/0007.sql"),
    include_str!("migrations/0008.sql"),
    include_str!("migrations/0009.sql"),
    include_str!("migrations/0010.sql"),
    include_str!("migrations/0011.sql"),
    include_str!("migrations/0012.sql"),
    include_str!("migrations/0013.sql"),
    include_str!("migrations/0014.sql"),
    include_str!("migrations/0015.sql"),
    include_str!("migrations/0016.sql"),
    include_str!("migrations/0017.sql"),
    include_str!("migrations/0018.sql"),
    include_str!("migrations/0019.sql"),
    include_str!("migrations/0020.sql"),
    include_str!("migrations/0021.sql"),
    include_str!("migrations/0022.sql"),
    include_str!("migrations/0023.sql"),
    include_str!("migrations/0024.sql"),
    include_str!("migrations/0025.sql"),
    include_str!("migrations/0026.sql"),
    include_str!("migrations/0027.sql"),
    include_str!("migrations/0028.sql"),
    include_str!("migrations/0029.sql"),
    include_str!("migrations/0030.sql"),
    include_str!("migrations/0031.sql"),
    include_str!("migrations/0032.sql"),
    include_str!("migrations/0033.sql"),
    include_str!("migrations/0034.sql"),
    include_str!("migrations/0035.sql"),
    include_str!("migrations/0036.sql"),
    include_str!("migrations/0037.sql"),
    include_str!("migrations/0038.sql"),
    include_str!("migrations/0039.sql"),
    include_str!("migrations/0040.sql"),
    include_str!("migrations/0041.sql"),
    include_str!("migrations/0042.sql"),
    include_str!("migrations/0043.sql"),
    include_str!("migrations/0044.sql"),
    include_str!("migrations/0045.sql"),
    include_str!("migrations/0046.sql"),
    include_str!("migrations/0047.sql"),
];

/// The schema version this build writes: the number of migrations.
#[expect(clippy::cast_possible_wrap, reason = "a few dozen migrations")]
pub const SCHEMA: i64 = MIGRATIONS.len() as i64;

/// SQL a feature module runs on its own tables.
pub type Job = Box<dyn FnOnce(&Connection) + Send>;

/// SQL run inside the transaction of a storage write, such as its change-log entry (ADR 19).
pub type Log = Box<dyn FnOnce(&Connection) -> rusqlite::Result<()> + Send>;

pub enum Command {
    Reading(Reading),
    Tick(SystemTime),
    Request(Request),
}

pub enum Request {
    Declare {
        device: DeviceId,
        series: SeriesId,
        name: String,
        policy: Policy,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    History {
        device: DeviceId,
        name: String,
        from: SystemTime,
        to: SystemTime,
        reply: oneshot::Sender<Result<Vec<ChangePoint>, Error>>,
    },
    Rollups {
        device: DeviceId,
        name: String,
        tier: Tier,
        range: Range<SystemTime>,
        reply: oneshot::Sender<Result<Vec<Rollup>, Error>>,
    },
    /// Whether a device's series is a status or a held value.
    Carries(DeviceId, String, oneshot::Sender<Result<bool, Error>>),
    Rewriting(Rewriting),
    Forecasting(Forecasting),
    Catalog(oneshot::Sender<Result<Vec<Catalogued>, Error>>),
    Problems(oneshot::Sender<Vec<Problem>>),
    /// Days from now on are cut in `zone` (ADR 3); `log` commits with it.
    Zone {
        zone: (String, TimeZone),
        log: Log,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    /// Change points are kept for `keep` from now on (ADR 3); `log` commits with it.
    Retention {
        keep: Duration,
        log: Log,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    Run(Job),
    Shutdown(oneshot::Sender<Result<(), Error>>),
}

/// Stored history rewritten: rollups rebuilt, a derived series replaced (ADR 3).
pub enum Rewriting {
    Rebuild {
        device: DeviceId,
        series: SeriesId,
        range: Range<SystemTime>,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    Replace {
        device: DeviceId,
        series: SeriesId,
        range: Range<SystemTime>,
        points: Vec<ChangePoint>,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    /// History from an older release (ADR 18).
    Import {
        device: DeviceId,
        name: String,
        policy: Policy,
        backfill: Backfill,
        reply: oneshot::Sender<Result<Backfilled, Error>>,
    },
}

/// Forecasts (ADR 15).
pub enum Forecasting {
    Forecast {
        device: DeviceId,
        name: String,
        issue: Issue,
        reply: oneshot::Sender<Result<(), Error>>,
    },
    Forecasts {
        device: DeviceId,
        name: String,
        from: SystemTime,
        to: SystemTime,
        reply: oneshot::Sender<Result<Vec<Forecast>, Error>>,
    },
    Delete {
        device: DeviceId,
        targets: Range<SystemTime>,
        reply: oneshot::Sender<Result<(), Error>>,
    },
}

/// Opens the file and starts the thread; the returned sender feeds it.
/// `zone` is the plant timezone, by name and resolved, unless the admin stored one; the zone in
/// force and the retention in force are returned beside the sender.
pub fn spawn(
    path: &Path,
    build: SystemTime,
    zone: (String, TimeZone),
    queue: usize,
) -> Result<(mpsc::Sender<Command>, TimeZone, Duration), Error> {
    let db = open(path)?;
    let stored: Option<String> = db
        .query_row("SELECT value FROM meta WHERE key = 'zone'", [], |row| {
            row.get(0)
        })
        .optional()?;
    let zone = match stored {
        Some(name) => {
            let tz = TimeZone::get(&name).map_err(|_| Error::Zone)?;
            (name, tz)
        }
        None => zone,
    };
    let current = zone.1.clone();
    let meta = |key: &str| -> Result<Option<Tick>, Error> {
        Ok(db
            .query_row("SELECT value FROM meta WHERE key = ?1", [key], |row| {
                row.get(0)
            })
            .optional()?)
    };
    let flushed = meta("flushed")?.unwrap_or(0);
    let rolled = meta("rolled")?;
    let retention = meta("retention")?
        .and_then(|seconds| u64::try_from(seconds).ok())
        .map_or(RETENTION, Duration::from_secs);
    let store = Store {
        db,
        tracks: HashMap::new(),
        pending: Vec::new(),
        scratch: Vec::new(),
        bucket: Tick::MIN,
        packed: Tick::MIN,
        floor: tick(build).unwrap_or(0).max(flushed),
        restart: flushed,
        clock: flushed,
        unsynced: false,
        zone,
        rolled,
        retention,
        full: false,
    };
    let (sender, receiver) = mpsc::channel(queue);
    // Logs where its spawner does: the core's global subscriber, or a test's capture.
    let logging = tracing::dispatcher::get_default(Clone::clone);
    std::thread::Builder::new()
        .name("storage".into())
        .spawn(move || tracing::dispatcher::with_default(&logging, || store.run(receiver)))
        .map_err(|_| Error::Stopped)?;
    Ok((sender, current, retention))
}

fn open(path: &Path) -> Result<Connection, Error> {
    private(path).map_err(Error::Io)?;
    let mut db = Connection::open(path)?;
    // Page size and auto-vacuum take effect only before the first table exists.
    db.execute_batch(&format!(
        "PRAGMA page_size = {PAGE};
         PRAGMA auto_vacuum = INCREMENTAL;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA cache_size = -2048;",
    ))?;
    let applied: i64 = db.query_row("PRAGMA user_version", [], |row| row.get(0))?;
    if applied > SCHEMA {
        return Err(Error::Newer(applied));
    }
    let tx = db.transaction()?;
    for (version, sql) in (1..).zip(MIGRATIONS).skip_while(|(v, _)| *v <= applied) {
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", version)?;
    }
    tx.commit()?;
    convert(&db)?;
    Ok(db)
}

/// Rewrites a file made at another page size, by an earlier build, or without incremental
/// vacuum, by another tool, in one full vacuum (ADR 3): blocks would spill into overflow pages,
/// and expiry could not shrink the file.
fn convert(db: &Connection) -> Result<(), Error> {
    let pragma = |name: &str| db.query_row(&format!("PRAGMA {name}"), [], |row| row.get(0));
    let (page, vacuum): (i64, i64) = (pragma("page_size")?, pragma("auto_vacuum")?);
    if page == PAGE && vacuum == INCREMENTAL {
        return Ok(());
    }
    // A vacuum cannot change the page size of a file in WAL mode.
    let rewritten = db.execute_batch(&format!(
        "PRAGMA journal_mode = DELETE;
         PRAGMA page_size = {PAGE};
         PRAGMA auto_vacuum = INCREMENTAL;
         VACUUM;",
    ));
    db.execute_batch("PRAGMA journal_mode = WAL")?;
    match rewritten {
        // Another process, such as `sunreye backup`, holds the file: the next open converts it.
        Err(rusqlite::Error::SqliteFailure(e, _))
            if e.code == rusqlite::ErrorCode::DatabaseBusy =>
        {
            tracing::warn!("the store is in use by another process and keeps its old page layout");
            Ok(())
        }
        other => Ok(other?),
    }
}

/// Makes the file and its WAL readable by the core alone (ADR 7): it holds the connections'
/// secrets. SQLite gives the WAL it creates the file's mode; one left by an earlier build is
/// closed here.
fn private(path: &Path) -> std::io::Result<()> {
    use std::os::unix::fs::{OpenOptionsExt as _, PermissionsExt as _};
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(path)?;
    for suffix in ["", "-wal", "-shm"] {
        let mut file = path.as_os_str().to_owned();
        file.push(suffix);
        match std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o600)) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            other => other?,
        }
    }
    Ok(())
}

/// Returns the file's free pages to the file system.
fn vacuum(db: &Connection) -> Result<(), Error> {
    // Each step frees one page and yields a row.
    let mut vacuum = db.prepare_cached("PRAGMA incremental_vacuum")?;
    let mut steps = vacuum.query([])?;
    while steps.next()?.is_some() {}
    Ok(())
}

fn is_full(error: &Error) -> bool {
    matches!(
        error,
        Error::Sqlite(rusqlite::Error::SqliteFailure(e, _)) if e.code == rusqlite::ErrorCode::DiskFull
    )
}

fn tick(time: SystemTime) -> Option<Tick> {
    time.duration_since(UNIX_EPOCH).ok().map(ticks)
}

fn time(tick: Tick) -> SystemTime {
    let millis = u64::try_from(tick).unwrap_or(0).saturating_mul(100);
    UNIX_EPOCH + Duration::from_millis(millis)
}

/// One declared series of one device.
struct Stored {
    /// Its id in the `series` table.
    id: i64,
    kind: RoleKind,
    /// Whether it stores hourly rollups: one at an hourly cadence reads its hours from its
    /// change points (ADR 3).
    rolls_hours: bool,
    track: Track,
}

impl Stored {
    const fn roll(&self, device: DeviceId) -> rollups::Roll {
        rollups::Roll {
            device: device.0,
            series: self.id,
            kind: self.kind,
            rolls_hours: self.rolls_hours,
        }
    }
}

/// Whether a series polled every `cadence` stores hourly rollups: at an hourly cadence its change
/// points already are hourly (ADR 3).
fn stores_hours(cadence: Duration) -> bool {
    cadence < Duration::from_hours(1)
}

struct Store {
    db: Connection,
    tracks: HashMap<(DeviceId, SeriesId), Stored>,
    /// The open bucket's change points: device, series id, point.
    pending: Vec<(u32, i64, Point)>,
    scratch: Vec<Point>,
    /// The open bucket, in buckets since the epoch.
    bucket: Tick,
    /// Hours before this one are packed.
    packed: Tick,
    /// History is held until the clock passes this: the build time or the last flush.
    floor: Tick,
    /// The last flush before this start.
    restart: Tick,
    /// The latest instant history has been written up to.
    clock: Tick,
    /// The last instant offered was not past `floor`.
    unsynced: bool,
    /// The plant timezone days are cut in: its name and the zone.
    zone: (String, TimeZone),
    /// Hours before this instant are rolled up; `None` before any history.
    rolled: Option<Tick>,
    /// How long change points are kept.
    retention: Duration,
    /// The last write of points found the disk full.
    full: bool,
}

impl Store {
    fn run(mut self, mut receiver: mpsc::Receiver<Command>) {
        while let Some(command) = receiver.blocking_recv() {
            match command {
                Command::Reading(reading) => self.reading(&reading),
                Command::Tick(now) => self.tick(now),
                Command::Request(Request::Shutdown(reply)) => {
                    let flushed = self.flush(self.clock);
                    // The connection closes before the caller hears back.
                    drop(self);
                    reply.send(flushed).ok();
                    return;
                }
                Command::Request(request) => self.answer(request),
            }
        }
        // Every sender is gone without a shutdown: the open bucket is lost, as in a crash.
    }

    fn set_zone(&mut self, zone: (String, TimeZone), log: Log) -> Result<(), Error> {
        self.store_meta("zone", &zone.0, log)?;
        self.zone = zone;
        Ok(())
    }

    fn retain(&mut self, keep: Duration, log: Log) -> Result<(), Error> {
        let seconds = i64::try_from(keep.as_secs()).unwrap_or(i64::MAX);
        self.store_meta("retention", &seconds, log)?;
        self.retention = keep;
        Ok(())
    }

    /// Stores a setting of storage's own, with its change-log entry.
    fn store_meta(&self, key: &str, value: &dyn rusqlite::ToSql, log: Log) -> Result<(), Error> {
        let tx = self.db.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO meta (key, value) VALUES (?1, ?2)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        log(&tx)?;
        tx.commit()?;
        Ok(())
    }

    fn answer(&mut self, request: Request) {
        match request {
            Request::Declare {
                device,
                series,
                name,
                policy,
                reply,
            } => {
                reply
                    .send(self.declare(device, series, &name, &policy))
                    .ok();
            }
            Request::History {
                device,
                name,
                from,
                to,
                reply,
            } => {
                reply.send(self.history(device, &name, from, to)).ok();
            }
            Request::Rollups {
                device,
                name,
                tier,
                range,
                reply,
            } => {
                reply.send(self.rollups(device, &name, tier, range)).ok();
            }
            Request::Carries(device, name, reply) => {
                reply.send(self.carries_named(device, &name)).ok();
            }
            Request::Rewriting(request) => self.rewriting(request),
            Request::Forecasting(request) => self.forecasting(request),
            Request::Catalog(reply) => _ = reply.send(catalog::catalog(&self.db)),
            Request::Problems(reply) => {
                let unsynced = self.unsynced.then_some(Problem::ClockUnsynced);
                let full = self.full.then_some(Problem::StorageFull);
                reply.send(unsynced.into_iter().chain(full).collect()).ok();
            }
            Request::Zone { zone, log, reply } => {
                reply.send(self.set_zone(zone, log)).ok();
            }
            Request::Retention { keep, log, reply } => {
                reply.send(self.retain(keep, log)).ok();
            }
            Request::Run(job) => job(&self.db),
            // Handled by `run`, which stops.
            Request::Shutdown(_) => {}
        }
    }

    fn tick(&mut self, now: SystemTime) {
        if let Some(now) = self.synced(now) {
            self.advance(now);
            self.clock = self.clock.max(now);
            // Retried at the next tick.
            self.prune().ok();
        }
    }

    /// The first hour whose change points are retained: every hour before it is past retention.
    fn horizon(&self) -> Tick {
        let cutoff = self.clock.saturating_sub(ticks(self.retention));
        cutoff.div_euclid(HOUR)
    }

    /// Deletes up to [`PRUNE`] expired blocks in batches, returning their pages to the file
    /// system after each.
    fn prune(&self) -> Result<(), Error> {
        let horizon = self.horizon();
        let stored = self
            .db
            .prepare_cached("SELECT device, series FROM step")?
            .query_map([], |row| Ok((row.get::<_, i64>(0)?, row.get::<_, i64>(1)?)))?
            .collect::<Result<Vec<_>, _>>()?;
        let mut budget = PRUNE;
        for (device, series) in stored {
            budget = budget.saturating_sub(self.expire(device, series, horizon, budget)?);
        }
        Ok(())
    }

    /// `time` as a tick if the clock is synced, else `None` with the problem raised.
    fn synced(&mut self, time: SystemTime) -> Option<Tick> {
        let now = tick(time).filter(|now| *now > self.floor);
        self.unsynced = now.is_none();
        now
    }

    fn reading(&mut self, reading: &Reading) {
        let Some(now) = self.synced(reading.time) else {
            return;
        };
        if !self.tracks.contains_key(&(reading.device, reading.series)) {
            return;
        }
        self.advance(now);
        self.clock = self.clock.max(now);
        if let Some(stored) = self.tracks.get_mut(&(reading.device, reading.series)) {
            stored.track.reading(now, reading.value, &mut self.scratch);
            let (device, id) = (reading.device.0, stored.id);
            self.pending
                .extend(self.scratch.drain(..).map(|point| (device, id, point)));
        }
    }

    /// Closes the open bucket once `now` is past it: gaps for silent series, then one write.
    fn advance(&mut self, now: Tick) {
        let bucket = now.div_euclid(BUCKET);
        if bucket <= self.bucket {
            return;
        }
        self.bucket = bucket;
        for ((device, _), stored) in &mut self.tracks {
            stored.track.silence(now, &mut self.scratch);
            let id = stored.id;
            self.pending
                .extend(self.scratch.drain(..).map(|point| (device.0, id, point)));
        }
        // A failed write loses the bucket, which `flush` marks: memory stays bounded.
        self.flush(now).ok();
        let hour = now.div_euclid(HOUR);
        if hour > self.packed && self.pack(hour).is_ok() {
            self.packed = hour;
        }
    }

    /// Writes the pending points and rolls up every hour closed before `now`, in one
    /// transaction. Points that cannot be written are lost: each series they belong to gets a
    /// gap at the first, written with the next points, and stores its next value afresh.
    fn flush(&mut self, now: Tick) -> Result<(), Error> {
        let mut pending = std::mem::take(&mut self.pending);
        let written = self.write(&pending, now);
        match &written {
            Ok(()) => {
                if !pending.is_empty() {
                    self.full = false;
                }
                pending.clear();
                // Unchecked work is redone by the next checkpoint.
                self.db
                    .query_row("PRAGMA wal_checkpoint(PASSIVE)", [], |_| Ok(()))
                    .ok();
            }
            Err(e) => {
                self.full = is_full(e);
                self.lose(&mut pending);
            }
        }
        self.pending = pending;
        written
    }

    /// Turns the points of a failed write into one gap per series at its first point.
    fn lose(&mut self, pending: &mut Vec<(u32, i64, Point)>) {
        pending.sort_by_key(|&(device, series, point)| (device, series, point.time));
        pending.dedup_by_key(|&mut (device, series, _)| (device, series));
        for (_, _, point) in pending.iter_mut() {
            point.value = None;
        }
        for ((device, _), stored) in &mut self.tracks {
            if pending
                .iter()
                .any(|&(d, s, _)| (d, s) == (device.0, stored.id))
            {
                stored.track.rebase(None);
            }
        }
    }

    fn write(&mut self, pending: &[(u32, i64, Point)], now: Tick) -> Result<(), Error> {
        let mut tx = self.db.unchecked_transaction()?;
        {
            let mut insert = tx.prepare_cached(
                "INSERT INTO hot (device, series, time, value) VALUES (?1, ?2, ?3, ?4)",
            )?;
            for (device, series, point) in pending {
                insert.execute(params![device, series, point.time, point.value])?;
            }
        }
        tx.execute(
            "INSERT INTO meta (key, value) VALUES ('flushed', ?1)
             ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            [self.clock],
        )?;
        // A rollup that fails is retried on the next flush; the points are written regardless.
        let rollup = tx.savepoint()?;
        let rolled = if let Ok(rolled) = self.roll(&rollup, pending, now) {
            rollup.commit()?;
            rolled
        } else {
            drop(rollup);
            self.rolled
        };
        tx.commit()?;
        self.rolled = rolled;
        Ok(())
    }

    /// Packs every hot row before `hour` into its hour's block.
    fn pack(&mut self, hour: Tick) -> Result<(), Error> {
        let limit = hour.saturating_mul(HOUR);
        let tx = self.db.transaction()?;
        let rows = tx
            .prepare(
                "SELECT device, series, time, value FROM hot WHERE time < ?1
                 ORDER BY device, series, time",
            )?
            .query_map([limit], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, i64>(1)?,
                    Point {
                        time: row.get(2)?,
                        value: row.get(3)?,
                    },
                ))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for group in rows.chunk_by(|a, b| {
            (a.0, a.1, a.2.time.div_euclid(HOUR)) == (b.0, b.1, b.2.time.div_euclid(HOUR))
        }) {
            if let Some(&(device, series, first)) = group.first() {
                let points = group.iter().map(|row| row.2);
                write_block(&tx, device, series, first.time.div_euclid(HOUR), points)?;
            }
        }
        tx.execute("DELETE FROM hot WHERE time < ?1", [limit])?;
        tx.commit()?;
        Ok(())
    }

    fn declare(
        &mut self,
        device: DeviceId,
        series: SeriesId,
        name: &str,
        policy: &Policy,
    ) -> Result<(), Error> {
        let id = self.series_id(name)?;
        self.describe(device, id, policy)?;
        let track = if let Some(declared) = self.tracks.get(&(device, series)) {
            let track = declared.track.retune(policy);
            // Points pending under the old policy are written before it changes.
            self.flush(self.clock)?;
            track
        } else {
            let last = self.last(device.0, id)?;
            Track::resume(policy, last, self.restart)
        };
        let stored = Stored {
            id,
            kind: policy.kind,
            rolls_hours: stores_hours(policy.cadence),
            track,
        };
        self.tracks.insert((device, series), stored);
        Ok(())
    }

    /// Records the step, kind, unit and cadence `series` of `device` is stored in, refusing
    /// another step.
    fn describe(&self, device: DeviceId, series: i64, policy: &Policy) -> Result<(), Error> {
        self.step(device, series, policy.step)?;
        let cadence = i64::try_from(policy.cadence.as_secs()).unwrap_or(i64::MAX);
        self.db.execute(
            "UPDATE step SET kind = ?3, unit = ?4, cadence = ?5 WHERE device = ?1 AND series = ?2",
            params![
                device.0,
                series,
                kind_name(policy.kind),
                policy.unit,
                cadence
            ],
        )?;
        Ok(())
    }

    /// Records the step `series` of `device` is stored in, refusing another.
    fn step(&self, device: DeviceId, series: i64, step: f64) -> Result<(), Error> {
        let stored: Option<f64> = self
            .db
            .query_row(
                "SELECT step FROM step WHERE device = ?1 AND series = ?2",
                params![device.0, series],
                |row| row.get(0),
            )
            .optional()?;
        match stored {
            Some(stored) if (stored - step).abs() > stored * 1e-9 => Err(Error::StepChanged),
            Some(_) => Ok(()),
            None => {
                self.db.execute(
                    "INSERT INTO step (device, series, step) VALUES (?1, ?2, ?3)",
                    params![device.0, series, step],
                )?;
                Ok(())
            }
        }
    }

    fn rewriting(&mut self, request: Rewriting) {
        match request {
            Rewriting::Rebuild {
                device,
                series,
                range,
                reply,
            } => {
                reply.send(self.rebuild(device, series, range)).ok();
            }
            Rewriting::Replace {
                device,
                series,
                range,
                points,
                reply,
            } => {
                reply
                    .send(self.replace(device, series, range, &points))
                    .ok();
            }
            Rewriting::Import {
                device,
                name,
                policy,
                backfill,
                reply,
            } => {
                reply
                    .send(self.import(device, &name, &policy, &backfill))
                    .ok();
            }
        }
    }

    fn forecasting(&mut self, request: Forecasting) {
        match request {
            Forecasting::Forecast {
                device,
                name,
                issue,
                reply,
            } => {
                reply.send(self.forecast(device, &name, &issue)).ok();
            }
            Forecasting::Forecasts {
                device,
                name,
                from,
                to,
                reply,
            } => {
                reply.send(self.forecasts(device, &name, from, to)).ok();
            }
            Forecasting::Delete {
                device,
                targets,
                reply,
            } => {
                let from = tick(targets.start).unwrap_or(0);
                let to = tick(targets.end).unwrap_or(0);
                let deleted = forecast::delete(&self.db, device.0, from..to);
                reply.send(deleted.map_err(Error::from)).ok();
            }
        }
    }

    fn forecast(&mut self, device: DeviceId, name: &str, issue: &Issue) -> Result<(), Error> {
        let series = self.series_id(name)?;
        self.step(device, series, issue.step)?;
        let issued = tick(issue.issued).unwrap_or(0);
        let points = issue
            .values
            .iter()
            .filter_map(|&(target, value)| Some((tick(target)?, quantise(value, issue.step)?)));
        let tx = self.db.transaction()?;
        forecast::write(&tx, (device.0, series), issued, points, issue.keep)?;
        tx.commit()?;
        Ok(())
    }

    fn forecasts(
        &self,
        device: DeviceId,
        name: &str,
        from: SystemTime,
        to: SystemTime,
    ) -> Result<Vec<Forecast>, Error> {
        let Some((series, step)) = lookup(&self.db, device, name)? else {
            return Ok(Vec::new());
        };
        let from = tick(from).unwrap_or(0);
        let to = tick(to).unwrap_or(0);
        Ok(forecast::read(&self.db, device.0, series, from, to)?
            .into_iter()
            .map(|(target, issued, value)| Forecast {
                target: time(target),
                issued: time(issued),
                #[expect(clippy::cast_precision_loss, reason = "values are bounded to ±2^53")]
                value: value as f64 * step,
            })
            .collect())
    }

    /// Deletes up to `budget` blocks of one series before hour `horizon`; returns how many.
    fn expire(
        &self,
        device: i64,
        series: i64,
        horizon: Tick,
        budget: usize,
    ) -> Result<usize, Error> {
        let mut delete = self.db.prepare_cached(
            "DELETE FROM block WHERE device = ?1 AND series = ?2 AND hour IN (
               SELECT hour FROM block WHERE device = ?1 AND series = ?2 AND hour < ?3
               ORDER BY hour LIMIT ?4
             )",
        )?;
        let mut expired = 0;
        while expired < budget {
            let batch = i64::try_from(BATCH.min(budget - expired)).unwrap_or(0);
            let deleted = delete.execute(params![device, series, horizon, batch])?;
            if deleted == 0 {
                break;
            }
            expired += deleted;
            vacuum(&self.db)?;
        }
        Ok(expired)
    }

    /// The id and step of a series stored for `device`.
    fn series_id(&self, name: &str) -> Result<i64, Error> {
        let id = self
            .db
            .query_row("SELECT id FROM series WHERE name = ?1", [name], |row| {
                row.get(0)
            })
            .optional()?;
        if let Some(id) = id {
            return Ok(id);
        }
        let id: i64 = self
            .db
            .query_row("SELECT count(*) FROM series", [], |row| row.get(0))?;
        self.db.execute(
            "INSERT INTO series (name, id) VALUES (?1, ?2)",
            params![name, id],
        )?;
        Ok(id)
    }

    /// The last stored point of a series.
    fn last(&self, device: u32, series: i64) -> Result<Option<Point>, Error> {
        let hot = self
            .db
            .query_row(
                "SELECT time, value FROM hot WHERE device = ?1 AND series = ?2
                 ORDER BY time DESC LIMIT 1",
                params![device, series],
                |row| {
                    Ok(Point {
                        time: row.get(0)?,
                        value: row.get(1)?,
                    })
                },
            )
            .optional()?;
        if hot.is_some() {
            return Ok(hot);
        }
        Ok(block_before(&self.db, device, series, Tick::MAX)?
            .last()
            .copied())
    }

    fn history(
        &self,
        device: DeviceId,
        name: &str,
        from: SystemTime,
        to: SystemTime,
    ) -> Result<Vec<ChangePoint>, Error> {
        let Some((series, step)) = lookup(&self.db, device, name)? else {
            return Ok(Vec::new());
        };
        let from = tick(from).unwrap_or(0);
        let to = tick(to).unwrap_or(0);
        Ok(points(&self.db, device.0, series, from, to)?
            .iter()
            .map(|p| ChangePoint {
                time: time(p.time),
                #[expect(clippy::cast_precision_loss, reason = "values are bounded to ±2^53")]
                value: p.value.map(|v| v as f64 * step),
            })
            .collect())
    }
}

/// A kind as the `step` table spells it.
const fn kind_name(kind: RoleKind) -> &'static str {
    match kind {
        RoleKind::Measurement => "measurement",
        RoleKind::Counter => "counter",
        RoleKind::Status => "status",
        RoleKind::Held => "held",
    }
}

/// The id and step of a device's series, if it has history.
fn lookup(db: &Connection, device: DeviceId, name: &str) -> Result<Option<(i64, f64)>, Error> {
    Ok(db
        .query_row(
            "SELECT series.id, step.step FROM series JOIN step ON step.series = series.id
             WHERE series.name = ?1 AND step.device = ?2",
            params![name, device.0],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()?)
}

/// The points of a series from `from` to `to`, led by the one in force at `from`.
fn points(
    db: &Connection,
    device: u32,
    series: i64,
    from: Tick,
    to: Tick,
) -> Result<Vec<Point>, Error> {
    let mut points = block_before(db, device, series, from.div_euclid(HOUR))?;
    points.extend(blocks(
        db,
        device,
        series,
        from.div_euclid(HOUR),
        to.div_euclid(HOUR),
    )?);
    let hot = db
        .prepare_cached(
            "SELECT time, value FROM hot WHERE device = ?1 AND series = ?2 AND time < ?3
             ORDER BY time",
        )?
        .query_map(params![device, series, to], |row| {
            Ok(Point {
                time: row.get(0)?,
                value: row.get(1)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    points.extend(hot);
    // A late gap waits in `hot` while its hour is already a block.
    points.sort_by_key(|p| p.time);
    let start = points.partition_point(|p| p.time < from).saturating_sub(1);
    points.drain(..start);
    points.retain(|p| p.time < to);
    Ok(points)
}

/// The points of the last block before `hour`.
fn block_before(
    db: &Connection,
    device: u32,
    series: i64,
    hour: Tick,
) -> Result<Vec<Point>, Error> {
    decode_blocks(
        db,
        "SELECT hour, data FROM block WHERE device = ?1 AND series = ?2 AND hour < ?3
             ORDER BY hour DESC LIMIT 1",
        params![device, series, hour],
    )
}

/// The points of the blocks from hour `from` to hour `to`, inclusive.
fn blocks(
    db: &Connection,
    device: u32,
    series: i64,
    from: Tick,
    to: Tick,
) -> Result<Vec<Point>, Error> {
    decode_blocks(
        db,
        "SELECT hour, data FROM block WHERE device = ?1 AND series = ?2
             AND hour >= ?3 AND hour <= ?4 ORDER BY hour",
        params![device, series, from, to],
    )
}

fn decode_blocks(
    db: &Connection,
    sql: &str,
    params: &[&dyn rusqlite::ToSql],
) -> Result<Vec<Point>, Error> {
    let mut statement = db.prepare_cached(sql)?;
    let mut rows = statement.query(params)?;
    let mut points = Vec::new();
    while let Some(row) = rows.next()? {
        let hour: Tick = row.get(0)?;
        let data: Vec<u8> = row.get(1)?;
        points.extend(block::decode(hour * HOUR, &data).ok_or(Error::Corrupt)?);
    }
    Ok(points)
}

/// Writes one hour's points, merged with any block already stored for that hour.
fn write_block(
    tx: &Transaction<'_>,
    device: i64,
    series: i64,
    hour: Tick,
    points: impl Iterator<Item = Point>,
) -> Result<(), Error> {
    let existing: Option<Vec<u8>> = tx
        .query_row(
            "SELECT data FROM block WHERE device = ?1 AND series = ?2 AND hour = ?3",
            params![device, series, hour],
            |row| row.get(0),
        )
        .optional()?;
    let mut merged = match existing {
        Some(data) => block::decode(hour * HOUR, &data).ok_or(Error::Corrupt)?,
        None => Vec::new(),
    };
    merged.extend(points);
    merged.sort_by_key(|p| p.time);
    tx.execute(
        "INSERT INTO block (device, series, hour, data) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT DO UPDATE SET data = excluded.data",
        params![device, series, hour, block::encode(hour * HOUR, &merged)],
    )?;
    Ok(())
}
