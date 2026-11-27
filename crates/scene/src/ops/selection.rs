//! What Move and Rotate act on: a group of buildings, parts and points as its points.

use std::collections::BTreeSet;

use crate::scene::{Building, Point, Scene};
use crate::{Code, Id, Refusal};

/// The points of the buildings, parts and points `ids` name, each once.
pub fn points<'scene>(
    scene: &'scene mut Scene,
    ids: &[Id],
) -> Result<Vec<&'scene mut Point>, Refusal> {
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

/// The ids of `building` a group may name: its own, its parts' and its points'.
fn groupable(building: &Building) -> impl Iterator<Item = Id> {
    std::iter::once(building.id)
        .chain(building.parts.iter().map(|part| part.id))
        .chain(building.points.iter().map(|point| point.id))
}

/// The ids of `building`'s points that `ids` select.
fn chosen(building: &Building, ids: &[Id]) -> BTreeSet<Id> {
    let whole = ids.contains(&building.id);
    let parts = building
        .parts
        .iter()
        .filter(|part| ids.contains(&part.id))
        .flat_map(|part| &part.wall_line)
        .filter_map(|&id| building.edge(id))
        .flat_map(|edge| [edge.from, edge.to]);
    let points = building
        .points
        .iter()
        .map(|point| point.id)
        .filter(|id| whole || ids.contains(id));

    parts.chain(points).collect()
}
