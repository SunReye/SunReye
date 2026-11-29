//! What stands on the ground beside the buildings (ADR 35): obstacles, ground surfaces, fences
//! and car places. Each names no building: it has a place of its own on
//! the ground, kept in the scene's `ground` list.
//!
//! A new kind is a variant of [`OnGround`], a module here, and an arm in each function below:
//! the matches are exhaustive, so the compiler names every one.

mod car_place;
mod fence;
mod lot;
mod obstacle;
mod surface;

pub use car_place::{Car, CarPlace, Sized as CarPlaceSized, digest};
pub use fence::{Fence, FenceFinish, Sized as FenceSized};
pub use obstacle::{Crown, Obstacle, ObstacleKind, Size, Sized};
pub use surface::{Sized as SurfaceSized, Surface, SurfaceFinish};

use serde::{Deserialize, Serialize};

use crate::elements::Kind;
use crate::flat::Flat;
use crate::pick::Struck;
use crate::scene::Scene;
use crate::{Code, Derived, Id, Mesh, Refusal, Solid};

/// One thing on the ground, by kind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum OnGround {
    Obstacle { id: Id, obstacle: Obstacle },
    GroundSurface { id: Id, surface: Surface },
    CarPlace { id: Id, place: CarPlace },
    Fence { id: Id, fence: Fence },
}

impl OnGround {
    pub const fn id(&self) -> Id {
        match *self {
            Self::Obstacle { id, .. }
            | Self::GroundSurface { id, .. }
            | Self::CarPlace { id, .. }
            | Self::Fence { id, .. } => id,
        }
    }

    /// Its own id, and a fence's points' and lines'.
    pub fn ids(&self) -> Vec<Id> {
        let mut ids = vec![self.id()];

        if let Self::Fence { fence, .. } = self {
            ids.extend(fence.ids());
        }

        ids
    }

    /// Gives it and what it holds the ids `to` maps theirs to: a copy's.
    pub fn rename(&mut self, to: impl Fn(Id) -> Id) {
        match self {
            Self::Obstacle { id, .. }
            | Self::GroundSurface { id, .. }
            | Self::CarPlace { id, .. } => *id = to(*id),
            Self::Fence { id, fence } => {
                *id = to(*id);

                for point in &mut fence.points {
                    point.id = to(point.id);
                }

                for line in &mut fence.lines {
                    *line = to(*line);
                }
            }
        }
    }

