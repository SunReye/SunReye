//! Results (ADR 37): what a run of `pv`'s model over the engine's plant answers, keyed by the
//! scene's permanent ids. A year's run takes the weather at a fixed step and what ADR 17 says a
//! run is given, never stored in the scene: a horizon profile, soiling, cables and a warranty.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sunreye_pv::{
    AcCable, AcYear, Cable, Chain, Energy, Horizon, Location, Plant, PlantInverterYear, PlantRun,
    PlantYear, Warranty, Weather,
};

use crate::scene::Scene;
use crate::{Code, Id, Refusal, plant};

/// A year's run: where the plant stands, the weather at a fixed step, and what the run is given.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct YearRun {
    /// Degrees, north and east positive.
    pub latitude: f64,
    pub longitude: f64,
    pub weather: Steps,
    /// The far horizon as `[azimuth, elevation]` pairs, one per degree from −180 going east
    /// (ADR 17).
    #[serde(default)]
    pub horizon: Option<Vec<[f64; 2]>>,
    /// Of the light reaching the cells, in %.
    #[serde(default)]
    pub soiling: Option<f64>,
    #[serde(default)]
    pub cables: Cables,
    /// Gives each year's yield from the plant's chain's end.
    #[serde(default)]
    pub warranty: Option<Lifetime>,
}

/// Weather at a fixed step, as columns: sample `i` is stamped `start + i × step` (ADR 17).
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Steps {
    /// Seconds since 1970, UTC.
    pub start: i64,
    /// Seconds.
    pub step: i64,
    /// W/m².
    pub ghi: Vec<f64>,
    pub dni: Vec<f64>,
    pub dhi: Vec<f64>,
    /// °C.
    pub temperature: Vec<f64>,
    /// m/s, each null where unknown; absent where the source has none.
    #[serde(default)]
    pub wind: Option<Vec<Option<f64>>>,
}

/// The cables a run is given: each string's to its inverter, by the string's id, and each
/// inverter's to the grid connection, by its device.
#[derive(Clone, Debug, Default, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Cables {
    #[serde(default)]
    pub dc: BTreeMap<Id, Copper>,
    #[serde(default)]
    pub ac: BTreeMap<u32, AcCopper>,
}

/// A copper cable: metres one way and mm² per conductor.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Copper {
    pub length: f64,
    pub cross_section: f64,
}

/// An inverter's cable, single-phase at 230 V or three-phase at 400 V.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AcCopper {
    pub length: f64,
    pub cross_section: f64,
    pub three_phase: bool,
}

/// A linear performance warranty in %, and how many years to give.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Lifetime {
    pub first_year: f64,
    pub yearly: f64,
    pub years: u16,
}

/// A year's results under the scene's ids (ADR 37): energy in Wh by UTC month and over the run.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YearResults {
    /// Each string's at its inverter, in the scene's order; nothing for one that carries no
    /// power.
    pub strings: Vec<StringYear>,
    /// Each MPPT input that carries strings, by its inverter's device, then its number.
    pub inputs: Vec<InputYear>,
    /// Each inverter, by device.
    pub inverters: Vec<InverterYear>,
    /// Each micro-inverter, in the scene's order; nothing, and no chain, for one on no circuit.
    pub micro_inverters: Vec<MicroInverterYear>,
    pub ac_circuits: Vec<CircuitYear>,
    /// The plant's loss chain: its inverters' and micro-inverters' added, over the losses all of
    /// them have.
    pub chain: ChainYear,
    /// Each module the scene places, in its order (ADR 37).
    pub modules: Vec<ModuleYear>,
    /// Each year's yield in Wh by the warranty, where the run is given one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub years: Option<Vec<f64>>,
    /// Whether the run traced the shading table again (ADR 17): what shading reads of the plant
    /// changed since the engine last ran it.
    pub traced: bool,
    /// What the run computed afresh rather than kept from the engine's last (ADR 37). Not part of
    /// the answer across the WASM boundary.
    #[serde(skip)]
    pub ran: RecomputedIds,
}

