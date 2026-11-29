use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::items::{self, Against, Balcony, Opening, OpeningKind, Stood, Wall};
use crate::roof;
use crate::scene::{Building, Scene, WallKind};
use crate::{Code, Id, Refusal, WallSpot};

/// A new object of a kind, at its place (ADR 31): an opening or a balcony on a wall (ADR 35). Its building
/// keeps its recipe.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Add {
    pub object: Object,
    pub place: Place,
}

/// What is added. A size left out is its kind's usual one.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Object {
    Opening {
        opening: OpeningKind,
        width: Option<f64>,
        height: Option<f64>,
        sill: Option<f64>,
    },
    Balcony {
        width: Option<f64>,
        floor: Option<f64>,
        depth: Option<f64>,
        railing: Option<f64>,
    },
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
}

impl Object {
    /// Its width along its wall and what it is, each size its kind's usual one where none is
    /// given.
    fn sized(self) -> (f64, WallKind) {
        match self {
            Self::Opening {
                opening,
                width,
                height,
                sill,
            } => {
                let usual = opening.usual();
                let object = WallKind::Opening(Opening {
                    kind: opening,
                    height: height.unwrap_or(usual.height),
                    sill: sill.unwrap_or(usual.sill),
                });

                (width.unwrap_or(usual.width), object)
            }
            Self::Balcony {
                width,
                floor,
                depth,
                railing,
            } => {
                let (usual_width, usual) = Balcony::USUAL;
                let object = WallKind::Balcony(Balcony {
                    floor: floor.unwrap_or(usual.floor),
                    depth: depth.unwrap_or(usual.depth),
                    railing: railing.unwrap_or(usual.railing),
                });

                (width.unwrap_or(usual_width), object)
            }
        }
    }
}

impl Add {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let id = draft.id();
        let (width, object) = self.object.sized();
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
        }
    }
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
