//! A building made again from its recipe (ADR 30), every element that survives keeping its id.

use std::collections::BTreeMap;

use crate::draft::Draft;
use crate::flat::Flat;
use crate::modules::Carrier;
use crate::scene::{Building, Face, Item, Part, Recipe, Standing};
use crate::{Id, Refusal};

/// How near two plan positions are the same place.
const SAME: f64 = 1e-9;

/// `old` as `recipe` makes it. An element survives where the building made again has one of its
/// kind in its place; one it lacked takes a new id. Overhangs, items and what `set` sets are not a
/// recipe's: each surviving roof-outline edge keeps its own overhang, the building its items and
/// name, a surviving part its colours, open mark and face notes.
pub fn rebuilt(
    old: &Building,
    recipe: &Recipe,
    draft: &mut Draft<'_>,
) -> Result<Building, Refusal> {
    let made = made(recipe)?;
    let kept: BTreeMap<Id, Id> = kinds(&made)
        .into_iter()
        .zip(kinds(old).into_iter().chain(std::iter::repeat(Vec::new())))
        .flat_map(|(made, was)| {
            let mut was = was.into_iter();

            made.into_iter()
                .map(|id| (id, was.next().unwrap_or_else(|| draft.id())))
                .collect::<Vec<_>>()
        })
        .collect();

    Ok(finished(old, made, &kept, &overhangs(old, |_, _| true)))
}

/// `old` as `recipe` makes it, an element kept where the building made again has one standing in
/// the same place: a point where a point stands, an edge between the same ends, a part that
/// shares most of its edges, a face rising from the same edge or level line. The rest take new
/// ids. A module field on a face that is gone goes with its modules, which come back as the
/// second answer.
pub fn reshaped(
    old: &Building,
    recipe: &Recipe,
    mut id: impl FnMut() -> Id,
) -> Result<(Building, Vec<Id>), Refusal> {
    let made = made(recipe)?;
    let mut kept = standing_in_place(old, &made);

    for made_id in kinds(&made).into_iter().flatten() {
        kept.entry(made_id).or_insert_with(&mut id);
    }

    // An overhang left as the old roof gave it follows the new roof's role for the edge.
    let given = given_overhangs(old);
    let changed = |edge: Id, overhang: f64| {
        given
            .get(&edge)
            .is_none_or(|was| (was - overhang).abs() > SAME)
    };
    let mut building = finished(old, made, &kept, &overhangs(old, changed));

    // A part no old one stands for takes the first one's colours.
    let first = old.parts.first();

    for part in &mut building.parts {
        if old.parts.iter().all(|was| was.id != part.id)
            && let Some(first) = first
        {
            part.roof_colour.clone_from(&first.roof_colour);
            part.wall_colour.clone_from(&first.wall_colour);
        }
    }

    repointed(&mut building);

    let faces: Vec<Id> = building
        .parts
        .iter()
        .flat_map(|part| &part.faces)
        .map(|face| face.id)
        .collect();
    let gone = |carrier: &Carrier| matches!(carrier, Carrier::RoofFace { face, .. } if !faces.contains(face));
    let removed: Vec<Id> = building
        .fields
        .iter()
        .filter(|field| gone(&field.carrier))
        .flat_map(|field| field.modules.iter().map(|module| module.id))
        .collect();

    building.fields.retain(|field| !gone(&field.carrier));

    Ok((building, removed))
}

/// Names, for each item and field on a wall or face that survived, the part that holds that wall
/// or face now: a roof that splits a wall's part leaves it in another.
fn repointed(building: &mut Building) {
    let holding_edge = |building: &Building, edge: Id| {
        building
            .parts
            .iter()
            .find(|part| part.wall_line.iter().any(|side| side.edge == edge))
            .map(|part| part.id)
    };
    let held: Vec<Item> = building.items.clone();

    for (nth, item) in held.iter().enumerate() {
        let now = match item {
            Item::Wall { edge, .. } => holding_edge(building, *edge),
            Item::Roof { face, .. } => holding_face_in(&building.parts, *face),
        };

        if let Some(now) = now
            && let Some(Item::Wall { part, .. } | Item::Roof { part, .. }) =
                building.items.get_mut(nth)
        {
            *part = now;
        }
    }

    let items: Vec<(Id, Id)> = building
        .items
        .iter()
        .map(|item| (item.id(), item.part()))
        .collect();
    let fields: Vec<Carrier> = building.fields.iter().map(|field| field.carrier).collect();

    for (field, carrier) in building.fields.iter_mut().zip(fields) {
        field.carrier = match carrier {
            Carrier::RoofFace { part, face } => Carrier::RoofFace {
                part: holding_face_in(&building.parts, face).unwrap_or(part),
                face,
            },
            Carrier::BalconyRailing {
                part,
                balcony,
                side,
            } => Carrier::BalconyRailing {
                part: items
                    .iter()
                    .find(|(id, _)| *id == balcony)
                    .map_or(part, |(_, part)| *part),
                balcony,
                side,
            },
        };
    }
}

/// The part among `parts` that holds the roof face `face`.
fn holding_face_in(parts: &[Part], face: Id) -> Option<Id> {
    parts
        .iter()
        .find(|part| part.faces.iter().any(|own| own.id == face))
        .map(|part| part.id)
}

