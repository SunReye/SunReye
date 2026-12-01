//! The grid object (ADR 34 *The grid object and flow lines*, #983): one in every scene with a
//! building, none without. Until it is moved or turned the engine stands it on the free ground
//! nearest its first building and nothing stores it; after every step it is stood again where
//! what it stands by changed.

use super::equipment::GRID;
use super::{GroundEquipment, OnGround, lot, nearest};
use crate::scene::Scene;
use crate::{Code, Id, Refusal};

/// Whether `on` is the grid object.
pub const fn is_grid(on: &OnGround) -> bool {
    matches!(on, OnGround::Equipment(equipment) if equipment.is_grid())
}

/// Refused where `ids` name the grid object: it goes with the last part, never alone (ADR 34).
pub fn stays(scene: &Scene, ids: &[Id]) -> Result<(), Refusal> {
    let grids = scene.ground.iter().filter(|on| is_grid(on));
    let named: Vec<Id> = grids
        .map(OnGround::id)
        .filter(|id| ids.contains(id))
        .collect();

    if named.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::GridStays,
            ids: named,
        })
    }
}

/// The grid object's id where something else holds it in a stored `scene`: the engine stands the
/// grid object there.
pub fn taken(scene: &Scene) -> Option<Id> {
    let holders = scene.ids().into_iter().filter(|id| *id == GRID).count();
    let grids = scene
        .ground
        .iter()
        .filter(|on| is_grid(on) && on.id() == GRID);

    (holders > grids.count()).then_some(GRID)
}

/// `ids` without those of the equipment objects on the ground, the grid object's too: what a copy
/// of them takes (ADR 34, #981).
pub fn others(scene: &Scene, ids: &[Id]) -> Vec<Id> {
    let equipment: Vec<Id> = scene
        .ground
        .iter()
        .filter(|on| matches!(on, OnGround::Equipment(_)))
        .map(OnGround::id)
        .collect();

    ids.iter()
        .copied()
        .filter(|id| !equipment.contains(id))
        .collect()
}

/// Gives `scene` its one grid object, after a step from `before`, or on load without one: none
/// without a building, the stored one where it was moved, else one the engine stands, stood
/// again only where the buildings or the ground changed.
pub fn settled(before: Option<&Scene>, scene: &mut Scene) {
    // The middle of its first part's box seen from above: a point put on a wall moves it not.
    let first = scene.buildings.iter().find_map(|building| {
        let corners = building.parts.first()?.corners(building);
        let [west, east] = lot::reach(&corners);
        let z = corners.iter().map(|corner| corner[1]);
        let [north, south] = [
            z.clone().fold(f64::MAX, f64::min),
            z.fold(f64::MIN, f64::max),
        ];

        Some([f64::midpoint(west, east), f64::midpoint(north, south)])
    });
    let Some(near) = first else {
        scene.ground.retain(|on| !is_grid(on));

        return;
    };
    let mut grids = scene.ground.iter().filter(|on| is_grid(on));
    let kept = match grids.next() {
        Some(OnGround::Equipment(grid)) if !grid.unmoved => return,
        Some(OnGround::Equipment(grid)) => Some(*grid),
        _ => None,
    };
    let unchanged = before.is_some_and(|before| {
        let others = |scene: &Scene| {
            scene
                .ground
                .iter()
                .filter(|on| !is_grid(on))
                .cloned()
                .collect::<Vec<_>>()
        };

        before.buildings == scene.buildings && others(before) == others(scene)
    });

    if kept.is_some() && unchanged {
        return;
    }

    let at = scene.ground.iter().position(is_grid);

    scene.ground.retain(|on| !is_grid(on));

    let mut grid = OnGround::Equipment(GroundEquipment::grid(near));
    let [x, z] = nearest(scene, &grid, near);

    grid.moved([x - near[0], z - near[1]]);

    if let OnGround::Equipment(placed) = &mut grid {
        placed.unmoved = true;
    }

    scene.ground.insert(at.unwrap_or(scene.ground.len()), grid);
}