/// What a year's run computed afresh: each input by its inverter's device and its number, each
/// micro-inverter by its id, and each module whose shading it traced again by its id.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RecomputedIds {
    pub inputs: Vec<(u32, u32)>,
    pub micro_inverters: Vec<Id>,
    pub traced: Vec<Id>,
}

impl RecomputedIds {
    /// What `year` computed afresh, under `scene`'s ids, each inverter by its `device`.
    fn of(scene: &Scene, year: &PlantYear, device: &dyn Fn(usize) -> u32) -> Self {
        let (ids, modules) = (plant::micro_inverter_ids(scene), plant::module_ids(scene));
        Self {
            inputs: year
                .ran
                .inputs
                .iter()
                .filter_map(|&at| year.inputs.get(at))
                .map(|input| (device(input.inverter), input.input))
                .collect(),
            micro_inverters: year
                .ran
                .micro_inverters
                .iter()
                .filter_map(|&k| ids.get(k).copied())
                .collect(),
            traced: year
                .ran
                .traced
                .iter()
                .filter_map(|&k| modules.get(k).copied())
                .collect(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StringYear {
    pub id: Id,
    pub energy: Months,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct InputYear {
    pub device: u32,
    pub input: u32,
    pub energy: Months,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct InverterYear {
    pub device: u32,
    /// The sum of its inputs.
    pub dc: Months,
    /// Past its efficiency curve and its AC rating; none without an inverter type.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ac: Option<AcSide>,
    pub chain: ChainYear,
}

/// A module's year (ADR 37), in Wh over the run.
///
/// What it delivers past its inverter's chain, and each loss that chain has, by its id: those
/// that arise in it its own, those after them its share. An unwired module, or one on what
/// carries no power, delivers nothing and has no loss.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ModuleYear {
    pub id: Id,
    pub energy: f64,
    pub losses: BTreeMap<&'static str, f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct MicroInverterYear {
    pub id: Id,
    pub dc: Months,
    pub ac: AcSide,
    pub chain: Option<ChainYear>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct CircuitYear {
    pub id: Id,
    pub energy: Months,
}

/// What an AC side delivers, and what its rating cut off it.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct AcSide {
    pub energy: Months,
    pub clipped: Months,
}

/// Wh by UTC month, January first, and their sum.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Months {
    pub months: [f64; 12],
    pub total: f64,
}

/// A loss chain (ADR 17): the light on the planes, then each loss by its stable id and names,
/// with the energy after it and the energy it took.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ChainYear {
    pub planes: Months,
    pub steps: Vec<LossYear>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct LossYear {
    pub id: &'static str,
    pub en: &'static str,
    pub de: &'static str,
    pub after: Months,
    pub lost: Months,
}

/// A neighbour (ADR 33): a building around the plant the host hands the engine, never saved.
/// A hidden one still shades; a deleted one does not.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Neighbour {
    /// Its building's id in the source.
    pub id: String,
    /// Its faces, each a flat polygon in the scene's frame.
    pub faces: Vec<Vec<[f64; 3]>>,
    pub shown: Shown,
}

/// What the admin made of a neighbour.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Shown {
    Shown,
    /// Not drawn, and still shading.
    Hidden,
    /// Neither drawn nor shading.
    Deleted,
}

impl YearRun {
    /// Where the plant stands.
    #[must_use]
    pub const fn location(&self) -> Location {
        Location {
            latitude: self.latitude,
            longitude: self.longitude,
        }
    }

    /// Its weather sample by sample.
    ///
    /// # Errors
    /// `invalid_number` where the columns differ in length, the step is not positive or a value
    /// is no number.
    pub fn samples(&self) -> Result<Vec<Weather>, Refusal> {
        self.weather.samples()
    }

    /// What the run is given beside the weather, by the plant's strings and inverters.
    ///
    /// # Errors
    /// `unknown_id` naming a string's cable the scene has no string for, or an inverter's cable
    /// the plant has no inverter for; `invalid_number` for a soiling outside 0 to under 100 %, a
    /// cable that is no positive length and cross-section (naming its string), a horizon of
    /// another shape, or a warranty that is no number.
    pub fn given(&self, scene: &Scene, plant: &Plant) -> Result<PlantRun, Refusal> {
        let horizon = self
            .horizon
            .as_deref()
            .map(Horizon::new)
            .transpose()
            .map_err(|_| Refusal::of(Code::InvalidNumber))?;
        let soiled = self
            .soiling
            .is_some_and(|soiling| !(0.0..100.0).contains(&soiling));
        let unwarranted = self.warranty.is_some_and(|warranty| {
            !(warranty.first_year.is_finite() && warranty.yearly.is_finite())
        });
        if soiled || unwarranted {
            return Err(Refusal::of(Code::InvalidNumber));
        }
        let ids = plant::string_ids(scene);
        let devices: Vec<u32> = plant
            .inverters
            .iter()
            .map(|inverter| inverter.device)
            .collect();
        self.cables.checked(&ids, &devices)?;
        Ok(PlantRun {
            horizon,
            soiling: self.soiling,
            dc_cables: ids
                .iter()
                .map(|id| self.cables.dc.get(id).map(Copper::cable))
                .collect(),
            ac_cables: devices
                .iter()
                .map(|device| self.cables.ac.get(device).map(AcCopper::cable))
                .collect(),
        })
    }
}

impl Steps {
    /// Its weather sample by sample.
    ///
    /// # Errors
    /// `invalid_number` where the columns differ in length, the step is not positive or a value
    /// is no number.
    pub fn samples(&self) -> Result<Vec<Weather>, Refusal> {
        let steps = self;
        let n = steps.ghi.len();
        let lengths = [
            steps.dni.len(),
            steps.dhi.len(),
            steps.temperature.len(),
            steps.wind.as_ref().map_or(n, Vec::len),
        ];
        let numbers = [&steps.ghi, &steps.dni, &steps.dhi, &steps.temperature];
        let finite = numbers
            .iter()
            .all(|column| column.iter().all(|v| v.is_finite()));
        let step = usize::try_from(steps.step).ok().filter(|&step| step > 0);
        let (Some(step), true, true) = (step, finite, lengths.iter().all(|&len| len == n)) else {
            return Err(Refusal::of(Code::InvalidNumber));
        };
        let wind = |i: usize| {
            steps
                .wind
                .as_ref()
                .and_then(|wind| wind.get(i).copied().flatten())
        };
        Ok((0..n)
            .zip((steps.start..).step_by(step))
            .map(|(i, unix)| Weather {
                unix,
                ghi: steps.ghi.get(i).copied().unwrap_or(0.0),
                dni: steps.dni.get(i).copied().unwrap_or(0.0),
                dhi: steps.dhi.get(i).copied().unwrap_or(0.0),
                temperature: steps.temperature.get(i).copied().unwrap_or(0.0),
                wind: wind(i),
            })
            .collect())
    }
}

impl Cables {
    /// Refused where a cable names a string not among `strings` or an inverter not among
    /// `devices`, or is no cable.
    fn checked(&self, strings: &[Id], devices: &[u32]) -> Result<(), Refusal> {
        for (id, copper) in &self.dc {
            if !strings.contains(id) {
                return Err(Refusal {
                    code: Code::UnknownId,
                    ids: vec![*id],
                });
            }
            if !copper_sound(copper.length, copper.cross_section) {
                return Err(Refusal {
                    code: Code::InvalidNumber,
                    ids: vec![*id],
                });
            }
        }
        for (device, copper) in &self.ac {
            if !devices.contains(device) {
                return Err(Refusal::of(Code::UnknownId));
            }
            if !copper_sound(copper.length, copper.cross_section) {
                return Err(Refusal::of(Code::InvalidNumber));
            }
        }
        Ok(())
    }
}

impl Copper {
    const fn cable(&self) -> Cable {
        Cable {
            length: self.length,
            cross_section: self.cross_section,
        }
    }
}

impl AcCopper {
    const fn cable(&self) -> AcCable {
        AcCable {
            cable: Cable {
                length: self.length,
                cross_section: self.cross_section,
            },
            three_phase: self.three_phase,
        }
    }
}

/// A length and cross-section a cable can have.
fn copper_sound(length: f64, cross_section: f64) -> bool {
    length.is_finite() && length >= 0.0 && cross_section.is_finite() && cross_section > 0.0
}

impl YearResults {
    /// `year`, the plant's in its orders, under `scene`'s ids, with each year's yield by the
    /// warranty, if any.
    #[must_use]
    pub fn of(scene: &Scene, plant: &Plant, year: &PlantYear, warranty: Option<Lifetime>) -> Self {
        let device = |at: usize| {
            plant
                .inverters
                .get(at)
                .map_or(0, |inverter| inverter.device)
        };
        Self {
            strings: plant::string_ids(scene)
                .into_iter()
                .zip(&year.strings)
                .map(|(id, energy)| StringYear {
                    id,
                    energy: energy.into(),
                })
                .collect(),
            inputs: year
                .inputs
                .iter()
                .map(|input| InputYear {
                    device: device(input.inverter),
                    input: input.input,
                    energy: (&input.energy).into(),
                })
                .collect(),
            inverters: year
                .inverters
                .iter()
                .enumerate()
                .map(|(at, inverter)| InverterYear::of(device(at), inverter))
                .collect(),
            micro_inverters: plant::micro_inverter_ids(scene)
                .into_iter()
                .zip(&year.micro_inverters)
                .map(|(id, micro)| MicroInverterYear::of(id, micro))
                .collect(),
            ac_circuits: scene
                .ac_circuits
                .iter()
                .zip(&year.ac_circuits)
                .map(|(circuit, energy)| CircuitYear {
                    id: circuit.id,
                    energy: energy.into(),
                })
                .collect(),
            chain: ChainYear::of(&year.chain),
            modules: ModuleYear::all(scene, year),
            years: warranty.map(|lifetime| lifetime.yields(&year.chain)),
            traced: year.traced,
            ran: RecomputedIds::of(scene, year, &device),
        }
    }
}

impl Lifetime {
    /// Each year's yield from what `chain` ends at, the modules new.
    fn yields(self, chain: &Chain) -> Vec<f64> {
        let warranty = Warranty {
            first_year: self.first_year,
            yearly: self.yearly,
        };
        warranty.yields(chain.end().total, self.years)
    }
}

impl InverterYear {
    fn of(device: u32, inverter: &PlantInverterYear) -> Self {
        Self {
            device,
            dc: (&inverter.dc).into(),
            ac: inverter.ac.as_ref().map(AcSide::of),
            chain: ChainYear::of(&inverter.chain),
        }
    }
}

impl ModuleYear {
    /// Every module `scene` places, its year from `year`.
    fn all(scene: &Scene, year: &PlantYear) -> Vec<Self> {
        plant::module_ids(scene)
            .into_iter()
            .zip(&year.modules)
            .map(|(id, chain)| Self::of(id, chain.as_ref()))
            .collect()
    }

    fn of(id: Id, chain: Option<&Chain>) -> Self {
        Self {
            id,
            energy: chain.map_or(0.0, |chain| chain.end().total),
            losses: chain
                .map(Chain::losses)
                .unwrap_or_default()
                .into_iter()
                .map(|(loss, lost)| (loss.id(), lost.total))
                .collect(),
        }
    }
}

impl MicroInverterYear {
    fn of(id: Id, micro: &sunreye_pv::MicroInverterYear) -> Self {
        Self {
            id,
            dc: (&micro.dc).into(),
            ac: AcSide::of(&micro.ac),
            chain: micro.chain.as_ref().map(ChainYear::of),
        }
    }
}

impl AcSide {
    fn of(ac: &AcYear) -> Self {
        Self {
            energy: (&ac.energy).into(),
            clipped: (&ac.clipped).into(),
        }
    }
}

impl From<&Energy> for Months {
    fn from(energy: &Energy) -> Self {
        Self {
            months: energy.months,
            total: energy.total,
        }
    }
}

impl ChainYear {
    fn of(chain: &Chain) -> Self {
        Self {
            planes: (&chain.planes).into(),
            steps: chain
                .steps
                .iter()
                .zip(chain.losses())
                .map(|(step, (loss, lost))| LossYear {
                    id: loss.id(),
                    en: loss.en(),
                    de: loss.de(),
                    after: (&step.after).into(),
                    lost: (&lost).into(),
                })
                .collect(),
        }
    }
}
