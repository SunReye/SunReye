//! Optimizers (ADR 34): a type copied by value into the document, and devices attached to one,
//! two or four modules as it serves, each with its own id. An optimizer rides on its modules: it
//! is wired with them, all into one string, and goes when one of them goes.

use serde::{Deserialize, Serialize};
use sunreye_pv::OptimizerType;

use crate::Id;
use crate::scene::Scene;

/// An optimizer type, copied by value into the document.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Type {
    pub id: Id,
    pub datasheet: OptimizerType,
}

/// One optimizer: its type and its modules, as many as the type serves, in the order attached.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Optimizer {
    pub id: Id,
    pub optimizer_type: Id,
    pub modules: Vec<Id>,
}

/// The datasheet of the optimizer type `id` in `scene`.
pub fn datasheet(scene: &Scene, id: Id) -> Option<&OptimizerType> {
    scene
        .optimizer_types
        .iter()
        .find(|held| held.id == id)
        .map(|held| &held.datasheet)
}

/// The optimizer module `id` is under in `scene`, where it is.
pub fn of(scene: &Scene, id: Id) -> Option<&Optimizer> {
    scene
        .optimizers
        .iter()
        .find(|optimizer| optimizer.modules.contains(&id))
}

/// `modules` with each one's optimizer's other modules beside it, in the optimizer's order where
/// its first named stands, each once: wiring one module of an optimizer wires them all.
pub fn together(scene: &Scene, modules: &[Id]) -> Vec<Id> {
    units(scene, modules).concat()
}

/// `modules` as what is wired whole, in order: each optimizer's modules where its first named
/// stands, and each module without one alone.
pub fn units(scene: &Scene, modules: &[Id]) -> Vec<Vec<Id>> {
    let mut units: Vec<Vec<Id>> = Vec::new();

    for &module in modules {
        if units.iter().flatten().all(|held| *held != module) {
            units.push(of(scene, module).map_or_else(|| vec![module], |held| held.modules.clone()));
        }
    }

    units
}

/// Takes out of `scene` each optimizer one of whose modules it no longer holds: an optimizer goes
/// with its module, and leaves its other modules without one (ADR 34).
pub fn forget_lost_modules(scene: &mut Scene) {
    let held: Vec<Id> = scene
        .buildings
        .iter()
        .flat_map(|building| &building.fields)
        .flat_map(|field| &field.modules)
        .map(|module| module.id)
        .collect();

    scene
        .optimizers
        .retain(|optimizer| optimizer.modules.iter().all(|module| held.contains(module)));
}
