//! The read `fit` (ADR 31 *The chip*, #1024): how many of the modules a Wire drag crossed fit
//! the input the string goes on, and their count and cold open-circuit voltage against its
//! inverter's maximum; for micro-inverters, how many against the most one AC circuit takes. It
//! edits nothing and is no step.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sunreye_pv::{COLD, ModuleType, longest_string, open_circuit_voltage};

use crate::ops::WireInto;
use crate::scene::Scene;
use crate::strings::{self, Limits};
use crate::{Id, ac_circuits, devices, modules};

/// Modules, or micro-inverters, as a Wire drag crossed them, and what they would be wired into,
/// as `wire` takes them.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Fitting {
    pub ids: Vec<Id>,
    pub into: WireInto,
}

/// How they fit.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fit {
    /// How many the string or circuit would hold with all of them.
    pub count: u32,
    /// How many of them, from the first, it takes within its limit; all where none is known.
    pub fits: u32,
    /// The string's cold open-circuit voltage with all of them, where its module type is known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cold_voltage: Option<f64>,
    /// Its inverter's maximum input voltage, where the inverter's limits are known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_voltage: Option<f64>,
    /// For a circuit: the most its micro-inverters' types let share one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub most: Option<u32>,
}

/// How `fitting`'s ids fit, on `scene` with the inverter limits `profiles` handed.
pub fn fitted(scene: &Scene, profiles: Option<&BTreeMap<u32, Limits>>, fitting: &Fitting) -> Fit {
    if ac_circuits::wires(scene, &fitting.ids) {
        circuited(scene, fitting)
    } else {
        strung(scene, profiles, fitting)
    }
}

/// `ids` of them `held` does not hold, each once, in their order.
fn added(ids: &[Id], held: &[Id]) -> Vec<Id> {
    let mut added: Vec<Id> = Vec::new();

    for &id in ids {
        if !held.contains(&id) && !added.contains(&id) {
            added.push(id);
        }
    }

    added
}

/// How many of `adding` more fit beside `held`, where `most` is the limit.
fn within(adding: usize, held: usize, most: Option<usize>) -> u32 {
    let fits = most.map_or(adding, |most| most.saturating_sub(held).min(adding));

    u32::try_from(fits).unwrap_or(u32::MAX)
}

fn counted(count: usize) -> u32 {
    u32::try_from(count).unwrap_or(u32::MAX)
}

/// Into an AC circuit, or a new one: as many as the smallest "most on one circuit" among their
/// types and the circuit's own.
fn circuited(scene: &Scene, fitting: &Fitting) -> Fit {
    let held: &[Id] = match fitting.into {
        WireInto::String(id) => scene
            .ac_circuits
            .iter()
            .find(|circuit| circuit.id == id)
            .map_or(&[], |circuit| &circuit.micro_inverters),
        WireInto::New(_) => &[],
    };
    let adding = added(&fitting.ids, held);
    let most = held
        .iter()
        .chain(&adding)
        .filter_map(|&id| scene.micro_inverters.iter().find(|micro| micro.id == id))
        .filter_map(|micro| devices::datasheet(&scene.micro_inverter_types, micro.r#type))
        .map(|sheet| sheet.max_on_circuit)
        .min();

    Fit {
        count: counted(held.len() + adding.len()),
        fits: within(
            adding.len(),
            held.len(),
            most.map(|most| usize::try_from(most).unwrap_or(usize::MAX)),
        ),
        cold_voltage: None,
        max_voltage: None,
        most,
    }
}

/// Into a string, or a new one on the first free input: as many as its inverter's limits take,
/// as auto-stringing cuts by them.
fn strung(scene: &Scene, profiles: Option<&BTreeMap<u32, Limits>>, fitting: &Fitting) -> Fit {
    let (held, device, input): (&[Id], _, _) = match fitting.into {
        WireInto::String(id) => scene
            .strings
            .iter()
            .find(|string| string.id == id)
            .map_or((&[], None, None), |string| {
                (&string.modules, string.device, string.input)
            }),
        WireInto::New(_) => match strings::first_free_input(scene, profiles) {
            Some((device, Some(input))) => (&[], Some(device), Some(input)),
            _ => (&[], None, None),
        },
    };
    let adding = added(&fitting.ids, held);
    let count = held.len() + adding.len();
    let module = module_of(scene, held.iter().chain(&adding));
    let limits =
        device.and_then(|device| strings::inverter_limits(scene, profiles).remove(&device));
    let own = limits.as_ref().and_then(|limits| {
        let at = usize::try_from(input?.checked_sub(1)?).ok()?;

        limits.inputs.as_ref()?.get(at).copied()
    });
    let longest = module
        .as_ref()
        .zip(limits.as_ref())
        .and_then(|(module, limits)| {
            longest_string(module, limits.max_input_voltage, own.as_ref())
        });

    Fit {
        count: counted(count),
        fits: within(adding.len(), held.len(), longest.map(usize::from)),
        cold_voltage: module.as_ref().map(|module| {
            open_circuit_voltage(module, u16::try_from(count).unwrap_or(u16::MAX), COLD)
        }),
        max_voltage: limits.and_then(|limits| limits.max_input_voltage),
        most: None,
    }
}

/// The module type of the first of `ids` that lies in a field of a known type.
fn module_of<'a>(scene: &Scene, mut ids: impl Iterator<Item = &'a Id>) -> Option<ModuleType> {
    ids.find_map(|&id| {
        let module_type = strings::type_of(scene, id)?;

        modules::datasheet(&scene.module_types, module_type)
            .map(sunreye_catalogue::modules::Datasheet::model)
    })
}
