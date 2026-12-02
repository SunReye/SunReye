//! The site context (ADR 33): the admin's opt-in to public site data, the one gate every request
//! to a site service passes, and the job that fetches the aerial image.
//!
//! Nothing is fetched until the admin opts in. The exact position is stored, through the location
//! module, only from then on; opting out rounds it again, cancels a running load and deletes what
//! was fetched. A load that fails does not take the opt-in: the site stands as it was.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::SystemTime;

use axum::Json;
use axum::body::Body;
use axum::extract::State;
use axum::extract::rejection::JsonRejection;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde::{Deserialize, Serialize};
use tokio::sync::watch;
use utoipa::ToSchema;
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Clock, Code, Problem, ProblemDetails, Refused, internal};
use crate::location::{Location, PlantLocation, Saved};
use crate::profiles::Fetch;

#[cfg(test)]
pub(crate) mod fake;
mod files;

pub use files::{AerialFrame, Files};

/// The side of the site square in metres (ADR 33).
pub const SQUARE: f64 = 500.0;

const BODY: Problem = Problem {
    status: StatusCode::BAD_REQUEST,
    code: Code::RequestBody,
};
const BUSY: Problem = Problem {
    status: StatusCode::CONFLICT,
    code: Code::SiteBusy,
};
const NOT_OPTED_IN: Problem = Problem {
    status: StatusCode::CONFLICT,
    code: Code::SiteNotOptedIn,
};
const NONE: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::SiteNone,
};

/// The running load's cancellation, if one runs.
type Slot = Arc<Mutex<Option<watch::Sender<bool>>>>;

fn locked(slot: &Slot) -> std::sync::MutexGuard<'_, Option<watch::Sender<bool>>> {
    slot.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Why a load failed, as the API says it: it changed nothing.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "kebab-case")]
pub enum Reason {
    /// No region's service covers the position.
    NoRegion,
    /// The service could not be reached.
    Network,
    /// The service answered an error.
    Service,
    /// The bytes are no image that decodes.
    Malformed,
    /// The image is not the size asked for.
    Size,
    /// All white: the position is outside the service's extent.
    Blank,
    /// The image could not be written.
    Storage,
}

impl From<sunreye_site::AerialError> for Reason {
    fn from(error: sunreye_site::AerialError) -> Self {
        match error {
            sunreye_site::AerialError::Service => Self::Service,
            sunreye_site::AerialError::Malformed => Self::Malformed,
            sunreye_site::AerialError::Size => Self::Size,
            sunreye_site::AerialError::Blank => Self::Blank,
        }
    }
}

/// Where the load stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Progress {
    Idle,
    /// Fetching the aerial image.
    Running,
    /// The last load failed, and changed nothing.
    Failed(Reason),
}

/// The site context; clones share one opt-in, one load slot and one folder.
#[derive(Debug, Clone)]
pub struct SiteContext {
    location: PlantLocation,
    load: Slot,
    files: Files,
    fetch: Arc<dyn Fetch>,
    progress: Arc<watch::Sender<Progress>>,
    /// How many load jobs have not ended, an opted-out one winding down included.
    jobs: Arc<watch::Sender<usize>>,
    /// The side of the square asked for, in metres.
    square: f64,
}

/// The one running load: it frees the load slot when dropped, and learns when the admin opts out.
#[derive(Debug)]
pub struct Load {
    slot: Slot,
    cancel: watch::Receiver<bool>,
}

impl Load {
    /// The admin opted out since the load began: it makes no further request and writes nothing.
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
    /// A site context over `location`, fetching through `fetch` into `dir`.
    #[must_use]
    pub fn new(location: PlantLocation, fetch: Arc<dyn Fetch>, dir: std::path::PathBuf) -> Self {
        Self {
            location,
            load: Slot::default(),
            files: Files::new(dir),
            fetch,
            progress: Arc::new(watch::channel(Progress::Idle).0),
            jobs: Arc::new(watch::channel(0).0),
            square: SQUARE,
        }
    }

    /// Asks for a square of `metres` instead of the site square: a test's sample is smaller.
    #[cfg(test)]
    #[must_use]
    pub const fn square(mut self, metres: f64) -> Self {
        self.square = metres;
        self
    }