/// The building `recipe` makes, under scratch ids that count from 1.
fn made(recipe: &Recipe) -> Result<Building, Refusal> {
    let mut scratch = 0;
    let mut id = || {
        scratch += 1;

        Id(scratch)
    };

    match recipe {
        Recipe::ReadyRoof(roof) => roof.building(&mut id),
        Recipe::LHouse(house) => house.building(&mut id),
    }
}

/// `building` with its ids `kept` says, and what the recipe does not make taken from `old`.
fn finished(
    old: &Building,
    mut building: Building,
    kept: &BTreeMap<Id, Id>,
    overhangs: &BTreeMap<Id, f64>,
) -> Building {
    rename(&mut building, |id| kept.get(&id).copied().unwrap_or(id));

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

    building
}

/// The overhang of each wall-line edge of `old` for which `keep` says so, as the edge's id and
/// overhang.
fn overhangs(old: &Building, keep: impl Fn(Id, f64) -> bool) -> BTreeMap<Id, f64> {
    old.parts
        .iter()
        .flat_map(|part| &part.wall_line)
        .filter(|side| keep(side.edge, side.overhang))
        .map(|side| (side.edge, side.overhang))
        .collect()
}

/// The overhang each wall-line edge of `old` had as its recipe made it, by edge: `old` was made
/// in the order the recipe makes it again.
fn given_overhangs(old: &Building) -> BTreeMap<Id, f64> {
    let Some(again) = old.recipe.as_ref().and_then(|recipe| made(recipe).ok()) else {
        return BTreeMap::new();
    };
    let sides: BTreeMap<Id, f64> = again
        .parts
        .iter()
        .flat_map(|part| &part.wall_line)
        .map(|side| (side.edge, side.overhang))
        .collect();

    old.edges
        .iter()
        .zip(&again.edges)
        .filter_map(|(was, made)| Some((was.id, *sides.get(&made.id)?)))
        .collect()
}

/// The ids of `old` that `made`'s elements stand in the place of, by made id.
fn standing_in_place(old: &Building, made: &Building) -> BTreeMap<Id, Id> {
    let mut kept = BTreeMap::from([(made.id, old.id)]);
    let mut used: Vec<Id> = Vec::new();

    at_places(old, made, &mut kept, &mut used);

    for part in &made.parts {
        let shared = |was: &&Part| {
            part.wall_line
                .iter()
                .filter(|side| {
                    kept.get(&side.edge)
                        .is_some_and(|edge| was.wall_line.iter().any(|own| own.edge == *edge))
                })
                .count()
        };
        let best = old
            .parts
            .iter()
            .filter(|was| !used.contains(&was.id))
            .max_by_key(|was| shared(was))
            .filter(|was| shared(was) > 0);

        if let Some(was) = best {
            used.push(was.id);
            kept.insert(part.id, was.id);
            faces_in_place(part, was, &mut kept, &mut used);
        }
    }

    kept
}

/// Each point of `made` that stands where one of `old` stands, and each edge that runs between
/// the same two places.
fn at_places(old: &Building, made: &Building, kept: &mut BTreeMap<Id, Id>, used: &mut Vec<Id>) {
    let at = |building: &Building, id: Id| {
        building
            .points
            .iter()
            .find(|point| point.id == id)
            .map(|point| [point.x, point.z])
    };
    let near = |a: Option<Flat>, b: Option<Flat>| {
        a.zip(b)
            .is_some_and(|(a, b)| (a[0] - b[0]).abs() <= SAME && (a[1] - b[1]).abs() <= SAME)
    };

    for point in &made.points {
        let spot = Some([point.x, point.z]);
        let same = old
            .points
            .iter()
            .find(|was| !used.contains(&was.id) && near(Some([was.x, was.z]), spot));

        if let Some(was) = same {
            used.push(was.id);
            kept.insert(point.id, was.id);
        }
    }

    for edge in &made.edges {
        let ends = [at(made, edge.from), at(made, edge.to)];
        let same = old.edges.iter().find(|was| {
            !used.contains(&was.id)
                && near(at(old, was.from), ends[0])
                && near(at(old, was.to), ends[1])
        });

        if let Some(was) = same {
            used.push(was.id);
            kept.insert(edge.id, was.id);
        }
    }
}

/// Each face of `part`, made, that stands in the place of a face of `was`: one rising from the
/// same edge, from the same face's level line, or level.
fn faces_in_place(part: &Part, was: &Part, kept: &mut BTreeMap<Id, Id>, used: &mut Vec<Id>) {
    let footprint = part.wall_line.len() == was.wall_line.len()
        && part.wall_line.iter().all(|side| {
            kept.get(&side.edge)
                .is_some_and(|edge| was.wall_line.iter().any(|own| own.edge == *edge))
        });

    for face in &part.faces {
        let rises = |own: &&Face| {
            let from = |id: Option<Id>| id.and_then(|id| kept.get(&id).copied());

            match (face.base_edge, face.level_line) {
                (Some(edge), _) => from(Some(edge)).is_some_and(|edge| own.base_edge == Some(edge)),
                (None, Some(line)) => {
                    own.base_edge.is_none()
                        && own
                            .level_line
                            .is_some_and(|held| Some(held.face) == from(Some(line.face)))
                }
                // A level face is the same face only over the same wall line.
                (None, None) => own.base_edge.is_none() && own.level_line.is_none() && footprint,
            }
        };
        let same = was
            .faces
            .iter()
            .find(|own| !used.contains(&own.id) && rises(own));

        if let Some(own) = same {
            used.push(own.id);
            kept.insert(face.id, own.id);
        }
    }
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
