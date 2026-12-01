//! What stands on the ground beside the buildings (ADR 35): obstacles, ground surfaces, fences,
//! car places and equipment objects (ADR 34). Each names no building: it has a place of its own on
//! the ground, kept in the scene's `ground` list.
//!
//! A new kind is a variant of [`OnGround`], a module here, and an arm in each function below:
//! the matches are exhaustive, so the compiler names every one.

mod car_place;
mod equipment;
mod fence;
mod free;
mod grid;
mod lot;
mod obstacle;
mod rack;
mod surface;

pub use car_place::{Car, CarPlace, Sized as CarPlaceSized, digest};
pub use equipment::GroundEquipment;
pub use fence::{Fence, FenceFinish, Sized as FenceSized};
pub use free::nearest;
pub use grid::{others, settled, stays, taken};
pub use obstacle::{Crown, Obstacle, ObstacleKind, Size, Sized};
pub use rack::{needs_new_place as rack_needs_new_place, stood_in as rack_stood_in};
pub use surface::{Sized as SurfaceSized, Surface, SurfaceFinish};

use serde::{Deserialize, Serialize};

use crate::elements::Kind;
use crate::flat::{Flat, shared};
use crate::items::rack::Rack;
use crate::pick::Struck;
use crate::scene::Scene;
use crate::{Code, Derived, Id, Mesh, Refusal, Solid};

/// One thing on the ground, by kind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum OnGround {
    Obstacle {
        id: Id,
        obstacle: Obstacle,
    },
    GroundSurface {
        id: Id,
        surface: Surface,
    },
    CarPlace {
        id: Id,
        place: CarPlace,
    },
    Fence {
        id: Id,
        fence: Fence,
    },
    /// An equipment object (ADR 34): its values beside the tag, as on a wall.
    Equipment(GroundEquipment),
    /// A rack field (ADR 35 *Racks*, #990): its recipe and its modules' ids, its rectangle's
    /// middle beside it.
    RackField {
        id: Id,
        centre: Flat,
        rack: Rack,
    },
}

impl OnGround {
    pub const fn id(&self) -> Id {
        match *self {
            Self::Obstacle { id, .. }
            | Self::GroundSurface { id, .. }
            | Self::CarPlace { id, .. }
            | Self::Fence { id, .. }
            | Self::RackField { id, .. } => id,
            Self::Equipment(equipment) => equipment.id,
        }
    }

    /// Its own id, a fence's points' and lines', and a rack field's modules'.
    pub fn ids(&self) -> Vec<Id> {
        let mut ids = vec![self.id()];

        match self {
            Self::Fence { fence, .. } => ids.extend(fence.ids()),
            Self::RackField { rack, .. } => ids.extend(rack.modules.iter().flatten().flatten()),
            Self::Obstacle { .. }
            | Self::GroundSurface { .. }
            | Self::CarPlace { .. }
            | Self::Equipment(_) => {}
        }

        ids
    }

