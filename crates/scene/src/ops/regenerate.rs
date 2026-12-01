//! A building made again from its recipe (ADR 30), every element that survives keeping its id.

use std::collections::BTreeMap;

use crate::draft::Draft;
use crate::scene::{Building, Item, Recipe, Standing};
use crate::{Id, Refusal};

/// `old` as `recipe` makes it. An element survives where the building made again has one of its
/// kind in its place; one it lacked takes a new id. Overhangs, items and what `set` sets are not a
/// recipe's: each surviving roof-outline edge keeps its own overhang, the building its items and
/// name, a surviving part its colours, open mark and face notes.
pub fn rebuilt(
    old: &Building,
    recipe: &Recipe,
    draft: &mut Draft<'_>,
) -> Result<Building, Refusal> {
    let mut scratch = 0;
    let mut id = || {
        scratch += 1;

        Id(scratch)
    };
    let mut building = match recipe {
        Recipe::ReadyRoof(roof) => roof.building(&mut id)?,
        Recipe::LHouse(house) => house.building(&mut id)?,
    };
    let kept: BTreeMap<Id, Id> = kinds(&building)
        .into_iter()
        .zip(kinds(old).into_iter().chain(std::iter::repeat(Vec::new())))
        .flat_map(|(made, was)| {
            let mut was = was.into_iter();

            made.into_iter()
                .map(|id| (id, was.next().unwrap_or_else(|| draft.id())))
                .collect::<Vec<_>>()
        })
        .collect();

    rename(&mut building, |id| kept.get(&id).copied().unwrap_or(id));

    let overhangs: BTreeMap<Id, f64> = old
        .parts
        .iter()
        .flat_map(|part| &part.wall_line)
        .map(|side| (side.edge, side.overhang))
        .collect();

    for side in building
        .parts
        .iter_mut()
        .flat_map(|part| &mut part.wall_line)
    {
        if let Some(&overhang) = overhangs.get(&side.edge) {
            side.overhang = overhang;
        }
    }

    // Items name ids: on a surviving one they stay placed, on one that went they need a new place.
    building.items.clone_from(&old.items);
    // A field lies on its face by place across and up it: on a surviving face it stays.
    building.fields.clone_from(&old.fields);
    carried(old, &mut building);

    Ok(building)
}

/// What `set` set on `old` and on each of its parts, on `building` and its parts of their ids:
/// no recipe makes it.
fn carried(old: &Building, building: &mut Building) {
    building.name.clone_from(&old.name);

    for part in &mut building.parts {
        if let Some(was) = old.parts.iter().find(|was| was.id == part.id) {
            part.roof_colour.clone_from(&was.roof_colour);
            part.wall_colour.clone_from(&was.wall_colour);
            part.open = was.open;
            part.face_notes.clone_from(&was.face_notes);
        }
    }
}

/// A building's ids by kind, each kind in the building's order: itself, its points, its edges,
/// its parts, then each part's faces.
fn kinds(building: &Building) -> Vec<Vec<Id>> {
    let faces = building
        .parts
        .iter()
        .map(|part| part.faces.iter().map(|face| face.id).collect());

    [
        vec![building.id],
        building.points.iter().map(|point| point.id).collect(),
        building.edges.iter().map(|edge| edge.id).collect(),
        building.parts.iter().map(|part| part.id).collect(),
    ]
    .into_iter()
    .chain(faces)
    .collect()
}

/// Gives every id `building` holds or names the one `to` answers.
pub fn rename(building: &mut Building, to: impl Fn(Id) -> Id) {
    building.id = to(building.id);

    for point in &mut building.points {
        point.id = to(point.id);
    }

    for edge in &mut building.edges {
        (edge.id, edge.from, edge.to) = (to(edge.id), to(edge.from), to(edge.to));
    }

    for part in &mut building.parts {
        part.id = to(part.id);

        if let Standing::Face(face) = &mut part.standing {
            *face = to(*face);
        }

        for side in &mut part.wall_line {
            side.edge = to(side.edge);
        }

        for face in &mut part.faces {
            face.id = to(face.id);
            face.base_edge = face.base_edge.map(&to);

            if let Some(line) = &mut face.level_line {
                line.face = to(line.face);
            }
        }

        for face in &mut part.fixed_faces {
            face.id = to(face.id);
        }

        for note in &mut part.face_notes {
            note.face = to(note.face);
        }
    }

    for item in &mut building.items {
        let (id, part, on) = match item {
            Item::Wall { id, part, edge, .. } => (id, part, edge),
            Item::Roof { id, part, face, .. } => (id, part, face),
        };

        (*id, *part, *on) = (to(*id), to(*part), to(*on));

        let racked = item
            .rack_mut()
            .into_iter()
            .flat_map(|rack| &mut rack.modules);

        for module in racked.flatten().flatten() {
            *module = to(*module);
        }
    }

    for field in &mut building.fields {
        field.id = to(field.id);

        field.carrier = field.carrier.renumbered(&to);

        for module in &mut field.modules {
            module.id = to(module.id);
        }
    }
}
