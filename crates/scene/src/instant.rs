//! An instant's results (ADR 37) under the scene's ids, in watts: what a year's results answer
//! by month, at one sample.

use serde::Serialize;
use sunreye_pv::{Plant, Results};

use crate::scene::Scene;
use crate::{Id, plant};

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstantResults {
    /// Each string at its inverter, in the scene's order; nothing for one that carries no power.
    pub strings: Vec<StringPower>,
    /// Each MPPT input that carries strings, by its inverter's device, then its number.
    pub inputs: Vec<InputPower>,
    /// Each inverter, by device.
    pub inverters: Vec<InverterPower>,
    /// Each micro-inverter, in the scene's order.
    pub micro_inverters: Vec<MicroInverterPower>,
    pub ac_circuits: Vec<CircuitPower>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StringPower {
    pub id: Id,
    pub power: f64,
}

/// An input's operating point: amperes, volts and watts.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct InputPower {
    pub device: u32,
    pub input: u32,
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct InverterPower {
    pub device: u32,
    /// The sum of its inputs.
    pub dc: f64,
    /// Past its efficiency curve and its AC rating; none without an inverter type.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ac: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct MicroInverterPower {
    pub id: Id,
    pub dc: f64,
    pub ac: f64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CircuitPower {
    pub id: Id,
    pub power: f64,
}

impl InstantResults {
    /// `results`, the plant's in its orders, under `scene`'s ids.
    #[must_use]
    pub fn of(scene: &Scene, plant: &Plant, results: &Results) -> Self {
        let device = |at: usize| {
            plant
                .inverters
                .get(at)
                .map_or(0, |inverter| inverter.device)
        };
        Self {
            strings: plant::string_ids(scene)
                .into_iter()
                .zip(&results.strings)
                .map(|(id, &power)| StringPower { id, power })
                .collect(),
            inputs: results
                .inputs
                .iter()
                .map(|input| InputPower {
                    device: device(input.inverter),
                    input: input.input,
                    current: input.current,
                    voltage: input.voltage,
                    power: input.power,
                })
                .collect(),
            inverters: results
                .inverters
                .iter()
                .enumerate()
                .map(|(at, inverter)| InverterPower {
                    device: device(at),
                    dc: inverter.dc,
                    ac: inverter.ac,
                })
                .collect(),
            micro_inverters: MicroInverterPower::all(scene, results),
            ac_circuits: scene
                .ac_circuits
                .iter()
                .zip(&results.ac_circuits)
                .map(|(circuit, &power)| CircuitPower {
                    id: circuit.id,
                    power,
                })
                .collect(),
        }
    }
}

impl MicroInverterPower {
    /// Each micro-inverter `scene` attaches, its watts from `results`.
    fn all(scene: &Scene, results: &Results) -> Vec<Self> {
        plant::micro_inverter_ids(scene)
            .into_iter()
            .zip(&results.micro_inverters)
            .map(|(id, micro)| Self {
                id,
                dc: micro.dc,
                ac: micro.ac,
            })
            .collect()
    }
}
