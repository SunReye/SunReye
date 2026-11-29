//! What Move and Rotate act on: a group of buildings, parts and points as its points.

use std::collections::BTreeSet;

use super::shape;
use crate::flat::Flat;
use crate::scene::{Building, Item, Part, Point, Recipe, Scene, Standing};
use crate::{Code, Id, Refusal};

/// The points of the buildings, parts and points `ids` name, each once.
pub fn points<'scene>(
    scene: &'scene mut Scene,
    ids: &[Id],
) -> Result<Vec<&'scene mut Point>, Refusal> {
    kinds(scene, ids)?;

    Ok(scene
        .buildings
        .iter_mut()
        .flat_map(|building| {
            let chosen = chosen(building, ids);

            building
                .points
                .iter_mut()
                .filter(move |point| chosen.contains(&point.id))
        })
        .collect())
}

/// The centres of the roof items that go with the group `ids`: those of each part whose whole
/// wall line goes, and those without a part where their whole building does.
pub fn centres<'scene>(scene: &'scene mut Scene, ids: &[Id]) -> Vec<&'scene mut Flat> {
    let mut centres = Vec::new();

    for building in &mut scene.buildings {
        let chosen = chosen(building, ids);
        // A building of only items has no point to choose: it goes by its id alone.
        let whole = ids.contains(&building.id)
            || (!chosen.is_empty() && chosen.len() == building.points.len());
        let gone: Vec<Id> = building
            .parts
            .iter()
            .filter(|part| {
                let mut sides = part.wall_line.iter();

                sides.all(|side| {
                    let edge = building.edges.iter().find(|edge| edge.id == side.edge);

                    edge.is_some_and(|edge| chosen.contains(&edge.from))
                })
            })
            .map(|part| part.id)
            .collect();

        for item in &mut building.items {
            if let Item::Roof { part, centre, .. } = item
                && (whole || gone.contains(part))
            {
                centres.push(centre);
            }
        }
    }

    centres
}

/// The corners of the fixed faces that go with the group `ids`: those of each part whose whole
/// wall line goes. Where only some of it does, its fixed faces would stay behind: refused.
pub fn fixed<'scene>(
    scene: &'scene mut Scene,
    ids: &[Id],
) -> Result<Vec<&'scene mut [f64; 3]>, Refusal> {
    let mut corners = Vec::new();
    let mut behind = Vec::new();

    for building in &mut scene.buildings {
        let chosen = chosen(building, ids);
        let edges = &building.edges;

        for part in &mut building.parts {
            let sides = part.wall_line.iter();
            let ends = sides.filter_map(|side| edges.iter().find(|edge| edge.id == side.edge));
            let (gone, all) = ends.fold((0, 0), |(gone, all), edge| {
                (gone + usize::from(chosen.contains(&edge.from)), all + 1)
            });

            if gone == all {
                corners.extend(
                    part.fixed_faces
                        .iter_mut()
                        .flat_map(|face| &mut face.polygon),
                );
            } else if gone > 0 {
                behind.extend(part.fixed_faces.iter().map(|face| face.id));
            }
        }
    }

    if behind.is_empty() {
        Ok(corners)
    } else {
        Err(Refusal {
            code: Code::FixedFace,
            ids: behind,
        })
    }
}

/// Takes each building's recipe along with the group `ids`: `carry` where the whole building
/// goes; where only some of its points do, that edits its shape.
///
/// # Errors
/// A refusal where some points leave a face collapsed or crossing itself.
pub fn recipes(scene: &mut Scene, ids: &[Id], carry: impl Fn(&mut Recipe)) -> Result<(), Refusal> {
    for building in &mut scene.buildings {
        let chosen = chosen(building, ids).len();

        if chosen == building.points.len() {
            building.recipe.iter_mut().for_each(&carry);
        } else if chosen > 0 {
            shape::edited(building)?;
        }
    }

    Ok(())
}

/// The buildings of which some point goes with the group `ids`.
pub fn moved(scene: &Scene, ids: &[Id]) -> Vec<Id> {
    let buildings = scene.buildings.iter();
    let moved = buildings.filter(|building| !chosen(building, ids).is_empty());

    moved.map(|building| building.id).collect()
}

/// Refuses ids that are no building, part or point.
fn kinds(scene: &Scene, ids: &[Id]) -> Result<(), Refusal> {
    let all = scene.ids();
    let grouped: BTreeSet<Id> = scene.buildings.iter().flat_map(groupable).collect();
    let (other, unknown): (Vec<Id>, Vec<Id>) = ids
        .iter()
        .filter(|id| !grouped.contains(id))
        .partition(|id| all.contains(id));

    if !unknown.is_empty() {
        return Err(Refusal {
            code: Code::UnknownId,
            ids: unknown,
        });
    }

    if !other.is_empty() {
        return Err(Refusal {
            code: Code::WrongKind,
            ids: other,
        });
    }

    Ok(())
}

/// Refuses ids the scene does not have.
pub fn known(scene: &Scene, ids: &[Id]) -> Result<(), Refusal> {
    let all = scene.ids();
    let unknown: Vec<Id> = ids.iter().filter(|id| !all.contains(id)).copied().collect();

    if unknown.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::UnknownId,
            ids: unknown,
        })
    }
}

/// The plan positions of the points `ids` name, as [`points`] takes them.
pub fn places(scene: &Scene, ids: &[Id]) -> Result<Vec<Flat>, Refusal> {
    kinds(scene, ids)?;

    let places = scene.buildings.iter().flat_map(|building| {
        let chosen = chosen(building, ids);
        let points = building.points.iter();

        points
            .filter(move |point| chosen.contains(&point.id))
            .map(|point| [point.x, point.z])
    });

    Ok(places.collect())
}

/// The ids of `building` a group may name: its own, its parts' and its points'.
fn groupable(building: &Building) -> impl Iterator<Item = Id> {
    std::iter::once(building.id)
        .chain(building.parts.iter().map(|part| part.id))
        .chain(building.points.iter().map(|point| point.id))
}

/// The parts of `building` that go with the group `ids`: those it names, and each part
/// standing on a face of one that goes.
pub fn parts(building: &Building, ids: &[Id]) -> Vec<Id> {
    let mut named: Vec<Id> = Vec::new();

    for _ in 0..=building.parts.len() {
        let carried = |part: &&Part| match part.standing {
            Standing::Face(face) => building.parts.iter().any(|host| {
                named.contains(&host.id) && host.faces.iter().any(|held| held.id == face)
            }),
            Standing::Ground | Standing::Height(_) => false,
        };
        let more = building
            .parts
            .iter()
            .filter(|part| ids.contains(&part.id) || carried(part));

        named = more.map(|part| part.id).collect();
    }

    named
}

/// The ids of `building`'s points that `ids` select.
fn chosen(building: &Building, ids: &[Id]) -> BTreeSet<Id> {
    let whole = ids.contains(&building.id);
    let named = parts(building, ids);
    let parts = building
        .parts
        .iter()
        .filter(|part| named.contains(&part.id))
        .flat_map(|part| &part.wall_line)
        .filter_map(|side| building.edge(side.edge))
        .flat_map(|edge| [edge.from, edge.to]);
    let points = building
        .points
        .iter()
        .map(|point| point.id)
        .filter(|id| whole || ids.contains(id));

    parts.chain(points).collect()
}
