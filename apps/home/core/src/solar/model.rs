//! A layout version as the plant the `pv` model runs (ADR 17, 34): the saved document compiled by
//! `crates/scene`, each string by form that the document lacks as a typed string.

use std::collections::{BTreeMap, HashMap};

use sunreye_pv as pv;
use sunreye_scene::Engine;

use super::Key;
use crate::bus::DeviceId;
use crate::layout::{Inverters, PvString, Version};
use crate::plant;

/// Where the forecast keeps what micro-inverters make: no device has them, so no series stores
/// it yet (ADR 34, #975).
pub(super) const MICRO_INVERTERS: Key = (plant::DEVICE, "pv.power", None);

/// A version's plant, with the series of each place in it.
pub(super) struct Model {
    plant: pv::Plant,
    /// The core's id of each of the plant's strings, in its order; none for one the core keeps no
    /// row of.
    strings: Vec<Option<u32>>,
    /// The device of each of the plant's inverters, in its order.
    devices: Vec<DeviceId>,
}

impl Model {
    /// `version`'s plant. `scenes` maps the document's strings to the core's ids (#985). A
    /// document the engine does not read leaves the strings by form alone.
    pub(super) fn new(
        version: &Version,
        scenes: &BTreeMap<u64, u32>,
        inverters: &Inverters,
    ) -> Self {
        let mut engine = Engine::default();
        if let Some(document) = &version.document
            && engine.load(document).is_err()
        {
            engine = Engine::default();
        }
        engine.hand(inverters.scene_limits());
        let mut plant = engine.plant();
        let mut strings: Vec<Option<u32>> = engine
            .strings()
            .iter()
            .map(|wired| scenes.get(&wired.id.0).copied())
            .collect();

        for row in &version.strings {
            let at = strings.iter().position(|id| *id == Some(row.id));
            let at = at.unwrap_or_else(|| {
                plant.strings.push(by_form(row));
                strings.push(Some(row.id));
                plant.strings.len() - 1
            });
            optimize(&mut plant, at, row);
        }
        let devices = plant.inverters.iter().map(|i| DeviceId(i.device)).collect();

        Self {
            plant,
            strings,
            devices,
        }
    }

    pub(super) const fn plant(&self) -> &pv::Plant {
        &self.plant
    }

    /// The results' value of each series: the strings, inputs and inverters as they are made in
    /// DC, and what the micro-inverters make in AC.
    pub(super) fn values(&self, results: &pv::Results) -> HashMap<Key, f64> {
        let mut values = HashMap::new();
        let strings = self.plant.strings.iter().zip(&self.strings);
        for ((string, id), power) in strings.zip(&results.strings) {
            if let (Some(id), Some(device)) = (id, string.device) {
                values.insert((DeviceId(device), "pv.string.power", Some(*id)), *power);
            }
        }
        for input in &results.inputs {
            if let Some(device) = self.devices.get(input.inverter) {
                values.insert((*device, "pv.mppt.power", Some(input.input)), input.power);
            }
        }
        for (device, inverter) in self.devices.iter().zip(&results.inverters) {
            values.insert((*device, "pv.power", None), inverter.dc);
        }
        values.insert(
            MICRO_INVERTERS,
            results
                .ac_circuits
                .iter()
                .fold(0.0, |sum, watts| sum + watts),
        );
        values
    }
}

/// A string the document lacks, as the typed string it is: its modules alike on its plane.
const fn by_form(row: &PvString) -> pv::PlantString {
    let w = &row.wiring;

    pv::PlantString {
        wiring: pv::Wiring::Typed {
            module: Some(w.datasheet.model()),
            count: w.modules,
            plane: Some(pv::Plane {
                tilt: w.tilt,
                azimuth: w.azimuth,
            }),
        },
        loss: w.loss,
        device: Some(w.device),
        input: Some(w.input),
    }
}

/// The plant's string `at`, where it is typed, with the optimizers its row stores a count of
/// (ADR 17): the first `optimized` of its modules, as many to each optimizer as its type serves,
/// the last perhaps fewer. A typed string has no module to put them on, so its modules are laid
/// without a place, one each, and nothing shades them. A string of placed modules has its own.
fn optimize(plant: &mut pv::Plant, at: usize, row: &PvString) {
    let w = &row.wiring;
    let count = usize::from(w.optimized.min(w.modules));
    let Some(string) = plant.strings.get(at) else {
        return;
    };
    let pv::Wiring::Typed {
        module: Some(module),
        count: laid,
        plane: Some(tilted),
    } = string.wiring
    else {
        return;
    };
    if count == 0 {
        return;
    }
    let first = plant.modules.len();
    let unplaced = pv::PlantModule {
        kind: module,
        plane: tilted,
        place: None,
    };
    plant.modules.extend((0..laid).map(|_| unplaced));
    let kind = w.optimizer_type.clone().unwrap_or_else(assumed_optimizer);
    let served = usize::from(kind.modules_served.max(1));
    for from in (0..count).step_by(served) {
        plant.optimizers.push(pv::PlantOptimizer {
            kind: kind.clone(),
            modules: (first + from..first + (from + served).min(count)).collect(),
        });
    }
    let named = (first..first + usize::from(laid)).collect();
    if let Some(string) = plant.strings.get_mut(at) {
        string.wiring = pv::Wiring::Placed(named);
    }
}

/// ADR 17's optimizer, which a stored optimized count without a type is reckoned with (ADR 34):
/// 99 %, each module tracked, nothing bounding it.
const fn assumed_optimizer() -> pv::OptimizerType {
    pv::OptimizerType {
        maker: String::new(),
        model: String::new(),
        maker_country: None,
        made_in: None,
        modules_served: 1,
        max_input_voltage: f64::INFINITY,
        max_input_current: f64::INFINITY,
        max_input_power: f64::INFINITY,
        max_output_voltage: f64::INFINITY,
        max_output_current: f64::INFINITY,
        conversion: pv::Conversion::BuckAndBoost,
        inputs: pv::Tracking::Tracked,
        efficiency: 99.0,
    }
}
