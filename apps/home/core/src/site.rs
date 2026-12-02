//! The site context (ADR 33): the admin's opt-in to public site data, and the one gate every
//! request to a site service passes.
//!
//! Nothing is fetched until the admin opts in. The exact position is stored, through the location
//! module, only from then on; opting out rounds it again and cancels a running load.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::SystemTime;

use axum::Json;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::StatusCode;
use serde::Serialize;
use tokio::sync::watch;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Clock, Code, Problem, ProblemDetails, Refused};
use crate::location::{Location, PlantLocation};

const BODY: Problem = Problem {
    status: StatusCode::BAD_REQUEST,
    code: Code::RequestBody,
};

/// The running load's cancellation, if one runs.
type Slot = Arc<Mutex<Option<watch::Sender<bool>>>>;

fn locked(slot: &Slot) -> std::sync::MutexGuard<'_, Option<watch::Sender<bool>>> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The site context; clones share one opt-in and one load slot.
#[derive(Debug, Clone)]
pub struct SiteContext {
    location: PlantLocation,
    load: Slot,
}

/// Why no load may begin.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoadRefused {
    NotOptedIn,
    /// One load at a time.
    Running,
}

/// The one running load: it ends the load slot when dropped, and learns when the admin opts out.
#[derive(Debug)]
pub struct Load {
    slot: Slot,
    cancel: watch::Receiver<bool>,
}

impl Load {
    /// The admin opted out since the load began: it makes no further request.
    #[must_use]
    pub fn cancelled(&self) -> bool {
        *self.cancel.borrow()
    }
}

impl Drop for Load {
    fn drop(&mut self) {
        let mut slot = locked(&self.slot);
        if slot
            .as_ref()
            .is_some_and(|sender| sender.subscribe().same_channel(&self.cancel))
        {
            *slot = None;
        }
    }
}

impl SiteContext {
    #[must_use]
    pub fn new(location: PlantLocation) -> Self {
        Self {
            location,
            load: Slot::default(),
        }
    }

    /// The position a request to a site service may carry: the exact one, and only while the
    /// admin is opted in. Every such request asks here first.
    #[must_use]
    pub fn request_position(&self) -> Option<Location> {
        self.location.exact()
    }

    /// Begins the one load.
    ///
    /// # Errors
    /// The admin has not opted in, or a load runs.
    pub fn begin_load(&self) -> Result<Load, LoadRefused> {
        self.request_position().ok_or(LoadRefused::NotOptedIn)?;
        let (cancel, cancelled) = watch::channel(false);
        {
            let mut slot = locked(&self.load);
            if slot.is_some() {
                return Err(LoadRefused::Running);
            }
            *slot = Some(cancel);
        }
        Ok(Load {
            slot: Arc::clone(&self.load),
            cancel: cancelled,
        })
    }

    /// Opts in with the exact `position` at `changed`.
    ///
    /// # Errors
    /// The position is off the globe or in no region, or the file cannot be written.
    pub async fn opt_in(&self, position: Location, changed: SystemTime) -> Result<(), Refused> {
        self.location.opt_in(position, changed).await
    }

    /// Opts out at `changed`: cancels a running load, then rounds the location again.
    ///
    /// # Errors
    /// The file cannot be written.
    pub async fn opt_out(&self, changed: SystemTime) -> Result<(), Problem> {
        let running = locked(&self.load).take();
        if let Some(cancel) = running {
            cancel.send_replace(true);
        }
        self.location.opt_out(changed).await
    }

    /// The site routes: the admin's opt-in.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new().routes(routes!(site, opt_in, opt_out))
    }
}

/// Where the site context stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Site {
    /// The admin opted in to "Load site from public data"; the exact position is stored.
    pub opted_in: bool,
    /// The regions Home has public site services for.
    pub regions: Vec<String>,
}

impl SiteContext {
    fn status(&self) -> Site {
        Site {
            opted_in: self.request_position().is_some(),
            regions: sunreye_site::REGIONS
                .iter()
                .map(|region| region.name.to_owned())
                .collect(),
        }
    }
}

type Routed = State<(SiteContext, Clock)>;

/// Whether the admin opted in to the site context, and the regions there are.
#[utoipa::path(get, path = "/api/v1/site", responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn site(State((site, _)): Routed) -> Json<Site> {
    Json(site.status())
}

/// Opts in to loading the site from public data with the exact position, which is then stored
/// as typed. A position no region covers is refused.
#[utoipa::path(put, path = "/api/v1/site", request_body = Location, responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn opt_in(
    State((site, clock)): Routed,
    body: Result<Json<Location>, JsonRejection>,
) -> Result<Json<Site>, Refused> {
    let Json(position) = body.map_err(|_| BODY)?;
    site.opt_in(position, clock()).await?;
    Ok(Json(site.status()))
}

/// Opts out: the stored location is rounded to 0.01° again and a running load is cancelled.
#[utoipa::path(delete, path = "/api/v1/site", responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn opt_out(State((site, clock)): Routed) -> Result<Json<Site>, Problem> {
    site.opt_out(clock()).await?;
    Ok(Json(site.status()))
}