    /// Why it could not stand where it is, by its kind's rule.
    pub fn broken(&self) -> Option<Code> {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.broken(),
            Self::GroundSurface { surface, .. } => surface.broken(),
            Self::CarPlace { place, .. } => place.broken(),
            Self::Fence { fence, .. } => fence.broken(),
        }
    }

    /// Carried `by` metres along x and z.
    pub fn moved(&mut self, by: Flat) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.moved(by),
            Self::GroundSurface {
                surface: Surface { corner, .. },
                ..
            }
            | Self::CarPlace {
                place: CarPlace { corner, .. },
                ..
            } => *corner = [corner[0] + by[0], corner[1] + by[1]],
            Self::Fence { fence, .. } => fence.moved(by, None),
        }
    }

    /// Turned `angle` degrees clockwise seen from above, its place landing where `turned` says.
    pub fn turned(&mut self, turned: impl Fn(Flat) -> Flat, angle: f64) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.turned(turned, angle),
            Self::GroundSurface {
                surface: Surface {
                    corner, rotation, ..
                },
                ..
            }
            | Self::CarPlace {
                place: CarPlace {
                    corner, rotation, ..
                },
                ..
            } => {
                *corner = turned(*corner);
                *rotation = lot::turned(*rotation, angle);
            }
            Self::Fence { fence, .. } => fence.turned(turned),
        }
    }

    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.reach(),
            Self::GroundSurface { surface, .. } => lot::reach(&surface.corners()),
            Self::CarPlace { place, .. } => lot::reach(&place.corners()),
            Self::Fence { fence, .. } => fence.reach(),
        }
    }

    /// What the engine reads of it.
    pub fn derived(&self) -> Derived {
        match self {
            Self::Obstacle { obstacle, .. } => Derived::Obstacle {
                obstacle: *obstacle,
                along: obstacle.along(),
            },
            Self::GroundSurface { surface, .. } => Derived::GroundSurface {
                surface: *surface,
                along: lot::along(surface.rotation),
            },
            Self::CarPlace { place, .. } => Derived::CarPlace {
                place: place.clone(),
                along: lot::along(place.rotation),
                car: place.car(),
            },
            Self::Fence { fence, .. } => Derived::Fence {
                fence: fence.clone(),
            },
        }
    }

    /// What the engine reads of it and of what it holds, each by id.
    pub fn values(&self) -> Vec<(Id, Derived)> {
        let mut values = vec![(self.id(), self.derived())];

        if let Self::Fence { fence, .. } = self {
            values.extend(fence.values());
        }

        values
    }

    pub fn drawn(&self) -> Mesh {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.drawn(),
            Self::GroundSurface { surface, .. } => surface.drawn(),
            Self::CarPlace { place, .. } => place.drawn(),
            Self::Fence { fence, .. } => fence.drawn(),
        }
    }

    /// Its shading faces and solids (ADR 35 *Physics*): an explicit allow-list by kind. A ground
    /// surface, a car place and a fence lie on the ground and shade nothing (#951).
    pub fn shading(&self) -> (Vec<Vec<[f64; 3]>>, Vec<Solid>) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.shading(),
            Self::GroundSurface { .. } | Self::CarPlace { .. } | Self::Fence { .. } => {
                (Vec::new(), Vec::new())
            }
        }
    }

    /// What kind it is, as the elements list it and a ray strikes it, and which obstacle.
    pub const fn listed(&self) -> (Kind, Struck, Option<ObstacleKind>) {
        match self {
            Self::Obstacle { obstacle, .. } => {
                (Kind::Obstacle, Struck::Obstacle, Some(obstacle.kind()))
            }
            Self::GroundSurface { .. } => (Kind::GroundSurface, Struck::GroundSurface, None),
            Self::CarPlace { .. } => (Kind::CarPlace, Struck::CarPlace, None),
            Self::Fence { .. } => (Kind::Fence, Struck::Fence, None),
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
        OnGround::Fence { fence, .. } => match size {
            Size::Height(height) => fence.height = height,
            Size::Width(_) | Size::Radius(_) | Size::Depth(_) | Size::Length(_) => {
                return Err(refused(Code::WrongKind));
            }
        },
        OnGround::CarPlace { place, .. } => match size {
            Size::Width(width) => place.width = width,
            Size::Length(length) => place.length = length,
            Size::Height(_) | Size::Radius(_) | Size::Depth(_) => {
                return Err(refused(Code::WrongKind));
            }
        },
    }

    on.broken().map_or(Ok(()), |code| Err(refused(code)))
}

/// The fence in `scene` that is `id` or holds it as a point or a line, and its own id; none where
/// none does.
pub fn holding(scene: &mut Scene, id: Id) -> Option<(Id, &mut Fence)> {
    scene.ground.iter_mut().find_map(|on| match on {
        OnGround::Fence { id: own, fence } if *own == id || fence.ids().any(|held| held == id) => {
            Some((*own, fence))
        }
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. } => None,
    })
}

/// Edits the fence holding `id` by `edit`, then holds it to its rule; none where no fence holds
/// `id`.
///
/// # Errors
/// What `edit` refuses, or the fence left breaking its rule: naming the fence.
pub fn shaped(
    scene: &mut Scene,
    id: Id,
    edit: impl FnOnce(&mut Fence) -> Result<(), Code>,
) -> Option<Result<(), Refusal>> {
    let (own, fence) = holding(scene, id)?;
    let refused = |code| Refusal {
        code,
        ids: vec![own],
    };

    Some(
        edit(fence)
            .map_err(refused)
            .and_then(|()| fence.broken().map_or(Ok(()), |code| Err(refused(code)))),
    )
}
