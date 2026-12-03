//! A ready roof against another building (ADR 30, amended 2026-12-03, #1036): wall on wall, sharing
//! no ground, it asks where it belongs; placed again naming that building it stands as a building
//! of its own or joins it as a part.

use serde::{Deserialize, Serialize};

use super::shape;
use crate::flat::{Flat, along, meet, shared};
use crate::scene::{Building, Scene};
use crate::{Code, Id, Refusal};

/// The building a ready roof stands against, and whether it joins it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Against {
    pub building: Id,
    /// A part of that building, its arguments gone; else a building of its own.
    pub join: bool,
}

/// How a new wall line lies by another building's.
#[derive(PartialEq, Eq)]
enum Lying {
    Clear,
    Against,
    Touching,
}

/// The sides of the outline `corners`, each from a corner to the next.
fn sides(corners: &[Flat]) -> impl Iterator<Item = [Flat; 2]> + '_ {
    corners
        .iter()
        .zip(corners.iter().cycle().skip(1))
        .map(|(&from, &to)| [from, to])
}

/// Whether two outlines lie wall on wall somewhere.
fn alongside(one: &[Flat], other: &[Flat]) -> bool {
    sides(one).any(|side| sides(other).any(|across| along(side, across)))
}

/// How the wall lines `walls` lie by `building`'s: ground shared, a crossing or a corner alone
/// touch it; a wall along one of its walls lies against it.
fn lying(walls: &[Vec<Flat>], building: &Building) -> Lying {
    let lines: Vec<Vec<Flat>> = building
        .parts
        .iter()
        .map(|part| part.corners(building))
        .collect();
    let pairs = || {
        walls
            .iter()
            .flat_map(|wall| lines.iter().map(move |line| (wall, line)))
    };

    if pairs().any(|(wall, line)| shared(wall, line)) {
        Lying::Touching
    } else if pairs().any(|(wall, line)| alongside(wall, line)) {
        Lying::Against
    } else if pairs().any(|(wall, line)| meet(wall, line)) {
        Lying::Touching
    } else {
        Lying::Clear
    }
}

/// Refuses a new building's wall lines `walls` where they touch another building
/// (`touching_building`), or lie against one that `against` does not name (`against_building`),
/// naming the buildings in the way.
pub fn judged(scene: &Scene, walls: &[Vec<Flat>], against: Option<Against>) -> Result<(), Refusal> {
    let lain: Vec<(Id, Lying)> = scene
        .buildings
        .iter()
        .map(|building| (building.id, lying(walls, building)))
        .collect();
    let named = |kind: &Lying| -> Vec<Id> {
        lain.iter()
            .filter(|(_, lain)| lain == kind)
            .map(|&(id, _)| id)
            .collect()
    };
    let touching = named(&Lying::Touching);
    let named_against = against.map(|against| against.building);
    let unasked: Vec<Id> = named(&Lying::Against)
        .into_iter()
        .filter(|&id| Some(id) != named_against)
        .collect();

    if !touching.is_empty() {
        return Err(Refusal {
            code: Code::TouchingBuilding,
            ids: touching,
        });
    }

    if unasked.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::AgainstBuilding,
            ids: unasked,
        })
    }
}

/// `made`'s parts joined to `building`: their sides along its walls steps without an overhang. The
/// building keeps no arguments: a part more is no roof they make.
pub fn joined(mut building: Building, made: Building) -> Building {
    let walls: Vec<Vec<Flat>> = building
        .parts
        .iter()
        .map(|part| part.corners(&building))
        .collect();
    let mut parts = made.parts.clone();

    for part in &mut parts {
        for side in &mut part.wall_line {
            let ends = made.edge(side.edge).and_then(|edge| made.ends(edge));
            let on = ends.is_some_and(|ends| {
                walls
                    .iter()
                    .any(|wall| sides(wall).any(|across| along(ends, across)))
            });

            if on {
                side.overhang = 0.0;
            }
        }
    }

    shape::by_hand(&mut building);
    building.points.extend(made.points);
    building.edges.extend(made.edges);
    building.parts.extend(parts);

    building
}
