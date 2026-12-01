use std::borrow::Cow;

use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground::{
    self, CarPlaceSized, FenceSized, GroundEquipment, OnGround, Sized, SurfaceSized,
};
use crate::items::lying::{self, Lying};
use crate::items::rack::{self, Rack, Stance};
use crate::items::{
    self, Against, Balcony, Equipment, Floor, Light, Opening, OpeningKind, Stood, Wall,
};
use crate::modules::{self, Orientation, racked};
use crate::roof;
use crate::scene::{Building, RoofKind, Scene, WallKind};
use crate::{Code, Id, Refusal, WallSpot};

/// A new object of a kind, at its place (ADR 31).
///
/// An opening or a balcony on a wall, a roof chimney on a roof face, an obstacle, a ground
/// surface, a car place or a fence on the ground (ADR 35). A wall item's building keeps its
/// recipe.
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
    RoofChimney {
        width: Option<f64>,
        depth: Option<f64>,
        height: Option<f64>,
    },
    RoofWindow {
        width: Option<f64>,
        length: Option<f64>,
    },
    /// Modules already on a roof face that stay: the sizes are given.
    ExistingPv { width: f64, length: f64 },
    Balcony {
        width: Option<f64>,
        floor: Option<f64>,
        depth: Option<f64>,
        railing: Option<f64>,
    },
    /// An equipment object for a device (ADR 34): its kind's usual size, never another.
    Equipment(Equipment),
    /// A rack field (ADR 35 *Racks*): its recipe, each value left out its usual one, and its
    /// module type the one laid last, else the document's first.
    RackField(RackSized),
    /// A box, a cylinder, a tree or a hedge.
    Obstacle { obstacle: Sized },
    /// A rectangle on the plot with a finish.
    GroundSurface(SurfaceSized),
    /// A parking footprint with a device, a colour and a body.
    CarPlace(CarPlaceSized),
    /// A line on the ground through points, its points round the place.
    Fence(FenceSized),
}

/// A rack field's recipe as it is added: each value left out its usual one (ADR 35 *Racks*).
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RackSized {
    width: Option<f64>,
    length: Option<f64>,
    tilt: Option<f64>,
    spacing: Option<f64>,
    orientation: Option<Orientation>,
    module_type: Option<Id>,
}

impl RackSized {
    /// Its recipe in `scene` and how its modules stand: of its module type, else the one laid
    /// last, else the document's first.
    fn recipe(self, scene: &Scene) -> Result<(Rack, Stance), Refusal> {
        let module_type = self
            .module_type
            .or_else(|| super::lay_row::laid_last(scene))
            .ok_or(Refusal::of(Code::NoModuleType))?;
        let datasheet = modules::datasheet(&scene.module_types, module_type)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&module_type), module_type))?;
        let orientation = self.orientation.unwrap_or_default();
        let tilt = self.tilt.unwrap_or(rack::TILT);
        let usual = rack::usual(module_type, datasheet, orientation, tilt);
        let rack = Rack {
            width: self.width.unwrap_or(usual.width),
            length: self.length.unwrap_or(usual.length),
            spacing: self.spacing.unwrap_or(usual.spacing),
            ..usual
        };

        Ok((rack, Stance::of(datasheet, orientation, tilt)))
    }
}

/// Where it is added.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(untagged, deny_unknown_fields)]
pub enum Place {
    /// The first free place on a wall of a building or a part, its walls taken in their order;
    /// for a roof item, the free place nearest the middle of the roof face `on`.
    On { on: Id },
    /// On the wall over `edge` of `part`, its near end `offset` metres from the edge's start.
    Wall { part: Id, edge: Id, offset: f64 },
    /// At a wall spot, as `pick` answers it: its middle there, and never anywhere else.
    Spot { spot: WallSpot },
    /// On the roof face `face` of `part`, its centre at the plan position `centre`: exactly, as
    /// at a face spot, and never anywhere else.
    Face { part: Id, face: Id, centre: Flat },
    /// On the ground, its middle at this plan position exactly: a ground spot.
    Ground { ground: Flat },
    /// On the ground, its middle at the free ground nearest this plan position (ADR 35): from a
    /// list, under the screen's middle.
    Near { near: Flat },
}

