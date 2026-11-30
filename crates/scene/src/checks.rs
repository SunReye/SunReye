//! The check (ADR 34): the plant's strings judged against the limits its inverter types and
//! the profiles handed give, by `pv`. It warns and never refuses.

use std::collections::BTreeMap;

use sunreye_pv::{Plan, Plant, PlantString, Warning, Wiring};

use crate::scene::Scene;
use crate::strings::Limits;
use crate::{Check, Code, Id, plant};

/// What a limit concerns: a string by its place in the plant, or the strings in parallel on an
/// input.
enum Subject {
    String(usize),
    Input(u32, u32),
}

/// Every limit the strings of `scene` are over, each string's own first in id order, then each
/// input's: the warnings of the plant it compiles into.
pub fn of(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Vec<Check> {
    let plant = plant::wired(scene, profiles);
    let ids: Vec<Id> = scene.strings.iter().map(|string| string.id).collect();

    Plan::compile(&plant)
        .warnings()
        .iter()
        .filter_map(|&found| {
            let (code, subject, figure, limit) = parts(found);
            let (device, input, on) = match subject {
                Subject::String(at) => {
                    let wired = plant.strings.get(at)?;

                    (wired.device, wired.input, vec![*ids.get(at)?])
                }
                Subject::Input(device, input) => (
                    Some(device),
                    Some(input),
                    parallel(&plant, &ids, (device, input)),
                ),
            };

            Some(Check {
                code,
                ids: on,
                device,
                input,
                figure,
                limit,
            })
        })
        .collect()
}

/// The strings in parallel on `input` of `device`, in id order: those that hold modules of a
/// type.
fn parallel(plant: &Plant, ids: &[Id], (device, input): (u32, u32)) -> Vec<Id> {
    let counted = |wired: &PlantString| match &wired.wiring {
        Wiring::Placed(modules) => modules.first().is_some_and(|&at| at < plant.modules.len()),
        Wiring::Typed { module, count, .. } => module.is_some() && *count > 0,
    };

    plant
        .strings
        .iter()
        .zip(ids)
        .filter(|(wired, _)| {
            counted(wired) && (wired.device, wired.input) == (Some(device), Some(input))
        })
        .map(|(_, id)| *id)
        .collect()
}

/// `found` as a code, what it concerns, and the figure against its limit where it has them.
const fn parts(found: Warning) -> (Code, Subject, Option<f64>, Option<f64>) {
    match found {
        Warning::Open {
            string,
            volts,
            limit,
        } => own(Code::OverMaximumVoltage, string, volts, limit),
        Warning::Start {
            string,
            volts,
            limit,
        } => own(Code::UnderStartVoltage, string, volts, limit),
        Warning::Low {
            string,
            volts,
            limit,
        } => own(Code::UnderWindow, string, volts, limit),
        Warning::High {
            string,
            volts,
            limit,
        } => own(Code::OverWindow, string, volts, limit),
        Warning::NoInput { string } => (Code::LackingInput, Subject::String(string), None, None),
        Warning::OnNoInput { string } => (Code::OnNoInput, Subject::String(string), None, None),
        Warning::Current {
            device,
            input,
            amperes,
            limit,
        } => (
            Code::OverMaximumCurrent,
            Subject::Input(device, input),
            Some(amperes),
            Some(limit),
        ),
        Warning::Uneven { device, input } => (
            Code::UnequalStrings,
            Subject::Input(device, input),
            None,
            None,
        ),
    }
}

const fn own(
    code: Code,
    string: usize,
    figure: f64,
    limit: f64,
) -> (Code, Subject, Option<f64>, Option<f64>) {
    (code, Subject::String(string), Some(figure), Some(limit))
}
