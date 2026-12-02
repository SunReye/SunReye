//! The plant's location (ADR 17): set by the admin, stored to 0.01°, every change appended to the
//! change log (ADR 19).
//!
//! The location module owns the `location` table. The weather device and the solar forecast watch
//! it, so a change applies at once.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::StatusCode;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use tokio::sync::watch;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Clock, Code, Problem, ProblemDetails, Refused, internal};
use crate::changes::{self, Action, Entry, Subject};
use crate::storage::{Database, Error};

mod tint;

pub use tint::Tint;

const BODY: Problem = Problem {
    status: StatusCode::BAD_REQUEST,
    code: Code::RequestBody,
};
const NONE: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::LocationNone,
};
const VALUE: Problem = Problem {
    status: StatusCode::UNPROCESSABLE_ENTITY,
    code: Code::LocationValue,
};
const OPTED_IN: Problem = Problem {
    status: StatusCode::CONFLICT,
    code: Code::SiteOptedIn,
};
const NO_REGION: Problem = Problem {
    status: StatusCode::UNPROCESSABLE_ENTITY,
    code: Code::SiteNoRegion,
};
/// Who sets the location: the one admin (ADR 9).
const ACTOR: &str = "admin";

/// The plant's location in degrees, north and east positive.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, ToSchema)]
pub struct Location {
    pub latitude: f64,
    pub longitude: f64,
}

impl Location {
    /// To 0.01° (about 1 km), as it is stored and may leave the home.
    #[must_use]
    pub fn rounded(self) -> Self {
        let sunreye_pv::Location {
            latitude,
            longitude,
        } = sunreye_pv::Location {
            latitude: self.latitude,
            longitude: self.longitude,
        }
        .rounded();
        Self {
            latitude,
            longitude,
        }
    }
}

/// What the `location` table holds.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Stored {
    position: Location,
    /// The admin opted in to the site context (ADR 33), so the position is not rounded.
    exact: bool,
}

/// What the `location` table held, to be put back where a load that began from it fails.
#[derive(Debug, Clone, Copy)]
pub struct Saved(Option<Stored>);

/// The location feature module; clones share one location.
///
/// The position it stores is rounded to 0.01° until the admin opts in to the site context. What
/// the weather, the forecasts and the typical year follow ([`PlantLocation::watch`]) is always the
/// rounded one, so opting in never lets the exact position leave in a weather request.
#[derive(Debug, Clone)]
pub struct PlantLocation {
    database: Database,
    /// The rounded location.
    current: Arc<watch::Sender<Option<Location>>>,
    stored: Arc<watch::Sender<Option<Stored>>>,
}

impl PlantLocation {
    /// Reads the stored location.
    ///
    /// # Errors
    /// The file cannot be read.
    pub async fn open(database: Database) -> Result<Self, Error> {
        let stored = database.run(read).await?;
        Ok(Self {
            database,
            current: Arc::new(watch::channel(stored.map(|s| s.position.rounded())).0),
            stored: Arc::new(watch::channel(stored).0),
        })
    }

    /// The rounded location, now and after each change.
    #[must_use]
    pub fn watch(&self) -> watch::Receiver<Option<Location>> {
        self.current.subscribe()
    }

    /// The location as stored: exact while the admin is opted in to the site context.
    #[must_use]
    pub fn position(&self) -> Option<Location> {
        self.stored.borrow().map(|stored| stored.position)
    }

    /// The exact position, only while the admin is opted in.
    #[must_use]
    pub fn exact(&self) -> Option<Location> {
        self.stored
            .borrow()
            .and_then(|stored| stored.exact.then_some(stored.position))
    }