impl Object {
    /// What it is, each size its kind's usual one where none is given: with its width along its
    /// wall for a wall item. An equipment object stands on the ground where `place` is the
    /// ground's.
    fn made(self, place: Place) -> Made {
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
                    light: Light::Auto,
                });

                Made::Wall(width.unwrap_or(usual.width), object, Floor::Sent)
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

                let had = if floor.is_some() {
                    Floor::Sent
                } else {
                    Floor::Fitted
                };

                Made::Wall(width.unwrap_or(usual_width), object, had)
            }
            Self::Equipment(it) => equipped(it, place),
            Self::RoofChimney {
                width,
                depth,
                height,
            } => Made::Roof(lying::chimney([width, depth, height])),
            Self::RoofWindow { width, length } => Made::Roof(lying::window([width, length])),
            Self::ExistingPv { width, length } => Made::Roof(lying::existing_pv(width, length)),
            // Made with its modules, from the scene's types (`racked`).
            Self::RackField(_) => Made::Rack,
            Self::Obstacle { obstacle } => Made::Ground(Grounded::Obstacle(obstacle)),
            Self::GroundSurface(surface) => Made::Ground(Grounded::Surface(surface)),
            Self::CarPlace(place) => Made::Ground(Grounded::CarPlace(place)),
            Self::Fence(fence) => Made::Ground(Grounded::Fence(fence)),
        }
    }
}

/// An equipment object: on the ground where `place` is the ground's, else on a wall.
const fn equipped(equipment: Equipment, place: Place) -> Made {
    match place {
        Place::Ground { .. } | Place::Near { .. } => Made::Ground(Grounded::Equipment(equipment)),
        Place::On { .. } | Place::Wall { .. } | Place::Spot { .. } | Place::Face { .. } => {
            Made::Wall(
                equipment.width(),
                WallKind::Equipment(equipment),
                Floor::Sent,
            )
        }
    }
}

/// What is added, sized: a wall item's width and kind, a roof item's kind, or what lies on the
/// ground.
enum Made {
    /// Its width along its wall, and whether its floor was sent or is fitted where it stands.
    Wall(f64, WallKind, Floor),
    Roof(RoofKind),
    /// A rack field, made apart.
    Rack,
    Ground(Grounded),
}

/// What is added on the ground, before its place.
enum Grounded {
    Obstacle(Sized),
    Surface(SurfaceSized),
    CarPlace(CarPlaceSized),
    Fence(FenceSized),
    /// An equipment object, standing on the ground (#981).
    Equipment(Equipment),
}

impl Add {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        // The grid object is the engine's: never added (#983).
        if matches!(&self.object, Object::Equipment(equipment) if !equipment.kind.of_device()) {
            return Err(Refusal::of(Code::WrongKind));
        }

        let id = draft.id();
        // Only what stands on a wall takes a wall's place, and only an obstacle the ground's.
        let wrong = || Refusal::of(Code::WrongKind);
        let (width, object, floor) = match self.object.clone().made(self.place) {
            Made::Wall(width, object, floor) => (width, object, floor),
            Made::Roof(object) => return lie(draft.scene, id, object, self.place),
            Made::Rack => return racked(draft, id, &self.object, self.place),
            Made::Ground(grounded) => {
                return match self.place {
                    Place::Ground { ground } => lay(draft, id, grounded, ground, false),
                    Place::Near { near } => lay(draft, id, grounded, near, true),
                    Place::On { .. }
                    | Place::Wall { .. }
                    | Place::Spot { .. }
                    | Place::Face { .. } => Err(wrong()),
                };
            }
        };
        if let WallKind::Equipment(equipment) = object {
            unplaced(draft.scene, equipment, id)?;
        }

        let stood = |part, edge, offset, object| Stood {
            id,
            part,
            edge,
            offset,
            width,
            object,
        };

        match self.place {
            Place::On { on } => free(draft.scene, on, &stood(on, on, 0.0, object), floor),
            Place::Wall { part, edge, offset } => {
                let (building, wall) = walled(draft.scene, part, edge)?;

                stand(building, &wall, &stood(part, edge, offset, object))
            }
            // A face takes no wall item.
            Place::Face { face, .. } => Err(Refusal::missing(true, face)),
            Place::Spot { spot } => {
                let (building, wall) = walled(draft.scene, spot.part, spot.wall)?;
                let (offset, object) =
                    items::at_spot(&wall, width, object, [spot.along, spot.height]);
                let at = stood(spot.part, spot.wall, offset, object);
                let at = items::floored(building, &wall, at, floor);

                stand(building, &wall, &at)
            }
            Place::Ground { .. } | Place::Near { .. } => Err(wrong()),
        }
    }
}

