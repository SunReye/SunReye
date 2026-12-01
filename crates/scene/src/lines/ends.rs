//! Where a flow line leaves an object (#984): an equipment object's underside, on a wall or on
//! the ground, or a string's first module, down its roof face to the eave. One on a dormer's wall
//! comes down to the roof the dormer stands on and runs down it as a module's line does.

use std::collections::BTreeMap;

use super::route;
use crate::Id;
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::pane::FIELD;
use crate::items::{EquipmentKind, Stood, Wall};
use crate::modules::{self, sheet::Sheet};
use crate::roof::{self, Frame, Roof};
use crate::scene::{Building, Item, Part, Scene, Standing, WallKind};

/// Metres a line from a module runs on past its roof face's edge before it drops: off the eave.
const PAST: f64 = 0.1;

/// How a line leaves its object: the points down to the ground, from the object, and where on
/// the ground it then runs from.
pub struct End {
    pub drop: Vec<[f64; 3]>,
    pub ground: Flat,
}

/// An equipment object that stands: what it is, and where its lines leave it.
pub struct Object {
    pub id: Id,
    pub kind: EquipmentKind,
    pub device: Option<u32>,
    pub end: End,
}

/// The roofs of the parts a derive looks at, each worked out once.
#[derive(Default)]
pub struct Roofs(BTreeMap<Id, Roof>);

impl Roofs {
    fn of(&mut self, building: &Building, part: &Part) -> &Roof {
        self.0
            .entry(part.id)
            .or_insert_with(|| roof::of(building, part))
    }
}

/// The equipment objects of `scene` that stand, by id: none whose wall is gone.
pub fn objects(scene: &Scene, roofs: &mut Roofs) -> Vec<Object> {
    let mut objects = Vec::new();

    for building in &scene.buildings {
        for item in &building.items {
            if let Some(object) = hung(building, item, roofs) {
                objects.push(object);
            }
        }
    }

    objects.extend(scene.ground.iter().filter_map(|on| match on {
        OnGround::Equipment(standing) => Some(Object {
            id: standing.id,
            kind: standing.kind,
            device: standing.device,
            end: End {
                drop: Vec::new(),
                ground: standing.middle,
            },
        }),
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. } => None,
    }));
    objects.sort_by_key(|object| object.id);

    objects
}

/// `item` of `building` where it is an equipment object on a wall that stands.
fn hung(building: &Building, item: &Item, roofs: &mut Roofs) -> Option<Object> {
    let stood = Stood::of(item)?;
    let WallKind::Equipment(equipment) = stood.object else {
        return None;
    };
    let part = building.parts.iter().find(|own| own.id == stood.part)?;
    let wall = Wall::of(building, part, roofs.of(building, part), stood.edge)?;
    let bottom = equipment.bottom(&wall, stood.span());
    let end = match part.standing {
        Standing::Face(face) => roofed(building, face, bottom, roofs),
        Standing::Ground | Standing::Height(_) => None,
    };

    Some(Object {
        id: stood.id,
        kind: equipment.kind,
        device: Some(equipment.device),
        end: end.unwrap_or_else(|| End {
            drop: vec![bottom, [bottom[0], route::LIFT, bottom[2]]],
            ground: [bottom[0], bottom[2]],
        }),
    })
}

/// The end from `bottom` of an object on a wall that stands on roof face `face` of another part,
/// as a dormer's: down to that face, down its fall line past its edge, then down to the ground,
/// as a cable runs. None where no part of `building` has the face.
fn roofed(building: &Building, face: Id, bottom: [f64; 3], roofs: &mut Roofs) -> Option<End> {
    let frame = building
        .parts
        .iter()
        .find_map(|below| Frame::on(below, roofs.of(building, below), face))?;
    let on = [bottom[0], frame.height([bottom[0], bottom[2]]), bottom[2]];
    let mut end = fallen(&frame, on);

    end.drop.insert(0, bottom);

    Some(end)
}

/// Where a string's line leaves the first of `modules` that has a place: its middle, then down
/// its roof face's fall line to the face's edge and on past it, then down to the ground.
pub fn module(scene: &Scene, modules: &[Id], roofs: &mut Roofs) -> Option<End> {
    modules.iter().find_map(|&id| {
        scene.buildings.iter().find_map(|building| {
            let field = building
                .fields
                .iter()
                .find(|field| field.modules.iter().any(|module| module.id == id))?;
            let module = field.modules.iter().find(|module| module.id == id)?;
            let (part, face) = field.face();
            let part = building.parts.iter().find(|own| own.id == part)?;
            let sheet = Sheet::on(part, roofs.of(building, part), face)?;
            let datasheet = modules::datasheet(&scene.module_types, field.module_type)?;
            let [across, up] = modules::laid(datasheet, module.orientation);
            let middle = sheet.point(
                [module.at[0] + across / 2.0, module.at[1] + up / 2.0],
                FIELD,
            );

            Some(fallen(&sheet.frame, middle))
        })
    })
}

/// The end from `middle` on `frame`'s face: down its fall line to the face's edge, `PAST` on,
/// and down to the ground.
fn fallen(frame: &Frame, middle: [f64; 3]) -> End {
    let down = [-frame.up[0], -frame.up[1]];
    let edge = route::exit(frame.pieces(), [middle[0], middle[2]], down);
    let height = frame.height(edge);
    let past = [edge[0] + down[0] * PAST, edge[1] + down[1] * PAST];

    End {
        drop: vec![
            middle,
            [edge[0], height, edge[1]],
            [past[0], height, past[1]],
            [past[0], route::LIFT, past[1]],
        ],
        ground: past,
    }
}
