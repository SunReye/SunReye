use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground::{CarPlaceSized, FenceSized, OnGround, Sized, SurfaceSized};
use crate::items::{self, Against, Opening, OpeningKind, Stood, Wall};
use crate::roof;
use crate::scene::{Building, Scene, WallKind};
use crate::{Code, Id, Refusal, WallSpot};

/// A new object of a kind, at its place (ADR 31): an opening on a wall, an obstacle on the
/// ground (ADR 35). An opening's building keeps its recipe.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Add {
    pub object: Object,
    pub place: Place,
}

/// What is added. A size left out is its kind's usual one.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Object {
    Opening {
        opening: OpeningKind,
        width: Option<f64>,
        height: Option<f64>,
        sill: Option<f64>,
    },
    /// A box, a cylinder, a tree or a hedge.
    Obstacle { obstacle: Sized },
    /// A rectangle on the plot with a finish.
    GroundSurface(SurfaceSized),
    /// A parking footprint with a device, a colour and a body.
    CarPlace(CarPlaceSized),
    /// A line on the ground through points, its points round the place.
    Fence(FenceSized),
}

/// Where it is added.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub enum Place {
    /// The first free place on a wall of a building or a part, its walls taken in their order.
    On { on: Id },
    /// On the wall over `edge` of `part`, its near end `offset` metres from the edge's start.
    Wall { part: Id, edge: Id, offset: f64 },
    /// At a wall spot, as `pick` answers it: its middle there, and never anywhere else.
    Spot { spot: WallSpot },
    /// On the ground, its middle at this plan position: a ground spot, or the ground under the
    /// screen's middle.
    Ground { ground: Flat },
}

impl Object {
    /// Its width along its wall and what it is, each size its kind's usual one where none is
    /// given.
    fn sized(self) -> Option<(f64, WallKind)> {
        let Self::Opening {
            opening,
            width,
            height,
            sill,
        } = self
        else {
            return None;
        };
        let usual = opening.usual();
        let object = WallKind::Opening(Opening {
            kind: opening,
            height: height.unwrap_or(usual.height),
            sill: sill.unwrap_or(usual.sill),
        });

        Some((width.unwrap_or(usual.width), object))
    }
}

impl Add {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let id = draft.id();
        // Only what stands on a wall takes a wall's place, and only an obstacle the ground's.
        let wrong = || Refusal::of(Code::WrongKind);

        if let Place::Ground { ground } = self.place {
            let on = match self.object.clone() {
                Object::Obstacle { obstacle } => OnGround::Obstacle {
                    id,
                    obstacle: obstacle.at(ground),
                },
                Object::GroundSurface(surface) => OnGround::GroundSurface {
                    id,
                    surface: surface.at(ground),
                },
                Object::CarPlace(place) => OnGround::CarPlace {
                    id,
                    place: place.at(ground),
                },
                Object::Fence(fence) => OnGround::Fence {
                    id,
                    fence: fence.at(ground, || draft.id()),
                },
                Object::Opening { .. } => return Err(wrong()),
            };

            return lay(draft, on);
        }

        let (width, object) = self.object.clone().sized().ok_or_else(wrong)?;
        let stood = |part, edge, offset, object| Stood {
            id,
            part,
            edge,
            offset,
            width,
            object,
        };

        match self.place {
            Place::On { on } => free(draft.scene, on, &stood(on, on, 0.0, object)),
            Place::Wall { part, edge, offset } => {
                let (building, wall) = walled(draft.scene, part, edge)?;

                stand(building, &wall, &stood(part, edge, offset, object))
            }
            Place::Spot { spot } => {
                let (building, wall) = walled(draft.scene, spot.part, spot.wall)?;
                let (offset, object) =
                    items::at_spot(&wall, width, object, [spot.along, spot.height]);

                stand(
                    building,
                    &wall,
                    &stood(spot.part, spot.wall, offset, object),
                )
            }
            Place::Ground { .. } => Err(wrong()),
        }
    }
}

/// Lays `on` on the ground; refused where it breaks its kind's rule.
fn lay(draft: &mut Draft<'_>, on: OnGround) -> Result<(), Refusal> {
    if let Some(code) = on.broken() {
        return Err(Refusal::of(code));
    }

    draft.scene.ground.push(on);

    Ok(())
}

/// Refuses `id`: an element of another kind where the scene is `known` to hold it.
fn missing(known: bool, id: Id) -> Refusal {
    Refusal {
        code: if known {
            Code::WrongKind
        } else {
            Code::UnknownId
        },
        ids: vec![id],
    }
}

/// The building of `part` and its wall over `edge`; refused where the scene has no such part
/// with such a wall.
fn walled(scene: &mut Scene, part: Id, edge: Id) -> Result<(&mut Building, Wall), Refusal> {
    let known = scene.ids().contains(&edge);
    let building = shape::owner(scene, part, |building| {
        building.parts.iter().any(|own| own.id == part)
    })?;
    let wall = items::wall_of(building, part, edge).ok_or_else(|| missing(known, edge))?;

    Ok((building, wall))
}

/// Adds `stood` to `building`, on its `wall`; refused where it breaks its kind's rule there.
fn stand(building: &mut Building, wall: &Wall, stood: &Stood) -> Result<(), Refusal> {
    building.items.push(stood.item());

    items::broken(building, wall, stood, Against::Every).map_or(Ok(()), Err)
}

/// Adds `stood` in the first free place on a wall of `on`, a building or a part; refused where
/// `on` is neither, or none of its walls has room.
fn free(scene: &mut Scene, on: Id, stood: &Stood) -> Result<(), Refusal> {
    let known = scene.ids().contains(&on);
    let holds = |building: &&mut Building| {
        building.id == on || building.parts.iter().any(|part| part.id == on)
    };
    let building = scene
        .buildings
        .iter_mut()
        .find(holds)
        .ok_or_else(|| missing(known, on))?;
    let parts = building.parts.iter();
    let found = parts
        .filter(|part| building.id == on || part.id == on)
        .find_map(|part| {
            let roof = roof::of(building, part);

            part.wall_line.iter().find_map(|side| {
                let wall = Wall::of(building, part, &roof, side.edge)?;
                let at = Stood {
                    part: part.id,
                    edge: side.edge,
                    ..*stood
                };
                let offset = items::free(building, &wall, &at)?;

                Some(Stood { offset, ..at })
            })
        });
    let stood = found.ok_or_else(|| Refusal {
        code: Code::NoRoom,
        ids: vec![on],
    })?;

    building.items.push(stood.item());

    Ok(())
}