    /// Sets the location at `changed`, rounded to 0.01°. While the admin is opted in it is the
    /// site context's: the same position (as typed or rounded) changes nothing and answers the
    /// exact one, another is refused.
    ///
    /// # Errors
    /// A coordinate off the globe, a position other than the one held while opted in, or the file
    /// cannot be written.
    pub async fn set(&self, location: Location, changed: SystemTime) -> Result<Location, Refused> {
        on_globe(location)?;
        if let Some(held) = self.exact() {
            if location.rounded() != held.rounded() {
                return Err(OPTED_IN.into());
            }
            return Ok(held);
        }
        let kept = location.rounded();
        self.store(
            Stored {
                position: kept,
                exact: false,
            },
            changed,
        )
        .await?;
        self.current.send_replace(Some(kept));
        Ok(kept)
    }

    /// Stores the exact position and the opt-in at `changed`.
    ///
    /// # Errors
    /// A coordinate off the globe, a position no region covers, or the file cannot be written.
    pub async fn opt_in(&self, location: Location, changed: SystemTime) -> Result<(), Refused> {
        on_globe(location)?;
        in_a_region(location)?;
        let stored = Stored {
            position: location,
            exact: true,
        };
        self.store(stored, changed).await?;
        Ok(())
    }

    /// What the table holds now.
    #[must_use]
    pub fn saved(&self) -> Saved {
        Saved(*self.stored.borrow())
    }

    /// Lets the followers of the rounded location know the stored one, once what it is for has
    /// worked: an exact position is stored before its load, and nothing follows it until then.
    pub fn announce(&self) {
        let stored = *self.stored.borrow();
        if let Some(stored) = stored {
            self.follow(stored.position);
        }
    }

    /// Puts back what the table held, at `changed`: a position stored and rounded as it was, or
    /// none. The exact positions the attempt left in the change log are dropped with it.
    ///
    /// # Errors
    /// The file cannot be written.
    pub async fn restore(&self, saved: Saved, changed: SystemTime) -> Result<(), Problem> {
        let Saved(held) = saved;
        let Some(held) = held else {
            self.database
                .run(move |db| forget(db, changed))
                .await
                .map_err(internal)?;
            self.stored.send_replace(None);
            return Ok(());
        };
        self.store(held, changed).await
    }

    /// Rounds the stored location again at `changed`, if it is exact.
    ///
    /// # Errors
    /// The file cannot be written.
    pub async fn opt_out(&self, changed: SystemTime) -> Result<(), Problem> {
        let Some(exact) = self.exact() else {
            return Ok(());
        };
        let rounded = exact.rounded();
        self.store(
            Stored {
                position: rounded,
                exact: false,
            },
            changed,
        )
        .await?;
        self.follow(rounded);
        Ok(())
    }

    /// Writes the row and its log entry in one transaction.
    async fn store(&self, stored: Stored, changed: SystemTime) -> Result<(), Problem> {
        self.database
            .run(move |db| write(db, stored, changed))
            .await
            .map_err(internal)?;
        self.stored.send_replace(Some(stored));
        Ok(())
    }

    /// Lets the followers of the rounded location know only if it moved.
    fn follow(&self, position: Location) {
        let rounded = position.rounded();
        self.current.send_if_modified(|current| {
            let moved = *current != Some(rounded);
            *current = Some(rounded);
            moved
        });
    }

    /// The location routes: the admin's location and everyone's sun tint.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new()
            .routes(routes!(location, set_location))
            .routes(routes!(sun_tint))
    }
}

fn on_globe(location: Location) -> Result<(), Problem> {
    let on_globe = (-90.0..=90.0).contains(&location.latitude)
        && (-180.0..=180.0).contains(&location.longitude);
    if on_globe { Ok(()) } else { Err(VALUE) }
}

/// Told offline, from the region list's outlines (ADR 33).
fn in_a_region(location: Location) -> Result<(), Refused> {
    if sunreye_site::region_at(location.latitude, location.longitude).is_some() {
        return Ok(());
    }
    Err(Refused {
        regions: sunreye_site::REGIONS
            .iter()
            .map(|region| region.name.to_owned())
            .collect(),
        ..Refused::from(NO_REGION)
    })
}