/// Lays `grounded` as `id` on the ground, its middle at `ground`, or, `free`, at the free ground
/// nearest it; refused where it breaks its kind's rule.
fn lay(
    draft: &mut Draft<'_>,
    id: Id,
    grounded: Grounded,
    ground: Flat,
    free: bool,
) -> Result<(), Refusal> {
    let mut on = match grounded {
        Grounded::Obstacle(obstacle) => OnGround::Obstacle {
            id,
            obstacle: obstacle.at(ground),
        },
        Grounded::Surface(surface) => OnGround::GroundSurface {
            id,
            surface: surface.at(ground),
        },
        Grounded::CarPlace(place) => OnGround::CarPlace {
            id,
            place: place.at(ground),
        },
        Grounded::Fence(fence) => OnGround::Fence {
            id,
            fence: fence.at(ground, || draft.id()),
        },
        Grounded::Equipment(equipment) => {
            unplaced(draft.scene, equipment, id)?;

            OnGround::Equipment(GroundEquipment::at(id, equipment, ground))
        }
    };

    if let Some(code) = on.broken() {
        return Err(Refusal::of(code));
    }

    if free {
        let [x, z] = ground::nearest(draft.scene, &on, ground);

        on.moved([x - ground[0], z - ground[1]]);
    } else if let OnGround::Equipment(equipment) = &on
        && equipment.inside(draft.scene)
    {
        return Err(Refusal::of(Code::InsideBuilding));
    }

    draft.scene.ground.push(on);

    Ok(())
}

/// Refused where `equipment`'s device has an object of its kind other than `id`, naming that one
/// (ADR 34).
fn unplaced(scene: &Scene, equipment: Equipment, id: Id) -> Result<(), Refusal> {
    items::equipment::placed(scene, equipment, id).map_or(Ok(()), |standing| {
        Err(Refusal {
            code: Code::DevicePlaced,
            ids: vec![standing],
        })
    })
}

/// The building of `part` and its wall over `edge`; refused where the scene has no such part
/// with such a wall.
fn walled(scene: &mut Scene, part: Id, edge: Id) -> Result<(&mut Building, Wall), Refusal> {
    let known = scene.ids().contains(&edge);
    let building = shape::owner(scene, part, |building| {
        building.parts.iter().any(|own| own.id == part)
    })?;
    let wall = items::wall_of(building, part, edge).ok_or_else(|| Refusal::missing(known, edge))?;

    Ok((building, wall))
}

/// Adds `stood` to `building`, on its `wall`; refused where it breaks its kind's rule there.
fn stand(building: &mut Building, wall: &Wall, stood: &Stood) -> Result<(), Refusal> {
    building.items.push(stood.item());

    items::broken(building, wall, stood, Against::Every).map_or(Ok(()), Err)
}

/// Adds `stood` in the first free place on a wall of `on`, a building or a part, its floor had
/// as `floor` says there; refused where `on` is neither, or none of its walls has room.
fn free(scene: &mut Scene, on: Id, stood: &Stood, floor: Floor) -> Result<(), Refusal> {
    let known = scene.ids().contains(&on);
    let holds = |building: &&mut Building| {
        building.id == on || building.parts.iter().any(|part| part.id == on)
    };
    let building = scene
        .buildings
        .iter_mut()
        .find(holds)
        .ok_or_else(|| Refusal::missing(known, on))?;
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
                items::free(building, &wall, &at, floor)
            })
        });
    let stood = found.ok_or_else(|| Refusal {
        code: Code::NoRoom,
        ids: vec![on],
    })?;

    building.items.push(stood.item());

    Ok(())
}

