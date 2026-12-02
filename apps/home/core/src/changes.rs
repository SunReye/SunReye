//! The change log (ADR 19): every configuration change, appended with its actor, the instant it
//! was made and the instant it applies from.
//!
//! The change-log module owns the `change` table. A module appends inside its own transaction, so
//! a change and its entry commit together.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::Json;
use axum::extract::State;
use rusqlite::{Connection, params};
use serde::Serialize;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Problem, ProblemDetails, internal};
use crate::storage::Database;

/// What a change is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Subject {
    Connection,
    Device,
    /// A profile index an admin added (ADR 8).
    Index,
    /// The plant's location, id 0.
    Location,
    /// A viewer account (ADR 9).
    Viewer,
    /// A bearer token (ADR 9).
    Token,
    /// A plant topology version (ADR 14).
    Topology,
    /// A setting's write enable (ADR 8); the id is the device's, the state names the setting.
    Enable,
    /// A profile update the admin applied (ADR 8); id 0, the state names the profile.
    Profile,
    /// A tariff version (ADR 12).
    Tariff,
    /// A layout version (ADR 17); the state holds its counts of strings and modules.
    Layout,
    /// The investment payback is measured against (ADR 12), id 0.
    Investment,
    /// The plant timezone (ADR 3), id 0.
    Zone,
    /// Change-point retention (ADR 3), id 0.
    Retention,
    /// The bidding zone the spot prices are fetched for (ADR 12), id 0.
    Spot,
    /// A deadband override (ADR 4); the id is the device's, the state names the role.
    Deadband,
    /// An Explore saved view (ADR 22).
    View,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Add,
    Change,
    Remove,
    /// A tariff applying from the past, its prices and costs rebuilt (ADR 12).
    Reprice,
}

/// One configuration change.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub subject: Subject,
    pub id: u32,
    pub action: Action,
    /// The subject after the change, as the API reads it: never a secret. `None` once removed.
    pub state: Option<serde_json::Value>,
    pub actor: &'static str,
    pub changed: SystemTime,
    pub applies_from: SystemTime,
}

/// Appends `entry` on `db`, inside the caller's transaction.
///
/// # Errors
/// The file cannot be written.
pub fn append(db: &Connection, entry: &Entry) -> rusqlite::Result<()> {
    let state = entry.state.as_ref().map(serde_json::Value::to_string);
    db.execute(
        "INSERT INTO change (changed, applies_from, actor, subject, subject_id, action, state)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            seconds(entry.changed),
            seconds(entry.applies_from),
            entry.actor,
            name(&entry.subject),
            entry.id,
            name(&entry.action),
            state
        ],
    )?;
    Ok(())
}

/// Keeps each of `subject`'s entries that `drop` picks by its state and blanks that state: the
/// entry stays, what it held is gone. Inside the caller's transaction.
///
/// # Errors
/// The file cannot be written.
pub fn drop_states(
    db: &Connection,
    subject: Subject,
    drop: impl Fn(&serde_json::Value) -> bool,
) -> rusqlite::Result<()> {
    let mut states =
        db.prepare("SELECT id, state FROM change WHERE subject = ?1 AND state IS NOT NULL")?;
    let picked: Vec<i64> = states
        .query_map([name(&subject)], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter(|(_, state)| serde_json::from_str(state).is_ok_and(|state| drop(&state)))
        .map(|(id, _)| id)
        .collect();
    for id in picked {
        db.execute("UPDATE change SET state = NULL WHERE id = ?1", [id])?;
    }
    Ok(())
}

/// The change-log feature module.
#[derive(Debug, Clone)]
pub struct Changes {
    database: Database,
}

impl Changes {
    #[must_use]
    pub const fn new(database: Database) -> Self {
        Self { database }
    }

    /// The change log route, behind the admin's session.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new().routes(routes!(changes))
    }
}

/// A unit enum's serde name, as stored.
fn name(value: &impl Serialize) -> String {
    serde_json::to_value(value)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .unwrap_or_default()
}

pub(crate) fn seconds(time: SystemTime) -> i64 {
    let since = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_secs()).unwrap_or(i64::MAX)
}

pub(crate) fn rfc3339(seconds: i64) -> String {
    crate::api::rfc3339(UNIX_EPOCH + Duration::from_secs(u64::try_from(seconds).unwrap_or(0)))
}

/// One entry of the change log.
#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
struct LoggedChange {
    /// RFC 3339, UTC.
    changed: String,
    /// RFC 3339, UTC.
    applies_from: String,
    actor: String,
    /// `connection`, `device`, `index`, `location`, `viewer`, `token`, `topology`, `enable`, `profile`, `tariff`, `layout` or `investment`.
    subject: String,
    /// The subject's id.
    id: u32,
    /// `add`, `change`, `remove` or `reprice`.
    action: String,
    /// The subject after the change, as its own route reads it; `null` once removed.
    state: Option<serde_json::Value>,
}

#[derive(Serialize, ToSchema)]
struct Log {
    changes: Vec<LoggedChange>,
}

fn read(db: &Connection) -> rusqlite::Result<Vec<LoggedChange>> {
    db.prepare(
        "SELECT changed, applies_from, actor, subject, subject_id, action, state
         FROM change ORDER BY id",
    )?
    .query_map([], |row| {
        let state: Option<String> = row.get(6)?;
        Ok(LoggedChange {
            changed: rfc3339(row.get(0)?),
            applies_from: rfc3339(row.get(1)?),
            actor: row.get(2)?,
            subject: row.get(3)?,
            id: row.get(4)?,
            action: row.get(5)?,
            state: state.and_then(|s| serde_json::from_str(&s).ok()),
        })
    })?
    .collect()
}

/// Every configuration change, oldest first.
#[utoipa::path(get, path = "/api/v1/changes", responses(
    (status = 200, body = Log),
    (status = 401, body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn changes(State(changes): State<Changes>) -> Result<Json<Log>, Problem> {
    let changes = changes.database.run(read).await.map_err(internal)?;
    Ok(Json(Log { changes }))
}