    /// Gives it and what it holds the ids `to` maps theirs to: a copy's.
    pub fn rename(&mut self, to: impl Fn(Id) -> Id) {
        match self {
            Self::Obstacle { id, .. }
            | Self::GroundSurface { id, .. }
            | Self::CarPlace { id, .. } => *id = to(*id),
            Self::Equipment(equipment) => equipment.id = to(equipment.id),
            Self::RackField { id, rack, .. } => {
                *id = to(*id);

                for module in rack.modules.iter_mut().flatten().flatten() {
                    *module = to(*module);
                }
            }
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

    /// Sized to `size` by its kind, its corner or centre kept; false, unchanged, for a size its
    /// kind has not.
    fn sized(&mut self, size: Size) -> bool {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle
                .sized(size)
                .map(|sized| *obstacle = sized)
                .is_some(),
            Self::GroundSurface { surface, .. } => surface.sized(size),
            Self::CarPlace { place, .. } => place.sized(size),
            Self::Fence { fence, .. } => fence.sized(size),
            Self::RackField { rack, centre, .. } => rack::sized(rack, centre, size),
            // Never resized: its kind's usual size.
            Self::Equipment(_) => false,
        }
    }

    /// Why it could not stand where it is, by its kind's rule.
    pub fn broken(&self) -> Option<Code> {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.broken(),
            Self::GroundSurface { surface, .. } => surface.broken(),
            Self::CarPlace { place, .. } => place.broken(),
            Self::Fence { fence, .. } => fence.broken(),
            Self::Equipment(equipment) => (!equipment.sound()).then_some(Code::InvalidNumber),
            // Its recipe against its module type is the scene's to judge.
            Self::RackField { rack, centre, .. } => (!(rack.sized()
                && centre.iter().all(|at| at.is_finite())))
            .then_some(Code::InvalidNumber),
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
            Self::RackField { centre, .. } => *centre = [centre[0] + by[0], centre[1] + by[1]],
            Self::Equipment(GroundEquipment {
                middle, unmoved, ..
            }) => {
                *middle = [middle[0] + by[0], middle[1] + by[1]];
                // Moved, the grid object is stored from then on.
                *unmoved = false;
            }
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
            Self::RackField { centre, rack, .. } => {
                *centre = turned(*centre);
                rack.turn = lot::turned(rack.turn, angle);
            }
            Self::Equipment(GroundEquipment {
                middle,
                rotation,
                unmoved,
                ..
            }) => {
                *middle = turned(*middle);
                *rotation = lot::turned(*rotation, angle);
                *unmoved = false;
            }
        }
    }

    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.reach(),
            Self::GroundSurface { surface, .. } => lot::reach(&surface.corners()),
            Self::CarPlace { place, .. } => lot::reach(&place.corners()),
            Self::Fence { fence, .. } => fence.reach(),
            Self::Equipment(equipment) => lot::reach(&equipment.corners()),
            Self::RackField { centre, rack, .. } => lot::reach(&rack::footprint(rack, *centre)),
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
            Self::Equipment(equipment) => equipment.derived(),
            Self::RackField { centre, rack, .. } => rack::derived(rack, *centre),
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
            Self::Equipment(equipment) => equipment.drawn(),
            Self::RackField { centre, rack, .. } => rack::drawn(rack, *centre),
        }
    }

    /// Its shading faces and solids (ADR 35 *Physics*): an explicit allow-list by kind. A ground
    /// surface, a car place and a fence lie on the ground and shade nothing (#951); nor does an
    /// equipment object (ADR 34). A rack field's modules shade as roof racks' do, from `held`.
    pub fn shading(&self) -> (Vec<Vec<[f64; 3]>>, Vec<Solid>) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.shading(),
            Self::GroundSurface { .. }
            | Self::CarPlace { .. }
            | Self::Fence { .. }
            | Self::Equipment(_)
            | Self::RackField { .. } => (Vec::new(), Vec::new()),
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
            Self::Equipment(equipment) => (equipment.kind.listed(), equipment.kind.struck(), None),
            Self::RackField { .. } => (Kind::RackField, Struck::GroundRackField, None),
        }
    }
}

/// `value`, of `id` in `scene`, with whether it needs a new place where it is on the ground: an
/// equipment object or a rack field inside a building's outline, as a building moved onto it or
/// a document leaves it (#982, #990). Nothing refuses that, and Save goes on for the equipment.
pub fn placed(scene: &Scene, id: Id, value: &mut Derived) {
    equipment::placed(scene, id, value);

    if let Derived::RackField {
        part: None,
        needs_new_place,
        ..
    } = value
    {
        *needs_new_place = rack::needs_new_place(scene, id);
    }
}

/// Whether `id` is on the ground in `scene`.
pub fn holds(scene: &Scene, id: Id) -> bool {
    scene.ground.iter().any(|on| on.id() == id)
}

/// The buildings of `scene` with a part, an open part's too, whose wall line `corners` share more
/// than a sliver with, so a lot against a wall stands outside (ADR 34, 35).
pub fn stood_in(scene: &Scene, corners: &[Flat; 4]) -> Vec<Id> {
    scene
        .buildings
        .iter()
        .filter(|building| {
            let mut parts = building.parts.iter();

            parts.any(|part| shared(corners, &part.corners(building)))
        })
        .map(|building| building.id)
        .collect()
}

/// Ends a move or a turn of what stands on the ground among `ids`: refused where it left an
/// equipment object or a rack field inside a building's wall line, naming those that are (ADR 34,
/// 35).
pub fn outside(scene: &Scene, ids: &[Id]) -> Result<(), Refusal> {
    let inside: Vec<Id> = scene
        .ground
        .iter()
        .filter_map(|on| match on {
            OnGround::Equipment(equipment)
                if ids.contains(&equipment.id) && !equipment.stood_in(scene).is_empty() =>
            {
                Some(equipment.id)
            }
            OnGround::RackField { id, centre, rack }
                if ids.contains(id) && !rack::stood_in(scene, rack, *centre).is_empty() =>
            {
                Some(*id)
            }
            OnGround::Obstacle { .. }
            | OnGround::GroundSurface { .. }
            | OnGround::CarPlace { .. }
            | OnGround::Fence { .. }
            | OnGround::Equipment(_)
            | OnGround::RackField { .. } => None,
        })
        .collect();

    if inside.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::InsideBuilding,
            ids: inside,
        })
    }
}

/// Whether `id` is on the ground in `scene` and copied by Duplicate: an equipment object is not,
/// as it would name its device twice (ADR 34).
pub fn copied(scene: &Scene, id: Id) -> bool {
    scene
        .ground
        .iter()
        .any(|on| on.id() == id && !matches!(on, OnGround::Equipment(_)))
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

    if !on.sized(size) {
        return Err(refused(Code::WrongKind));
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
        | OnGround::Fence { .. }
        | OnGround::Equipment(_)
        | OnGround::RackField { .. } => None,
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
