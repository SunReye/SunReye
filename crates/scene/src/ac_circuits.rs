//! AC circuits (ADR 34): a name and its micro-inverters in order, the AC side's counterpart of a
//! string. A circuit names no device; a micro-inverter is on one at most.

use serde::{Deserialize, Serialize};

use crate::scene::Scene;
use crate::{Id, Refusal};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AcCircuit {
    pub id: Id,
    pub name: String,
    /// In the order wired.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub micro_inverters: Vec<Id>,
}

/// The AC circuit micro-inverter `id` is on in `scene`, where it is.
pub fn of(scene: &Scene, id: Id) -> Option<Id> {
    scene
        .ac_circuits
        .iter()
        .find(|circuit| circuit.micro_inverters.contains(&id))
        .map(|circuit| circuit.id)
}

/// A name no AC circuit of `scene` has: "AC" and one past their number, counted on.
pub fn unused_name(scene: &Scene) -> String {
    let taken = |name: &String| {
        scene
            .ac_circuits
            .iter()
            .any(|circuit| circuit.name == *name)
    };
    let mut names = (scene.ac_circuits.len() + 1..).map(|number| format!("AC {number}"));

    names.find(|name| !taken(name)).unwrap_or_default()
}

/// Takes out of the circuits the micro-inverters `scene` no longer holds; the rest close up.
pub fn forget_lost_micro_inverters(scene: &mut Scene) {
    let held: Vec<Id> = scene.micro_inverters.iter().map(|micro| micro.id).collect();

    for circuit in &mut scene.ac_circuits {
        circuit.micro_inverters.retain(|micro| held.contains(micro));
    }
}

/// Whether `ids` wire micro-inverters into an AC circuit, not modules into a string: the first
/// names a micro-inverter of `scene`.
pub fn wires(scene: &Scene, ids: &[Id]) -> bool {
    ids.first()
        .is_some_and(|&id| scene.micro_inverters.iter().any(|micro| micro.id == id))
}

/// The micro-inverters `ids` name in `scene`, each once, in the order given.
///
/// # Errors
/// `wrong_kind` or `unknown_id`, naming the first id that names no micro-inverter: a call never
/// mixes modules and micro-inverters.
pub fn named(scene: &Scene, ids: &[Id]) -> Result<Vec<Id>, Refusal> {
    let mut micros: Vec<Id> = Vec::new();

    for &id in ids {
        if !scene.micro_inverters.iter().any(|micro| micro.id == id) {
            return Err(Refusal::missing(scene.ids().contains(&id), id));
        }

        if !micros.contains(&id) {
            micros.push(id);
        }
    }

    Ok(micros)
}

/// Puts `micros` after AC circuit `into`'s last, in order: one on another circuit leaves it, one
/// already on this one moves to its end.
///
/// # Errors
/// `wrong_kind` or `unknown_id` where `into` names no AC circuit.
pub fn wire(scene: &mut Scene, micros: &[Id], into: Id) -> Result<(), Refusal> {
    if !scene.ac_circuits.iter().any(|circuit| circuit.id == into) {
        return Err(Refusal::missing(scene.ids().contains(&into), into));
    }

    unwire(scene, micros);

    for circuit in &mut scene.ac_circuits {
        if circuit.id == into {
            circuit.micro_inverters.extend(micros);
        }
    }

    Ok(())
}

/// Takes `micros` off their circuits, whose rest close up.
pub fn unwire(scene: &mut Scene, micros: &[Id]) {
    for circuit in &mut scene.ac_circuits {
        circuit
            .micro_inverters
            .retain(|micro| !micros.contains(micro));
    }
}