    /// The position a request to a site service may carry: the exact one, and only while the
    /// admin is opted in. Every such request asks here first.
    #[must_use]
    pub fn request_position(&self) -> Option<Location> {
        self.location.exact()
    }

    /// Where the load stands, now and after each change.
    #[must_use]
    pub fn progress(&self) -> watch::Receiver<Progress> {
        self.progress.subscribe()
    }

    /// Waits until every load job has ended, a cancelled one too.
    #[cfg(test)]
    pub async fn finished(&self) {
        self.jobs.subscribe().wait_for(|jobs| *jobs == 0).await.ok();
    }

    /// Takes the load slot.
    fn claim(&self) -> Result<Load, Problem> {
        let (cancel, cancelled) = watch::channel(false);
        {
            let mut slot = locked(&self.load);
            if slot.is_some() {
                return Err(BUSY);
            }
            *slot = Some(cancel);
        }
        Ok(Load {
            slot: Arc::clone(&self.load),
            cancel: cancelled,
        })
    }

    /// Opts in with the exact `position` at `changed`, or moves the site to it, and loads the
    /// aerial image as a background job that outlives the request.
    ///
    /// # Errors
    /// A load runs, the position is off the globe or in no region, or the file cannot be written.
    pub async fn opt_in(&self, position: Location, changed: SystemTime) -> Result<(), Refused> {
        let load = self.claim()?;
        let before = self.location.saved();
        self.location.opt_in(position, changed).await?;
        self.start(load, position, Some(before), changed);
        Ok(())
    }

    /// Fetches the image again for the position held, at `changed`: the same job, and the stored
    /// image is replaced only if it succeeds. The position is not written again.
    ///
    /// # Errors
    /// The admin has not opted in, or a load runs.
    pub fn reload(&self, changed: SystemTime) -> Result<(), Refused> {
        let here = self.request_position().ok_or(NOT_OPTED_IN)?;
        let load = self.claim()?;
        self.start(load, here, None, changed);
        Ok(())
    }

    /// Runs `load` for `position` as a background job that outlives the request.
    fn start(&self, load: Load, position: Location, undo: Option<Saved>, at: SystemTime) {
        self.progress.send_replace(Progress::Running);
        self.jobs.send_modify(|jobs| *jobs += 1);
        let site = self.clone();
        tokio::spawn(async move {
            site.run(load, position, undo, at).await;
            site.jobs.send_modify(|jobs| *jobs -= 1);
        });
    }

    /// Moves the site to the place `east` and `south` metres from where it is centred, in scene
    /// metres, and loads it again.
    ///
    /// # Errors
    /// The admin has not opted in, a load runs, or the place is in no region.
    pub async fn recentre(
        &self,
        east: f64,
        south: f64,
        changed: SystemTime,
    ) -> Result<(), Refused> {
        let here = self.request_position().ok_or(NOT_OPTED_IN)?;
        let (latitude, longitude) =
            sunreye_site::displaced((here.latitude, here.longitude), east, -south);
        self.opt_in(
            Location {
                latitude,
                longitude,
            },
            changed,
        )
        .await
    }

    /// Opts out at `changed`: cancels a running load, deletes what was fetched, then rounds the
    /// location again.
    ///
    /// # Errors
    /// The file cannot be written.
    pub async fn opt_out(&self, changed: SystemTime) -> Result<(), Problem> {
        let running = locked(&self.load).take();
        if let Some(cancel) = running {
            cancel.send_replace(true);
        }
        let files = self.files.clone();
        tokio::task::spawn_blocking(move || files.clear())
            .await
            .map_err(internal)?
            .map_err(internal)?;
        self.progress.send_replace(Progress::Idle);
        self.location.opt_out(changed).await
    }

    /// The load job: fetches, reads and stores the image. A load that fails, and was not cancelled,
    /// puts the site back as it was.
    async fn run(&self, load: Load, position: Location, undo: Option<Saved>, at: SystemTime) {
        let outcome = self.aerial(&load, position, at).await;
        if load.cancelled() {
            return;
        }
        match outcome {
            Ok(()) => {
                self.location.announce();
                self.progress.send_replace(Progress::Idle);
            }
            Err(reason) => {
                tracing::warn!(?reason, "the site did not load");
                // A reload moved nothing: there is nothing to put back.
                let restored = match undo {
                    Some(saved) => self.location.restore(saved, at).await.map_err(|_| ()),
                    None => Ok(()),
                };
                if restored.is_err() {
                    tracing::error!("the site's previous position could not be restored");
                }
                self.progress.send_replace(Progress::Failed(reason));
            }
        }
    }

