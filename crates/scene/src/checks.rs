//! The check (ADR 34): the plant's strings judged against the limits its inverter types and
//! the profiles handed give, by `pv`. It warns and never refuses.

use std::collections::BTreeMap;

use sunreye_pv::{Sizing, Wired, window_warnings};

use crate::scene::Scene;
use crate::strings::{self, Limits};
use crate::{Check, Code, Id};

/// What a limit concerns: a string by its place in the layout, or the strings in parallel on an
/// input.
enum Subject {
    String(usize),
    Input(u32, u32),
}

/// Every limit the strings of `scene` are over, each string's own first in id order, then each
/// input's.
pub fn of(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Vec<Check> {
    let read = strings::wired(scene);
    let ids: Vec<Id> = read.iter().map(|string| string.id).collect();
    let judged: Vec<Wired> = read
        .iter()
        .map(|string| Wired {
            device: string.device,
            input: string.input,
            module: string
                .module_type
                .as_ref()
                .map(sunreye_catalogue::modules::Datasheet::model),
            modules: u16::try_from(string.count).unwrap_or(u16::MAX),
        })
        .collect();
    let inverters = strings::inverter_limits(scene, Some(profiles));

    window_warnings(&judged, &inverters)
        .into_iter()
        .filter_map(|found| {
            let (code, subject, figure, limit) = parts(found);
            let (device, input, on) = match subject {
                Subject::String(at) => {
                    let wired = judged.get(at)?;

                    (wired.device, wired.input, vec![*ids.get(at)?])
                }
                Subject::Input(device, input) => (
                    Some(device),
                    Some(input),
                    parallel(&judged, &ids, (device, input)),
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

/// The strings in parallel on `input` of `device`, in id order.
fn parallel(judged: &[Wired], ids: &[Id], (device, input): (u32, u32)) -> Vec<Id> {
    let counted = |wired: &Wired| wired.modules > 0 && wired.module.is_some();

    judged
        .iter()
        .zip(ids)
        .filter(|(wired, _)| {
            counted(wired) && (wired.device, wired.input) == (Some(device), Some(input))
        })
        .map(|(_, id)| *id)
        .collect()
}

/// `found` as a code, what it concerns, and the figure against its limit where it has them.
const fn parts(found: Sizing) -> (Code, Subject, Option<f64>, Option<f64>) {
    match found {
        Sizing::Open {
            string,
            volts,
            limit,
        } => own(Code::OverMaximumVoltage, string, volts, limit),
        Sizing::Start {
            string,
            volts,
            limit,
        } => own(Code::UnderStartVoltage, string, volts, limit),
        Sizing::Low {
            string,
            volts,
            limit,
        } => own(Code::UnderWindow, string, volts, limit),
        Sizing::High {
            string,
            volts,
            limit,
        } => own(Code::OverWindow, string, volts, limit),
        Sizing::NoInput { string } => (Code::LackingInput, Subject::String(string), None, None),
        Sizing::OnNoInput { string } => (Code::OnNoInput, Subject::String(string), None, None),
        Sizing::Current {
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
        Sizing::Uneven { device, input } => (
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