/// Adds `object` as the roof item `id` at `place`: on a face exactly, or in the free place
/// nearest its middle. Refused where it does not lie there by its kind's rule, or no free place
/// holds it; a wall takes no roof item.
fn lie(scene: &mut Scene, id: Id, object: RoofKind, place: Place) -> Result<(), Refusal> {
    let known = scene.ids();
    let (part, face, centre) = faced(scene, place)?;
    let building = shape::owner(scene, part, |building| {
        building.parts.iter().any(|own| own.id == part)
    })?;
    let frame = lying::frame_of(building, part, face)
        .ok_or_else(|| Refusal::missing(known.contains(&face), face))?;
    if !lying::sound(&object) {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let mut lying = Lying {
        id,
        part,
        face,
        centre: centre.unwrap_or_else(|| frame.middle()),
        object: Cow::Owned(object),
    };

    if centre.is_none() {
        lying.centre =
            lying::free(building, &frame, &lying, frame.middle()).ok_or_else(|| Refusal {
                code: Code::NoRoom,
                ids: vec![face],
            })?;
    }

    if let Some(refusal) = lying.broken(building, &frame) {
        return Err(refusal);
    }

    building.items.push(lying.item());

    Ok(())
}

/// The part, the roof face and the exact centre, if any, that `place` gives a roof item; refused
/// where it names no roof face.
fn faced(scene: &Scene, place: Place) -> Result<(Id, Id, Option<Flat>), Refusal> {
    let known = scene.ids();
    Ok(match place {
        Place::Face { part, face, centre } => (part, face, Some(centre)),
        Place::On { on } => {
            let part = scene.buildings.iter().find_map(|building| {
                let parts = building.parts.iter();

                parts
                    .filter(|part| part.roofed(on))
                    .map(|part| part.id)
                    .next()
            });

            (
                part.ok_or_else(|| Refusal::missing(known.contains(&on), on))?,
                on,
                None,
            )
        }
        Place::Wall { edge, .. } => return Err(Refusal::missing(known.contains(&edge), edge)),
        Place::Spot { spot } => return Err(Refusal::missing(true, spot.wall)),
        Place::Ground { .. } | Place::Near { .. } => return Err(Refusal::of(Code::WrongKind)),
    })
}

/// Adds the rack field `object` as `id` at `place`, a face spot or a place on the ground, its
/// modules made from its recipe and given ids row by row; refused where it does not stand there
/// by its rule.
fn racked(draft: &mut Draft<'_>, id: Id, object: &Object, place: Place) -> Result<(), Refusal> {
    let &Object::RackField(sized) = object else {
        return Err(Refusal::of(Code::WrongKind));
    };

    match place {
        Place::Face { part, face, centre } => roofed(draft, id, sized, (part, face, centre)),
        Place::Ground { ground } => grounded(draft, id, sized, (ground, false)),
        Place::Near { near } => grounded(draft, id, sized, (near, true)),
        Place::On { .. } | Place::Wall { .. } | Place::Spot { .. } => {
            Err(Refusal::of(Code::WrongKind))
        }
    }
}

/// Adds the rack field `sized` as `id` on the ground, its middle at `at`, or where `free` at the
/// free ground nearest it (ADR 35): its rectangle its own outline, with no setback, refused
/// inside a building's wall line.
fn grounded(
    draft: &mut Draft<'_>,
    id: Id,
    sized: RackSized,
    (at, free): (Flat, bool),
) -> Result<(), Refusal> {
    let (mut rack, stance) = sized.recipe(draft.scene)?;

    // Refused before an id is drawn for its places.
    if let Some(code) = rack.broken_on_ground(at, stance) {
        return Err(Refusal {
            code,
            ids: Vec::new(),
        });
    }

    rack.modules = racked::grid(&rack, stance, &[], &mut || draft.id());

    let mut on = OnGround::RackField {
        id,
        centre: at,
        rack,
    };

    if free {
        let [x, z] = ground::nearest(draft.scene, &on, at);

        on.moved([x - at[0], z - at[1]]);
    } else if let OnGround::RackField { rack, centre, .. } = &on
        && ground::rack_inside(draft.scene, rack, *centre)
    {
        return Err(Refusal::of(Code::InsideBuilding));
    }

    draft.scene.ground.push(on);

    Ok(())
}

/// Adds the rack field `sized` as `id` on the roof face `face` of `part`, about `centre`.
fn roofed(
    draft: &mut Draft<'_>,
    id: Id,
    sized: RackSized,
    (part, face, centre): (Id, Id, Flat),
) -> Result<(), Refusal> {
    let (mut rack, stance) = sized.recipe(draft.scene)?;
    let known = draft.scene.ids().contains(&face);
    let building = draft
        .scene
        .buildings
        .iter()
        .find(|building| building.parts.iter().any(|own| own.id == part))
        .ok_or_else(|| Refusal::missing(draft.scene.ids().contains(&part), part))?;
    let frame =
        lying::frame_of(building, part, face).ok_or_else(|| Refusal::missing(known, face))?;

    rack.turn = rack::southward(&frame);

    if rack.crowded(stance) {
        return Err(Refusal {
            code: Code::TooManyModules,
            ids: Vec::new(),
        });
    }

    rack.modules = racked::grid(&rack, stance, &[], &mut || draft.id());

    let lying = Lying {
        id,
        part,
        face,
        centre,
        object: Cow::Owned(RoofKind::Rack(rack)),
    };
    let scene = &*draft.scene;
    let standing = scene
        .buildings
        .iter()
        .find(|building| building.parts.iter().any(|own| own.id == part));

    if let Some(refusal) =
        standing.and_then(|building| racked::judged(building, &scene.module_types, &lying, &frame))
    {
        return Err(refusal);
    }

    let building = shape::owner(draft.scene, part, |building| {
        building.parts.iter().any(|own| own.id == part)
    })?;

    building.items.push(lying.item());

    Ok(())
}