    /// The aerial image of the square round `position`, stored; or the reason it was not.
    async fn aerial(&self, load: &Load, position: Location, at: SystemTime) -> Result<(), Reason> {
        let region = sunreye_site::region_at(position.latitude, position.longitude)
            .ok_or(Reason::NoRegion)?;
        let request = region.aerial_request(position.latitude, position.longitude, self.square);
        let fetch = Arc::clone(&self.fetch);
        let url = request.url.clone();
        let body = tokio::task::spawn_blocking(move || fetch.get(&url))
            .await
            .map_err(|_| Reason::Network)?
            .map_err(|_| Reason::Network)?;
        if load.cancelled() {
            return Ok(());
        }
        let files = self.files.clone();
        let cancel = load.cancel.clone();
        let source = region.aerial;
        tokio::task::spawn_blocking(move || {
            let image = request.read(&body).map_err(Reason::from)?;
            files
                .store(&image, &source, at, || *cancel.borrow())
                .map(drop)
                .map_err(|_| Reason::Storage)
        })
        .await
        .map_err(|_| Reason::Storage)?
    }

    /// The site routes: the admin's opt-in, and the image every role sees.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new()
            .routes(routes!(site, opt_in_route, opt_out_route))
            .routes(routes!(recentre_route))
            .routes(routes!(reload_route))
            .routes(routes!(aerial_image))
            .routes(routes!(aerial_frame))
            .routes(routes!(outlines))
    }
}

/// How a load stands, as the API says it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
pub struct LoadState {
    /// `idle`, `running` or `failed`.
    pub state: &'static str,
    /// What a running load is on: `aerial`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stage: Option<&'static str>,
    /// Why the last load failed; it changed nothing.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<Reason>,
}

/// Where the site context stands.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Site {
    /// The admin opted in to "Load site from public data"; the exact position is stored.
    pub opted_in: bool,
    /// The regions Home has public site services for.
    pub regions: Vec<String>,
    pub load: LoadState,
    /// When the stored image was fetched, where there is one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub loaded_at: Option<String>,
}

impl SiteContext {
    async fn status(&self) -> Result<Site, Problem> {
        let files = self.files.clone();
        let meta = tokio::task::spawn_blocking(move || files.meta())
            .await
            .map_err(internal)?;
        let progress = *self.progress.borrow();
        let load = match progress {
            Progress::Idle => LoadState {
                state: "idle",
                stage: None,
                reason: None,
            },
            Progress::Running => LoadState {
                state: "running",
                stage: Some("aerial"),
                reason: None,
            },
            Progress::Failed(reason) => LoadState {
                state: "failed",
                stage: None,
                reason: Some(reason),
            },
        };
        Ok(Site {
            opted_in: self.request_position().is_some(),
            regions: sunreye_site::region_names(),
            load,
            loaded_at: meta.map(|meta| {
                crate::api::rfc3339(
                    std::time::UNIX_EPOCH + std::time::Duration::from_secs(meta.loaded),
                )
            }),
        })
    }
}

type Routed = State<(SiteContext, Clock)>;

/// Whether the admin opted in to the site context, how the load stands, and the regions there
/// are.
#[utoipa::path(get, path = "/api/v1/site", responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn site(State((site, _)): Routed) -> Result<Json<Site>, Problem> {
    Ok(Json(site.status().await?))
}

/// Opts in to loading the site from public data with the exact position, which is stored as
/// typed, and starts the load: a background job that outlives this request. A position no region
/// covers is refused; a load that fails does not take the opt-in. Asked again, it moves the site.
#[utoipa::path(put, path = "/api/v1/site", request_body = Location, responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn opt_in_route(
    State((site, clock)): Routed,
    body: Result<Json<Location>, JsonRejection>,
) -> Result<Json<Site>, Refused> {
    let Json(position) = body.map_err(|_| BODY)?;
    site.opt_in(position, clock()).await?;
    Ok(Json(site.status().await?))
}