/// Removes the row, with its entry in the log, and the exact positions the log holds.
fn forget(db: &Connection, changed: SystemTime) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    drop_exact_positions(&tx)?;
    tx.execute("DELETE FROM location", [])?;
    let entry = Entry {
        subject: Subject::Location,
        id: 0,
        action: Action::Remove,
        state: None,
        actor: ACTOR,
        changed,
        applies_from: changed,
    };
    changes::append(&tx, &entry)?;
    tx.commit()
}

fn read(db: &Connection) -> rusqlite::Result<Option<Stored>> {
    db.query_row(
        "SELECT latitude, longitude, exact FROM location",
        [],
        |row| {
            Ok(Stored {
                position: Location {
                    latitude: row.get(0)?,
                    longitude: row.get(1)?,
                },
                exact: row.get(2)?,
            })
        },
    )
    .optional()
}

fn write(db: &Connection, stored: Stored, changed: SystemTime) -> rusqlite::Result<()> {
    let tx = db.unchecked_transaction()?;
    if !stored.exact {
        drop_exact_positions(&tx)?;
    }
    tx.execute(
        "INSERT INTO location (id, latitude, longitude, exact) VALUES (0, ?1, ?2, ?3)
         ON CONFLICT (id) DO UPDATE SET latitude = excluded.latitude,
         longitude = excluded.longitude, exact = excluded.exact",
        params![
            stored.position.latitude,
            stored.position.longitude,
            stored.exact
        ],
    )?;
    let entry = Entry {
        subject: Subject::Location,
        id: 0,
        action: Action::Change,
        state: serde_json::to_value(stored.position).ok(),
        actor: ACTOR,
        changed,
        applies_from: changed,
    };
    changes::append(&tx, &entry)?;
    tx.commit()
}

/// Opting out takes the exact position out of Home (ADR 33): every log entry whose position is
/// not its own rounding keeps that a change happened and loses the coordinates.
fn drop_exact_positions(db: &Connection) -> rusqlite::Result<()> {
    let mut states = db
        .prepare("SELECT id, state FROM change WHERE subject = 'location' AND state IS NOT NULL")?;
    let exact: Vec<i64> = states
        .query_map([], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter(|(_, state)| {
            serde_json::from_str::<Location>(state).is_ok_and(|at| at != at.rounded())
        })
        .map(|(id, _)| id)
        .collect();
    for id in exact {
        db.execute("UPDATE change SET state = NULL WHERE id = ?1", [id])?;
    }
    Ok(())
}

type LocationState = State<(PlantLocation, Clock)>;

/// The plant's location.
#[utoipa::path(get, path = "/api/v1/location", responses(
    (status = 200, body = Location),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn location(State((location, _)): LocationState) -> Result<Json<Location>, Problem> {
    location.position().map(Json).ok_or(NONE)
}

/// Sets the plant's location, stored to 0.01°; the weather and solar forecasts follow at once. While
/// the admin is opted in to the site context the position is its own: the same one changes nothing
/// and is answered exact, another is refused `site.opted-in`.
#[utoipa::path(put, path = "/api/v1/location", request_body = Location, responses(
    (status = 200, body = Location),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn set_location(
    State((location, clock)): LocationState,
    body: Result<Json<Location>, JsonRejection>,
) -> Result<Json<Location>, Refused> {
    let Json(draft) = body.map_err(|_| BODY)?;
    Ok(Json(location.set(draft, clock()).await?))
}

/// The sun tint over the plant, without its location.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
pub struct SunTint {
    /// `null` until the location is set.
    pub tint: Option<Tint>,
}

/// The backdrop's tint for the sun over the plant now; viewers read it, never the location.
#[utoipa::path(get, path = "/api/v1/sun-tint", responses(
    (status = 200, body = SunTint),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn sun_tint(State((location, clock)): LocationState) -> Json<SunTint> {
    let current = *location.current.borrow();
    let unix = clock().duration_since(UNIX_EPOCH).map_or(0, |since| {
        i64::try_from(since.as_secs()).unwrap_or(i64::MAX)
    });
    Json(SunTint {
        tint: current.map(|here| tint::tint_at(here, unix)),
    })
}

#[cfg(test)]
mod tests;
