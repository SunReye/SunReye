//! Micro-inverters (ADR 34): a type copied by value into the document, and devices attached to
//! one, two or four modules as it serves, each with its own id. A micro-inverter's modules are in
//! no string; it goes when one of them goes.

use serde::{Deserialize, Serialize};
use sunreye_pv::MicroInverterType;

use crate::Id;
use crate::scene::Scene;

/// A micro-inverter type, copied by value into the document.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Type {
    pub id: Id,
    pub datasheet: MicroInverterType,
}

/// One micro-inverter: its type and its modules, as many as the type serves, in the order
/// attached.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MicroInverter {
    pub id: Id,
    pub r#type: Id,
    pub modules: Vec<Id>,
}

/// The datasheet of the micro-inverter type `id` in `scene`.
pub fn datasheet(scene: &Scene, id: Id) -> Option<&MicroInverterType> {
    scene
        .micro_inverter_types
        .iter()
        .find(|held| held.id == id)
        .map(|held| &held.datasheet)
}

/// The micro-inverter module `id` is under in `scene`, where it is.
pub fn of(scene: &Scene, id: Id) -> Option<&MicroInverter> {
    scene
        .micro_inverters
        .iter()
        .find(|micro| micro.modules.contains(&id))
}

/// Takes out of `scene` each micro-inverter one of whose modules it no longer holds: it goes with
/// its module, and leaves its other modules without one (ADR 34).
pub fn forget_lost_modules(scene: &mut Scene) {
    let held: Vec<Id> = scene
        .buildings
        .iter()
        .flat_map(|building| &building.fields)
        .flat_map(|field| &field.modules)
        .map(|module| module.id)
        .collect();

    scene
        .micro_inverters
        .retain(|micro| micro.modules.iter().all(|module| held.contains(module)));
}