/// Opts out: the stored location is rounded to 0.01° again, a running load is cancelled and what
/// was fetched is deleted.
#[utoipa::path(delete, path = "/api/v1/site", responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn opt_out_route(State((site, clock)): Routed) -> Result<Json<Site>, Problem> {
    site.opt_out(clock()).await?;
    Ok(Json(site.status().await?))
}

/// A place in the scene.
#[derive(Debug, Clone, Copy, Deserialize, ToSchema)]
pub struct Place {
    /// Metres east of the plant's location.
    pub x: f64,
    /// Metres south of the plant's location: −z is north.
    pub z: f64,
}

/// "My house is here": makes the place the plant's exact location and loads the site again. The
/// scene is not translated, so the place becomes the origin.
#[utoipa::path(post, path = "/api/v1/site/recentre", request_body = Place, responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn recentre_route(
    State((site, clock)): Routed,
    body: Result<Json<Place>, JsonRejection>,
) -> Result<Json<Site>, Refused> {
    let Json(place) = body.map_err(|_| BODY)?;
    site.recentre(place.x, place.z, clock()).await?;
    Ok(Json(site.status().await?))
}

/// Fetches the aerial image again, for the position held: a background job as the first load is,
/// and the stored image is replaced only if it succeeds.
#[utoipa::path(post, path = "/api/v1/site/reload", responses(
    (status = 200, body = Site),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn reload_route(State((site, clock)): Routed) -> Result<Json<Site>, Refused> {
    site.reload(clock())?;
    Ok(Json(site.status().await?))
}

/// The stored aerial image, a JPEG as the state's service made it; every role reads it.
#[utoipa::path(get, path = "/api/v1/site/aerial", responses(
    (status = 200, body = Vec<u8>, content_type = "image/jpeg"),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn aerial_image(State((site, _)): Routed) -> Response {
    let files = site.files.clone();
    match tokio::task::spawn_blocking(move || files.image()).await {
        Ok(Some((_, bytes))) => {
            ([(header::CONTENT_TYPE, "image/jpeg")], Body::from(bytes)).into_response()
        }
        Ok(None) => NONE.into_response(),
        Err(_) => crate::api::INTERNAL.into_response(),
    }
}

/// Where the stored aerial image lies in the scene, and its credit line; every role reads it.
#[utoipa::path(get, path = "/api/v1/site/aerial/frame", responses(
    (status = 200, body = AerialFrame),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn aerial_frame(State((site, _)): Routed) -> Result<Json<AerialFrame>, Problem> {
    let files = site.files.clone();
    let meta = tokio::task::spawn_blocking(move || files.meta())
        .await
        .map_err(internal)?;
    meta.map(AerialFrame::from).map(Json).ok_or(NONE)
}

/// Whose data each region's outline is, which Home ships: credited whether a site is loaded or
/// not.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct OutlineCredit {
    pub region: String,
    pub credit: String,
    pub licence: String,
    pub licence_url: String,
}

/// Whose data the region outlines are; every role reads it.
#[utoipa::path(get, path = "/api/v1/site/outlines", responses(
    (status = 200, body = Vec<OutlineCredit>),
))]
async fn outlines() -> Json<Vec<OutlineCredit>> {
    Json(
        sunreye_site::REGIONS
            .iter()
            .map(|region| OutlineCredit {
                region: region.name.to_owned(),
                credit: region.outline_source.credit.to_owned(),
                licence: region.outline_source.licence.to_owned(),
                licence_url: region.outline_source.licence_url.to_owned(),
            })
            .collect(),
    )
}

#[cfg(test)]
mod tests {
    use super::Reason;

    #[test]
    fn each_reason_goes_to_the_wire_as_its_kebab_case_name() {
        let wire = [
            Reason::NoRegion,
            Reason::Network,
            Reason::Service,
            Reason::Malformed,
            Reason::Size,
            Reason::Blank,
            Reason::Storage,
        ]
        .map(|reason| serde_json::to_value(reason).unwrap());

        assert_eq!(
            wire,
            [
                "no-region",
                "network",
                "service",
                "malformed",
                "size",
                "blank",
                "storage"
            ]
        );
    }
}
