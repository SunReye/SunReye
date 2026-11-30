//! The check (ADR 34): the plant's strings judged against the limits its inverter types and
//! the profiles handed give, its optimizers and micro-inverters against their types' and its AC
//! circuits against their micro-inverters' count, by `pv`. It warns and never refuses.

use std::collections::BTreeMap;

use sunreye_pv::{Plan, Plant, PlantString, Warning, Wiring};

use crate::ac_circuits;
use crate::micro_inverters::MicroInverter;
use crate::optimizers::Optimizer;
use crate::scene::Scene;
use crate::strings::{Limits, PvString};
use crate::{Check, Code, Id, plant};

/// What a limit concerns: a string by its place in the plant, the strings in parallel on an
/// input, or an optimizer, a micro-inverter or an AC circuit by its place in the plant.
enum Subject {
    String(usize),
    Input(u32, u32),
    Optimizer(usize),
    MicroInverter(usize),
    AcCircuit(usize),
}

/// Every limit the strings of `scene` are over, each string's own first in id order, then each
/// input's: the warnings of the plant it compiles into.
pub fn of(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Vec<Check> {
    let plant = plant::wired(scene, profiles);
    let ids: Vec<Id> = scene.strings.iter().map(|string| string.id).collect();
    let attached: Vec<&Optimizer> = plant::attached(scene).map(|(held, _)| held).collect();
    let micro: Vec<&MicroInverter> = plant::micro_attached(scene).map(|(held, _)| held).collect();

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
                Subject::Optimizer(at) => beside(scene, attached.get(at)?),
                Subject::MicroInverter(at) => (None, None, circuited(scene, micro.get(at)?.id)),
                Subject::AcCircuit(at) => (None, None, vec![scene.ac_circuits.get(at)?.id]),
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

/// Where an optimizer's check stands: beside the string its modules are in, its device and
/// input, then the optimizer; by itself where they are in none.
fn beside(scene: &Scene, optimizer: &Optimizer) -> (Option<u32>, Option<u32>, Vec<Id>) {
    let first = optimizer.modules.first().copied();
    let wired = first.and_then(|module| {
        let in_it = |string: &&PvString| string.modules.contains(&module);

        scene.strings.iter().find(in_it)
    });

    wired.map_or_else(
        || (None, None, vec![optimizer.id]),
        |string| (string.device, string.input, vec![string.id, optimizer.id]),
    )
}

/// Where micro-inverter `id`'s check stands: beside its AC circuit, then the micro-inverter; by
/// itself where it is on none.
fn circuited(scene: &Scene, id: Id) -> Vec<Id> {
    ac_circuits::of(scene, id).map_or_else(|| vec![id], |circuit| vec![circuit, id])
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
#[expect(clippy::too_many_lines, reason = "one arm per warning")]
fn parts(found: Warning) -> (Code, Subject, Option<f64>, Option<f64>) {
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
        Warning::OptimizerVoltage {
            optimizer,
            volts,
            limit,
        } => optimizer_own(Code::OptimizerOverInputVoltage, optimizer, volts, limit),
        Warning::OptimizerCurrent {
            optimizer,
            amperes,
            limit,
        } => optimizer_own(Code::OptimizerOverInputCurrent, optimizer, amperes, limit),
        Warning::OptimizerPower {
            optimizer,
            watts,
            limit,
        } => optimizer_own(Code::OptimizerOverInputPower, optimizer, watts, limit),
        Warning::MicroVoltage {
            micro,
            volts,
            limit,
        } => micro_own(Code::MicroOverInputVoltage, micro, volts, limit),
        Warning::MicroCurrent {
            micro,
            amperes,
            limit,
        } => micro_own(Code::MicroOverInputCurrent, micro, amperes, limit),
        Warning::MicroStart {
            micro,
            volts,
            limit,
        } => micro_own(Code::MicroUnderStartVoltage, micro, volts, limit),
        Warning::MicroLow {
            micro,
            volts,
            limit,
        } => micro_own(Code::MicroUnderWindow, micro, volts, limit),
        Warning::MicroHigh {
            micro,
            volts,
            limit,
        } => micro_own(Code::MicroOverWindow, micro, volts, limit),
        Warning::MicroOnNoCircuit { micro } => (
            Code::MicroOnNoCircuit,
            Subject::MicroInverter(micro),
            None,
            None,
        ),
        Warning::CircuitCount {
            circuit,
            count,
            limit,
        } => (
            Code::OverCircuitCount,
            Subject::AcCircuit(circuit),
            Some(f64::from(count)),
            Some(f64::from(limit)),
        ),
    }
}

const fn micro_own(
    code: Code,
    micro: usize,
    figure: f64,
    limit: f64,
) -> (Code, Subject, Option<f64>, Option<f64>) {
    (
        code,
        Subject::MicroInverter(micro),
        Some(figure),
        Some(limit),
    )
}

const fn own(
    code: Code,
    string: usize,
    figure: f64,
    limit: f64,
) -> (Code, Subject, Option<f64>, Option<f64>) {
    (code, Subject::String(string), Some(figure), Some(limit))
}

const fn optimizer_own(
    code: Code,
    optimizer: usize,
    figure: f64,
    limit: f64,
) -> (Code, Subject, Option<f64>, Option<f64>) {
    (
        code,
        Subject::Optimizer(optimizer),
        Some(figure),
        Some(limit),
    )
}
