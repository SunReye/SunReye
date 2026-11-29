//! What stands on the ground beside the buildings (ADR 35): obstacles, ground surfaces, fences
//! and car places. Each names no building: it has a place of its own on
//! the ground, kept in the scene's `ground` list.
//!
//! A new kind is a variant of [`OnGround`], a module here, and an arm in each function below:
//! the matches are exhaustive, so the compiler names every one.

mod lot;
mod obstacle;
mod surface;

pub use obstacle::{Crown, Obstacle, ObstacleKind, Size, Sized};
pub use surface::{Sized as SurfaceSized, Surface, SurfaceFinish};

use serde::{Deserialize, Serialize};

use crate::elements::Kind;
use crate::flat::Flat;
use crate::pick::Struck;
use crate::scene::Scene;
use crate::{Code, Derived, Id, Mesh, Refusal};

/// One thing on the ground, by kind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum OnGround {
    Obstacle { id: Id, obstacle: Obstacle },
    GroundSurface { id: Id, surface: Surface },
}

impl OnGround {
    pub const fn id(&self) -> Id {
        match *self {
            Self::Obstacle { id, .. } | Self::GroundSurface { id, .. } => id,
        }
    }

    /// Gives it the id `to`: a copy's.
    pub const fn rename(&mut self, to: Id) {
        match self {
            Self::Obstacle { id, .. } | Self::GroundSurface { id, .. } => *id = to,
        }
    }

    /// Why it could not stand where it is, by its kind's rule.
    pub fn broken(&self) -> Option<Code> {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.broken(),
            Self::GroundSurface { surface, .. } => surface.broken(),
        }
    }

    /// Carried `by` metres along x and z.
    pub fn moved(&mut self, by: Flat) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.moved(by),
            Self::GroundSurface { surface, .. } => {
                surface.corner = [surface.corner[0] + by[0], surface.corner[1] + by[1]];
            }
        }
    }

    /// Turned `angle` degrees clockwise seen from above, its place landing where `turned` says.
    pub fn turned(&mut self, turned: impl Fn(Flat) -> Flat, angle: f64) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.turned(turned, angle),
            Self::GroundSurface { surface, .. } => {
                surface.corner = turned(surface.corner);
                surface.rotation = lot::turned(surface.rotation, angle);
            }
        }
    }

    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.reach(),
            Self::GroundSurface { surface, .. } => lot::reach(&surface.corners()),
        }
    }

    /// What the engine reads of it.
    pub fn derived(&self) -> Derived {
        match *self {
            Self::Obstacle { obstacle, .. } => Derived::Obstacle {
                obstacle,
                along: obstacle.along(),
            },
            Self::GroundSurface { surface, .. } => Derived::GroundSurface {
                surface,
                along: lot::along(surface.rotation),
            },
        }
    }

    pub fn drawn(&self) -> Mesh {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.drawn(),
            Self::GroundSurface { surface, .. } => surface.drawn(),
        }
    }

    /// What kind it is, as the elements list it and a ray strikes it, and which obstacle.
    pub const fn listed(&self) -> (Kind, Struck, Option<ObstacleKind>) {
        match self {
            Self::Obstacle { obstacle, .. } => {
                (Kind::Obstacle, Struck::Obstacle, Some(obstacle.kind()))
            }
            Self::GroundSurface { .. } => (Kind::GroundSurface, Struck::GroundSurface, None),
        }
    }
}

/// Whether `id` is on the ground in `scene`.
pub fn holds(scene: &Scene, id: Id) -> bool {
    scene.ground.iter().any(|on| on.id() == id)
}

/// Resizes `id` on the ground to `size`.
///
/// # Errors
/// Where it has no such size (`wrong_kind`), or the size breaks its rule: naming it.
pub fn sized(scene: &mut Scene, id: Id, size: Size) -> Result<(), Refusal> {
    let refused = |code| Refusal {
        code,
        ids: vec![id],
    };
    let on = scene.ground.iter_mut().find(|on| on.id() == id);
    let on = on.ok_or_else(|| refused(Code::UnknownId))?;

    match on {
        OnGround::Obstacle { obstacle, .. } => {
            *obstacle = obstacle
                .sized(size)
                .ok_or_else(|| refused(Code::WrongKind))?;
        }
        OnGround::GroundSurface { surface, .. } => match size {
            Size::Width(width) => surface.width = width,
            Size::Depth(depth) => surface.depth = depth,
            Size::Height(_) | Size::Radius(_) | Size::Length(_) => {
                return Err(refused(Code::WrongKind));
            }
        },
    }

    on.broken().map_or(Ok(()), |code| Err(refused(code)))
}
