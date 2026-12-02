//! A plant of primitives (ADR 34): modules, optimizers, strings, inverters, micro-inverters and
//! AC circuits as plain data, joined by
//! naming each other. `Plan::compile` is the one call that takes it: the plan it returns holds
//! the plant's warnings and answers its electrical results under any weather.

use std::collections::BTreeMap;
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::chain::Chain;
use crate::estimate::sky;
use crate::kept::{KeptYears, Shading, run_key, unit_key};
use crate::micro_inverter::MicroInverter;
use crate::module::{Open, Rays, Shade};
use crate::mppt::Mppt;
use crate::optimizer::{Converter, Optimizer};
use crate::plan::{Builder, Nodes, Unit, UnitKind};
use crate::shade::{Casters, WHOLE};
use crate::shading::{self, Retraced, Share, TablePart};
use crate::sky_view::Views;
use crate::string::Str;
use crate::unit_year::{Given, Lit, UnitYear};
use crate::year::{self, Run, RunInputs, Shaded};
use crate::{
    AcCable, AcSide, AcYear, Cable, Energy, Horizon, InverterLimits, Location, MicroInverterType,
    ModuleType, MpptLimits, Occluder, OptimizerType, Place, Plane, ShadingTable, Sky, Sun, Weather,
};

/// A plant as its primitives. Nothing in it is refused: a string that lacks what it needs to
/// carry power carries none, and what is wired past a limit is warned of.
#[derive(Debug, Clone, PartialEq)]
pub struct Plant {
    /// The scene's shade casters, in the frame of the modules' places.
    pub occluders: Vec<Occluder>,
    /// The placed modules, which a string names by their place in this list.
    pub modules: Vec<PlantModule>,
    pub optimizers: Vec<PlantOptimizer>,
    pub strings: Vec<PlantString>,
    pub inverters: Vec<PlantInverter>,
    pub micro_inverters: Vec<PlantMicroInverter>,
    pub ac_circuits: Vec<PlantAcCircuit>,
}

/// One placed module.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlantModule {
    pub kind: ModuleType,
    pub plane: Plane,
    /// Without a place nothing shades it.
    pub place: Option<Place>,
}

/// An optimizer on one, two or four placed modules, as its type serves, by their places among
/// the plant's. Its modules sit in one string, or in none.
#[derive(Debug, Clone, PartialEq)]
pub struct PlantOptimizer {
    pub kind: OptimizerType,
    pub modules: Vec<usize>,
}

/// A micro-inverter on one, two or four placed modules, as its type serves, by their places
/// among the plant's, each on its input in order. Its modules are in no string. Its type is its
/// first module's.
#[derive(Debug, Clone, PartialEq)]
pub struct PlantMicroInverter {
    pub kind: MicroInverterType,
    pub modules: Vec<usize>,
}

/// Micro-inverters joined on the AC side, by their places among the plant's. One on no circuit
/// carries no power.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PlantAcCircuit {
    pub micro_inverters: Vec<usize>,
}

/// Modules in series, and the MPPT input they are wired to as far as they name one.
#[derive(Debug, Clone, PartialEq)]
pub struct PlantString {
    pub wiring: Wiring,
    /// Wiring, soiling and mismatch on its current, in %.
    pub loss: f64,
    /// Its inverter's device, and the input from 1. A string on no input carries no power.
    pub device: Option<u32>,
    pub input: Option<u32>,
}

/// A string's modules.
#[derive(Debug, Clone, PartialEq)]
pub enum Wiring {
    /// Placed modules in wiring order, each by its place among the plant's. Its module type is
    /// its first module's: a string holds one type. A place the plant lacks names a module that
    /// lies nowhere: it counts as one of the string's, has no type to judge the string by where
    /// it is the first, and gives no power.
    Placed(Vec<usize>),
    /// Without placed modules: a count of like modules on one plane, as far as they are typed.
    Typed {
        module: Option<ModuleType>,
        count: u16,
        plane: Option<Plane>,
    },
}

/// An inverter: what is known of its limits, and its AC side where it has a type.
#[derive(Debug, Clone, PartialEq)]
pub struct PlantInverter {
    /// What its strings name it by.
    pub device: u32,
    /// An inverter that lists its inputs has those alone; one that lists none takes a string on
    /// any input, uncapped.
    pub limits: InverterLimits,
    pub ac: Option<AcSide>,
}

/// Where a plant leaves a limit of its datasheets; a string by its place in the plant. A warning
/// never refuses: the plant may already exist.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Warning {
    /// Its open-circuit voltage at −10 °C stays below the input's start voltage.
    Start {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its maximum-power voltage at a 70 °C cell lies below the input's window.
    Low {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its maximum-power voltage at −10 °C lies above the input's window.
    High {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its open-circuit voltage at −10 °C exceeds the inverter's maximum DC input voltage.
    Open {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// The input's parallel strings' short-circuit currents sum over its maximum input current.
    Current {
        device: u32,
        input: u32,
        amperes: f64,
        limit: f64,
    },
    /// The input's parallel strings differ in module count (ADR 17).
    Uneven { device: u32, input: u32 },
    /// The string names an input its inverter does not have.
    NoInput { string: usize },
    /// The string is on no input: it names no inverter or no input of one.
    OnNoInput { string: usize },
    /// An optimizer's modules, by its place in the plant: their open-circuit voltage at −10 °C
    /// on one of its inputs exceeds its maximum input voltage.
    OptimizerVoltage {
        optimizer: usize,
        volts: f64,
        limit: f64,
    },
    /// Their short-circuit current exceeds its maximum input current.
    OptimizerCurrent {
        optimizer: usize,
        amperes: f64,
        limit: f64,
    },
    /// Their power at the datasheet's peak exceeds its maximum input power.
    OptimizerPower {
        optimizer: usize,
        watts: f64,
        limit: f64,
    },
    /// A micro-inverter's modules, by its place in the plant: their open-circuit voltage at
    /// −10 °C on one of its inputs exceeds the input's maximum voltage.
    MicroInverterVoltage {
        micro_inverter: usize,
        volts: f64,
        limit: f64,
    },
    /// A module's short-circuit current exceeds its input's maximum current.
    MicroInverterCurrent {
        micro_inverter: usize,
        amperes: f64,
        limit: f64,
    },
    /// Their open-circuit voltage at −10 °C on one input stays below its start voltage.
    MicroInverterStart {
        micro_inverter: usize,
        volts: f64,
        limit: f64,
    },
    /// Their maximum-power voltage at a 70 °C cell on one input lies below its window.
    MicroInverterLow {
        micro_inverter: usize,
        volts: f64,
        limit: f64,
    },
    /// Their maximum-power voltage at −10 °C on one input lies above its window.
    MicroInverterHigh {
        micro_inverter: usize,
        volts: f64,
        limit: f64,
    },
    /// The micro-inverter is on no AC circuit: its power is counted for none.
    MicroInverterOnNoCircuit { micro_inverter: usize },
    /// An AC circuit, by its place in the plant, holds more micro-inverters than the smallest
    /// "most on one circuit" among their types.
    CircuitCount {
        circuit: usize,
        count: u32,
        limit: u32,
    },
}

/// A plant compiled once (ADR 34): its warnings, and its electrical results under any weather.
///
/// It keeps its shading table and sky views between runs (ADR 17), traced and laid again only
/// where what they read changed.
#[derive(Debug)]
pub struct Plan {
    occluders: Vec<Occluder>,
    nodes: Nodes,
    warnings: Vec<Warning>,
    /// Each of the plant's strings' place among the plan's, where it carries power.
    strings: Vec<Option<usize>>,
    /// Each of the plan's inputs: its inverter's place in the plant and its number.
    inputs: Vec<(usize, u32)>,
    /// Each of the plant's micro-inverters' place among the plan's, where it carries power.
    micro_inverters: Vec<Option<usize>>,
    /// How many modules the plant places.
    modules: usize,
    shading: Kept,
}

/// What a plan keeps of its shade: its shading table, and its sky views with the horizon they
/// were laid under.
#[derive(Debug, Default)]
struct Kept {
    table: ShadingTable,
    laid: Option<(Option<Horizon>, Views)>,
    years: KeptYears,
}

impl Kept {
    /// Traces the table again where what shading reads of `nodes` under `occluders` changed,
    /// dropping the views laid over it, and says what it traced: nothing where nothing changed.
    fn trace(&mut self, nodes: &Nodes, occluders: &[Occluder]) -> Option<Retraced> {
        let traced = self.table.refresh_for(nodes, occluders);
        if traced.is_some() {
            self.laid = None;
        }
        traced
    }

    /// The table refreshed and the views laid under `horizon`, each only where what it reads
    /// changed; what the table traced again.
    fn lay(
        &mut self,
        nodes: &Nodes,
        occluders: &[Occluder],
        horizon: Option<&Horizon>,
    ) -> Option<Retraced> {
        let traced = self.trace(nodes, occluders);
        let laid = self
            .laid
            .as_ref()
            .is_some_and(|(under, _)| under.as_ref() == horizon);
        if !laid {
            let views = Views::laid(nodes, &self.table, horizon);
            self.laid = Some((horizon.cloned(), views));
        }
        traced
    }

    /// The views last laid; none before the first.
    fn views(&self) -> Option<&Views> {
        self.laid.as_ref().map(|(_, views)| views)
    }
}

/// What a plant's year's run is given beside its weather, never part of the plant (ADR 17).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct PlantRun {
    /// The far horizon.
    pub horizon: Option<Horizon>,
    /// Of the light reaching the cells, in %.
    pub soiling: Option<f64>,
    /// Each string's cable to its inverter, by the plant's strings in its order; none where
    /// missing.
    pub dc_cables: Vec<Option<Cable>>,
    /// Each inverter's cable to the grid connection, by the plant's inverters in its order; none
    /// where missing.
    pub ac_cables: Vec<Option<AcCable>>,
}

/// A plant's energy over a year's run, in Wh by UTC month, each list in the plant's order as
/// [`Results`] has it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlantYear {
    /// Each string's energy at its inverter, past its DC cable; nothing for one that carries no
    /// power.
    pub strings: Vec<Energy>,
    /// Each MPPT input that carries strings, by its inverter's place in the plant, then its
    /// number.
    pub inputs: Vec<PlantInputYear>,
    pub inverters: Vec<PlantInverterYear>,
    /// Each micro-inverter; nothing, and no chain, for one on no circuit.
    pub micro_inverters: Vec<MicroInverterYear>,
    /// Each AC circuit's AC energy.
    pub ac_circuits: Vec<Energy>,
    /// The plant's loss chain: its inverters' and micro-inverters' added, over the losses all of
    /// them have.
    pub chain: Chain,
    /// Each placed module's chain, in the plant's order: the losses that arise in it, and its
    /// share of those its string, input and inverter or micro-inverter take, so the modules'
    /// add up to their inverters' chains, loss by loss (ADR 37). None for one that carries no
    /// power.
    pub modules: Vec<Option<Chain>>,
    /// Whether this run traced the shading table again: what shading reads of the plant changed
    /// since the plan's table was last traced.
    pub traced: bool,
    /// What this run computed afresh rather than kept from the last (ADR 37).
    pub ran: Recomputed,
}

/// What a year's run computed afresh: each input by its place among [`PlantYear`]'s, each
/// micro-inverter by the plant's, and each module whose shading it traced again by the plant's.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Recomputed {
    pub inputs: Vec<usize>,
    pub micro_inverters: Vec<usize>,
    pub traced: Vec<usize>,
}

/// An MPPT input's energy, past its strings' DC cables.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct PlantInputYear {
    /// Its inverter's place in the plant, and its number from 1.
    pub inverter: usize,
    pub input: u32,
    pub energy: Energy,
}

/// An inverter's energy.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PlantInverterYear {
    /// The sum of its inputs.
    pub dc: Energy,
    /// Past its efficiency curve and its AC rating, and what the rating cut; none without an AC
    /// side.
    pub ac: Option<AcYear>,
    /// From the planes to its DC sum, or with an AC side to what it delivers past its AC cable.
    pub chain: Chain,
}

/// A micro-inverter's energy.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct MicroInverterYear {
    /// The sum of its inputs.
    pub dc: Energy,
    /// Past its efficiency curve and its AC rating, and what the rating cut.
    pub ac: AcYear,
    /// From the planes to its AC output.
    pub chain: Option<Chain>,
}

/// A plant's electrical results under one weather instant.
#[derive(Debug, Clone, PartialEq)]
pub struct Results {
    /// Each string's watts, in the plant's order; nothing for one that carries no power.
    pub strings: Vec<f64>,
    /// Each MPPT input that carries strings, by its inverter's place in the plant, then its
    /// number.
    pub inputs: Vec<InputPower>,
    /// Each inverter, in the plant's order.
    pub inverters: Vec<InverterPower>,
    /// Each micro-inverter, in the plant's order; nothing for one on no circuit.
    pub micro_inverters: Vec<MicroInverterPower>,
    /// Each AC circuit's AC watts, in the plant's order.
    pub ac_circuits: Vec<f64>,
}

/// An MPPT input's operating point.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct InputPower {
    /// Its inverter's place in the plant, and its number from 1.
    pub inverter: usize,
    pub input: u32,
    /// Amperes, volts and watts.
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
}

/// An inverter's watts.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct InverterPower {
    /// The sum of its inputs.
    pub dc: f64,
    /// Past its efficiency curve and its AC rating; none without an AC side.
    pub ac: Option<f64>,
}

/// A micro-inverter's watts.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct MicroInverterPower {
    /// The sum of its inputs.
    pub dc: f64,
    /// Past its efficiency curve and its AC rating.
    pub ac: f64,
}

/// A string as its checks read it: its module type and its count of modules.
type Judged = (Option<ModuleType>, u16);

impl Plan {
    /// Compiles `plant` into its flat plan and runs each kind's checks over it.
    #[must_use]
    pub fn compile(plant: &Plant) -> Self {
        let judged: Vec<Judged> = plant.strings.iter().map(|s| judged(plant, s)).collect();
        let mut strings = vec![None; plant.strings.len()];
        let mut inputs = Vec::new();
        let mut build = Builder::default();
        // Each string that carries power, in the plan's order: an inverter's inputs by number.
        let mut order = 0..;
        for (at, (inverter, carried)) in carried(plant).into_iter().enumerate() {
            let count = carried.len();
            for (input, on) in carried {
                let noted = (&mut strings[..], &mut order);
                add_input(&mut build, plant, (inverter, input), &on, noted);
                inputs.push((at, input));
            }
            build.inverter(inverter.ac, count);
        }
        let micro_inverters = add_circuits(&mut build, plant);
        Self {
            occluders: plant.occluders.clone(),
            nodes: build.finish(),
            warnings: warnings(plant, &judged),
            strings,
            inputs,
            micro_inverters,
            modules: plant.modules.len(),
            shading: Kept::default(),
        }
    }

    /// `plant` compiled, keeping this plan's shading table and sky views: its next run traces
    /// and lays them again only where what they read of `plant` changed (ADR 17).
    #[must_use]
    pub fn recompile(self, plant: &Plant) -> Self {
        Self {
            shading: self.shading,
            ..Self::compile(plant)
        }
    }

    /// The shading table as the browser keeps it between sessions (ADR 37, #999).
    #[must_use]
    pub fn kept_table(&self) -> Vec<u8> {
        self.shading.table.export()
    }

    /// One share of the shading table of the plant as it stands (ADR 37, #1009): its rows at
    /// the share's nodes, off the table this plan keeps where that was traced from the plant,
    /// and traced otherwise, keeping what the kept table holds alike. The plan's own table stays
    /// as it was: the shares together are handed back through [`Self::keep`]. None once the
    /// share traced more than `at_most` cells.
    #[must_use]
    pub fn trace_part(&self, share: Share, at_most: usize) -> Option<TablePart> {
        self.shading
            .table
            .part(&self.nodes, &self.occluders, share, at_most)
    }

    /// Each unit's year of the last runs, as the browser keeps them between sessions.
    #[must_use]
    pub fn kept_years(&self) -> Vec<u8> {
        self.shading.years.export()
    }

    /// Takes a table and years another plan of the same build kept, in place of its own: the
    /// table only where it was traced from what shading reads of this plan, so a run then traces
    /// nothing, and the years only where they read back. Whether it took both.
    pub fn keep(&mut self, table: &[u8], years: &[u8]) -> bool {
        let years = KeptYears::import(years);
        let table = ShadingTable::import(&self.nodes, &self.occluders, table);
        let both = table.is_some() && years.is_some();
        if let Some(table) = table {
            self.shading.table = table;
            self.shading.laid = None;
        }
        if let Some(years) = years {
            self.shading.years = years;
        }
        both
    }

    /// Where the plant leaves a limit: each string's own in the plant's order, then each
    /// input's by device and input, then each optimizer's, each micro-inverter's and each AC
    /// circuit's in the plant's order.
    #[must_use]
    pub fn warnings(&self) -> &[Warning] {
        &self.warnings
    }

    /// The plant's electrical results at `location` under `weather` and the horizon profile,
    /// if any: its sky views laid and its shade read off its kept table as a year's run reads
    /// them. Where it stands is no part of a plant: a scene does not know it.
    pub fn at(
        &mut self,
        location: Location,
        weather: &Weather,
        horizon: Option<&Horizon>,
    ) -> Results {
        self.shading.lay(&self.nodes, &self.occluders, horizon);
        let sky = sky(location, weather);
        let looked = self
            .shading
            .table
            .shade(&self.nodes, &self.occluders, sky.sun);
        self.under(&sky, looked.shade(), horizon)
    }

    /// The same with the beam's shade traced at the sun itself, as the solar forecast reads each
    /// target (ADR 17): only its sky views come off the kept table.
    pub fn traced_at(
        &mut self,
        location: Location,
        weather: &Weather,
        horizon: Option<&Horizon>,
    ) -> Results {
        self.shading.lay(&self.nodes, &self.occluders, horizon);
        let sky = sky(location, weather);
        let casters = Casters::under(sky.sun, &self.occluders);
        self.under(&sky, Shade::Traced(&casters), horizon)
    }

    /// The shading table as last traced.
    #[cfg(test)]
    pub(crate) const fn table(&self) -> &ShadingTable {
        &self.shading.table
    }

    /// Its compiled nodes.
    #[cfg(test)]
    pub(crate) const fn nodes(&self) -> &Nodes {
        &self.nodes
    }

    /// The results under `sky` with the beam traced at its sun and the whole sky open: no sky
    /// view, no horizon. What a test proves the physics against pvlib's instant by.
    #[cfg(test)]
    pub(crate) fn traced_open(&self, sky: &Sky) -> Results {
        let casters = Casters::under(sky.sun, &self.occluders);
        let rays = Rays {
            shade: Shade::Traced(&casters),
            open: Open::SKY,
        };
        self.in_plant_order_at(self.nodes.step(sky, rays, None))
    }

    /// Its results under `sky`, its beam shaded as `shade` says and its sky views as laid.
    fn under(&self, sky: &Sky, shade: Shade, horizon: Option<&Horizon>) -> Results {
        let views = self.shading.views();
        let rays = Rays {
            shade,
            open: views.map_or(Open::SKY, |views| views.open(horizon, sky.sun)),
        };
        let step = self.nodes.step(sky, rays, None);
        self.in_plant_order_at(step)
    }

    /// A step flat in plan order as the plant orders it.
    fn in_plant_order_at(&self, step: crate::plan::Step) -> Results {
        let watts = |slot: usize| step.strings.get(slot).copied();
        Results {
            strings: self
                .strings
                .iter()
                .map(|slot| slot.and_then(watts).unwrap_or(0.0))
                .collect(),
            inputs: self
                .inputs
                .iter()
                .zip(&step.inputs)
                .map(|(&(inverter, input), tracked)| InputPower {
                    inverter,
                    input,
                    current: tracked.current,
                    voltage: tracked.voltage,
                    power: tracked.power,
                })
                .collect(),
            inverters: self
                .nodes
                .inverters()
                .zip(&step.inverters)
                .map(|((inverter, _), &dc)| InverterPower {
                    dc,
                    ac: inverter.ac.map(|side| side.output(dc).0),
                })
                .collect(),
            micro_inverters: self
                .micro_inverters
                .iter()
                .map(|slot| {
                    let watts = slot.and_then(|slot| step.micro_inverters.get(slot));
                    watts.map_or_else(MicroInverterPower::default, |&(dc, ac)| {
                        MicroInverterPower { dc, ac }
                    })
                })
                .collect(),
            ac_circuits: step.ac_circuits,
        }
    }

    /// The plant's year's run at `location` over `weather` at `step` seconds, under what `run`
    /// gives it (ADR 17): each sample's power held for the step and counted in the UTC month of
    /// its instant, its shade read off the kept table and its sky views laid under the run's
    /// horizon.
    pub fn year(
        &mut self,
        location: Location,
        run: &PlantRun,
        weather: &[Weather],
        step: i64,
    ) -> PlantYear {
        let traced = self
            .shading
            .lay(&self.nodes, &self.occluders, run.horizon.as_ref());
        let mut dc_cables = vec![None; self.nodes.strings().count()];
        for (slot, cable) in self.strings.iter().zip(&run.dc_cables) {
            if let Some(at) = slot.and_then(|slot| dc_cables.get_mut(slot)) {
                *at = *cable;
            }
        }
        let inputs = RunInputs {
            horizon: run.horizon.as_ref(),
            soiling: run.soiling,
            dc_cables,
            ac_cables: run.ac_cables.clone(),
        };
        let open = Views::open_sky();
        let Kept { table, laid, years } = &mut self.shading;
        let views = laid.as_ref().map_or(&open, |(_, views)| views);
        let shaded = Shaded {
            plan: &self.nodes,
            occluders: &self.occluders,
            table,
            views,
        };
        let shading = Shading {
            table,
            views,
            occluders: &self.occluders,
        };
        let alike = run_key(location, (weather, step), run.horizon.as_ref(), run.soiling);
        let (mut computed, mut kept) = (Vec::new(), Vec::new());
        let mut year_of = |unit: &Unit, lit: &[Lit], given: Given| {
            let key = unit_key(&self.nodes, unit, &shading);
            let year = years.get(alike, key).unwrap_or_else(|| {
                computed.push(unit.kind);
                Arc::new(UnitYear::of(&shaded, unit, lit, given))
            });
            kept.push((key, Arc::clone(&year)));
            year
        };
        let ran = year::run(&shaded, (location, weather, step), &inputs, &mut year_of);
        years.keep(alike, kept);
        let mut computed = self.ran(&computed);
        computed.traced = self.in_plant_modules(traced.as_ref());
        PlantYear {
            ran: computed,
            ..self.in_plant_order(ran, traced.is_some())
        }
    }

    /// The modules `retraced`, as the plant places them.
    fn in_plant_modules(&self, retraced: Option<&Retraced>) -> Vec<usize> {
        let placed = self.nodes.placed();
        let modules = retraced.map_or(&[][..], |retraced| &retraced.modules);
        modules
            .iter()
            .filter_map(|&k| placed.get(k).copied().flatten())
            .collect()
    }

    /// The units computed afresh, `kinds`, as the plant places them.
    fn ran(&self, kinds: &[UnitKind]) -> Recomputed {
        let mut ran = Recomputed::default();
        for kind in kinds {
            match *kind {
                UnitKind::Input(input) => ran.inputs.push(input),
                UnitKind::MicroInverter(slot) => {
                    let at = self.micro_inverters.iter().position(|s| *s == Some(slot));
                    ran.micro_inverters.extend(at);
                }
            }
        }
        ran
    }

    /// A run flat in plan order as the plant orders it.
    fn in_plant_order(&self, mut ran: Run, traced: bool) -> PlantYear {
        let modules = self.modules_in_plant_order(std::mem::take(&mut ran.modules.chains));
        let of_string = |slot: &Option<usize>| {
            slot.and_then(|slot| ran.strings.get(slot).copied())
                .unwrap_or_default()
        };
        let inverters: Vec<PlantInverterYear> = ran
            .inverters
            .into_iter()
            .map(|inverter| PlantInverterYear {
                dc: inverter.dc,
                ac: inverter.ac,
                chain: inverter.chain,
            })
            .collect();
        let micro_inverters = self.micro_inverters_in_plant_order(ran.micro_inverters);
        let chains = inverters.iter().map(|inverter| &inverter.chain).chain(
            micro_inverters
                .iter()
                .filter_map(|micro| micro.chain.as_ref()),
        );
        PlantYear {
            strings: self.strings.iter().map(of_string).collect(),
            inputs: self
                .inputs
                .iter()
                .zip(&ran.inputs)
                .map(|(&(inverter, input), (energy, _))| PlantInputYear {
                    inverter,
                    input,
                    energy: *energy,
                })
                .collect(),
            chain: Chain::sum(chains),
            inverters,
            micro_inverters,
            ac_circuits: ran.ac_circuits,
            modules,
            traced,
            ran: Recomputed::default(),
        }
    }

    /// Each micro-inverter's year, in plan order, by the plant's; nothing for one the plan lacks.
    fn micro_inverters_in_plant_order(&self, ran: Vec<year::Micro>) -> Vec<MicroInverterYear> {
        let mut micro: Vec<_> = ran.into_iter().map(Some).collect();
        self.micro_inverters
            .iter()
            .map(|slot| {
                let ran = slot.and_then(|slot| micro.get_mut(slot)?.take());
                ran.map_or_else(MicroInverterYear::default, |ran| MicroInverterYear {
                    dc: ran.dc,
                    ac: ran.ac,
                    chain: Some(ran.chain),
                })
            })
            .collect()
    }

    /// Each module's chain, in plan order, by the plant's placed modules; none for one the plan
    /// lacks.
    fn modules_in_plant_order(&self, chains: Vec<Chain>) -> Vec<Option<Chain>> {
        let mut modules = vec![None; self.modules];
        for (chain, placed) in chains.into_iter().zip(self.nodes.placed()) {
            if let Some(slot) = placed.and_then(|at| modules.get_mut(at)) {
                *slot = Some(chain);
            }
        }
        modules
    }

    /// Traces its shading table again where what shading reads of the plant changed since it
    /// was traced (ADR 17), and says whether it did.
    pub fn trace(&mut self) -> bool {
        self.shading.trace(&self.nodes, &self.occluders).is_some()
    }

    /// How much of each substring lies in beam shade under `sun`, of 1, traced at the sun: by the
    /// plant's strings in its order, a string's modules as the plan holds them (as wired, an
    /// optimizer's together where its first stands), a module's substrings in theirs. Nothing
    /// for a string that carries no power.
    #[must_use]
    pub fn beam_shade(&self, sun: Sun) -> Vec<Vec<f64>> {
        let covered = shading::traced(&self.nodes, &self.occluders, sun);
        let shares: Vec<f64> = covered
            .into_iter()
            .map(|covered| f64::from(covered) / f64::from(WHOLE))
            .collect();
        self.by_string(&shares)
    }

    /// Each substring's view of the sky (ADR 17) under the horizon profile, its table traced
    /// first where it must be: by the plant's strings, as [`Self::beam_shade`] has them.
    pub fn sky_views(&mut self, horizon: Option<&Horizon>) -> Vec<Vec<f64>> {
        self.shading.lay(&self.nodes, &self.occluders, horizon);
        let views = self.shading.views().map_or(&[][..], Views::all);
        self.by_string(views)
    }

    /// `substrings`, the plan's in its order, by the plant's strings in its order.
    fn by_string(&self, substrings: &[f64]) -> Vec<Vec<f64>> {
        let starts = self.nodes.string_starts();
        let of = |slot: usize| {
            let (from, to) = (*starts.get(slot)?, *starts.get(slot + 1)?);
            substrings.get(from..to)
        };
        self.strings
            .iter()
            .map(|slot| slot.and_then(of).map_or_else(Vec::new, <[f64]>::to_vec))
            .collect()
    }
}

/// `string`'s module type and count of modules, as its checks read them.
fn judged(plant: &Plant, string: &PlantString) -> Judged {
    match &string.wiring {
        Wiring::Placed(modules) => {
            let first = modules.first().and_then(|&at| plant.modules.get(at));
            let count = u16::try_from(modules.len()).unwrap_or(u16::MAX);
            (first.map(|module| module.kind), count)
        }
        Wiring::Typed { module, count, .. } => (*module, *count),
    }
}

/// What an inverter's limits say of one of its inputs.
#[derive(Debug, Clone, Copy, PartialEq)]
enum Listed {
    /// The inverter lists no inputs: any is taken, uncapped.
    Unlisted,
    /// It lists its inputs and has no such one.
    Lacking,
    Has(MpptLimits),
}

impl Listed {
    fn of(limits: &InverterLimits, input: u32) -> Self {
        let Some(inputs) = limits.inputs.as_ref() else {
            return Self::Unlisted;
        };
        // Inputs count from 1: input 0 is none of them.
        let at = usize::try_from(input).ok().and_then(|at| at.checked_sub(1));
        at.and_then(|at| inputs.get(at))
            .map_or(Self::Lacking, |limits| Self::Has(*limits))
    }
}

/// The plant's inverters by the device its strings name them by; the first of a device counts.
fn by_device(plant: &Plant) -> BTreeMap<u32, (usize, &PlantInverter)> {
    let mut found = BTreeMap::new();
    for (at, inverter) in plant.inverters.iter().enumerate() {
        found.entry(inverter.device).or_insert((at, inverter));
    }
    found
}

/// Each kind's checks over `plant`, its strings as `judged`: each string's own first in the
/// plant's order, then each input's by device and input. A string on an inverter the plant
/// knows no limits of, or with no module type, warns nothing.
fn warnings(plant: &Plant, judged: &[Judged]) -> Vec<Warning> {
    let inverters = by_device(plant);
    let limits = |device: u32| inverters.get(&device).map(|(_, inverter)| &inverter.limits);
    let own = plant.strings.iter().zip(judged).enumerate().flat_map(
        |(string, (wired, (module, modules)))| {
            let (Some(device), Some(input)) = (wired.device, wired.input) else {
                return vec![Warning::OnNoInput { string }];
            };
            let Some(module) = module.as_ref() else {
                return Vec::new();
            };
            let known = limits(device);
            let listed = known.map_or(Listed::Unlisted, |limits| Listed::of(limits, input));
            let mut found = match listed {
                Listed::Unlisted => Vec::new(),
                Listed::Lacking => vec![Warning::NoInput { string }],
                Listed::Has(_) if *modules == 0 => Vec::new(),
                Listed::Has(found) => Mppt::check(string, (module, *modules), &found),
            };
            let maximum = known.and_then(|limits| limits.max_input_voltage);
            found.extend(maximum.and_then(|limit| Str::check(string, module, *modules, limit)));
            found
        },
    );
    let mut parallel: BTreeMap<(u32, u32), Vec<(&ModuleType, u16)>> = BTreeMap::new();
    for (wired, (module, modules)) in plant.strings.iter().zip(judged) {
        if let (Some(device), Some(input), Some(module)) = (wired.device, wired.input, module)
            && *modules > 0
        {
            parallel
                .entry((device, input))
                .or_default()
                .push((module, *modules));
        }
    }
    let together = parallel.iter().flat_map(|(&(device, input), on)| {
        let listed = limits(device).map_or(Listed::Unlisted, |limits| Listed::of(limits, input));
        match listed {
            Listed::Has(found) => Mppt::check_shared((device, input), on, &found),
            Listed::Unlisted | Listed::Lacking => Vec::new(),
        }
    });
    own.chain(together)
        .chain(optimized(plant))
        .chain(micro_inverted(plant))
        .chain(circuited(plant))
        .collect()
}

/// Each micro-inverter's checks over `plant`, in its order, by its first module's type: its
/// inputs' limits, then whether it is on a circuit.
fn micro_inverted(plant: &Plant) -> impl Iterator<Item = Warning> + '_ {
    plant
        .micro_inverters
        .iter()
        .enumerate()
        .flat_map(|(at, micro)| {
            let modules: Vec<&PlantModule> = micro
                .modules
                .iter()
                .filter_map(|&m| plant.modules.get(m))
                .collect();
            let count = u16::try_from(modules.len()).unwrap_or(u16::MAX);
            let mut found = modules.first().map_or_else(Vec::new, |first| {
                MicroInverter::check(at, (&first.kind, count), &micro.kind)
            });
            let circuited = plant
                .ac_circuits
                .iter()
                .any(|circuit| circuit.micro_inverters.contains(&at));
            if !circuited {
                found.push(Warning::MicroInverterOnNoCircuit { micro_inverter: at });
            }
            found
        })
}

/// Each AC circuit's count over `plant`, in its order: more micro-inverters than the smallest
/// "most on one circuit" among their types.
fn circuited(plant: &Plant) -> impl Iterator<Item = Warning> + '_ {
    plant
        .ac_circuits
        .iter()
        .enumerate()
        .filter_map(|(circuit, held)| {
            let micro = held
                .micro_inverters
                .iter()
                .filter_map(|&at| plant.micro_inverters.get(at));
            let count = u32::try_from(micro.clone().count()).unwrap_or(u32::MAX);
            let limit = micro.map(|micro| micro.kind.max_on_circuit).min()?;
            (count > limit).then_some(Warning::CircuitCount {
                circuit,
                count,
                limit,
            })
        })
}

/// The plant's AC circuits in its order, each with its micro-inverters and their modules, as
/// nodes: each micro-inverter's place among the plan's, by its place in the plant, where it is
/// on a circuit and has modules the plant holds.
fn add_circuits(build: &mut Builder, plant: &Plant) -> Vec<Option<usize>> {
    let mut slots = vec![None; plant.micro_inverters.len()];
    let mut order = 0..;
    for circuit in &plant.ac_circuits {
        let mut count = 0;
        for &at in &circuit.micro_inverters {
            let Some(micro) = plant.micro_inverters.get(at) else {
                continue;
            };
            let modules: Vec<&PlantModule> = micro
                .modules
                .iter()
                .filter_map(|&m| plant.modules.get(m))
                .collect();
            let Some(first) = modules.first() else {
                continue;
            };
            let kind = build.kind(&first.kind);
            for (&at, module) in micro.modules.iter().zip(&modules) {
                build.module(kind, (module.plane, module.place), 1);
                build.placed(at);
            }
            build.micro_inverter(MicroInverter::of(kind, &micro.kind, modules.len()));
            if let (Some(slot), Some(next)) = (slots.get_mut(at), order.next()) {
                slot.get_or_insert(next);
            }
            count += 1;
        }
        build.ac_circuit(count);
    }
    slots
}

/// Each optimizer's checks over `plant`, in its order, by its first module's type.
fn optimized(plant: &Plant) -> impl Iterator<Item = Warning> + '_ {
    plant
        .optimizers
        .iter()
        .enumerate()
        .flat_map(|(at, optimizer)| {
            let modules = optimizer
                .modules
                .iter()
                .filter_map(|&m| plant.modules.get(m));
            let modules: Vec<&PlantModule> = modules.collect();
            let count = u16::try_from(modules.len()).unwrap_or(u16::MAX);
            modules.first().map_or_else(Vec::new, |first| {
                Optimizer::check(at, (&first.kind, count), &optimizer.kind)
            })
        })
}

/// The strings that carry power, by the plant's inverters in its order and each one's inputs
/// by number: those on an input their inverter has, in the plant's order.
fn carried(plant: &Plant) -> Vec<(&PlantInverter, BTreeMap<u32, Vec<usize>>)> {
    let inverters = by_device(plant);
    let mut carried: Vec<_> = plant
        .inverters
        .iter()
        .map(|inverter| (inverter, BTreeMap::<u32, Vec<usize>>::new()))
        .collect();
    for (string, wired) in plant.strings.iter().enumerate() {
        let (Some(device), Some(input)) = (wired.device, wired.input) else {
            continue;
        };
        let Some(&(at, inverter)) = inverters.get(&device) else {
            continue;
        };
        let lacking = input == 0 || Listed::of(&inverter.limits, input) == Listed::Lacking;
        if let (false, Some((_, inputs))) = (lacking, carried.get_mut(at)) {
            inputs.entry(input).or_default().push(string);
        }
    }
    carried
}

/// Input `input` of `inverter` with the plant's strings `on` it, as nodes, each noted in
/// `strings` as the next of the plan's `order`.
fn add_input(
    build: &mut Builder,
    plant: &Plant,
    (inverter, input): (&PlantInverter, u32),
    on: &[usize],
    (strings, order): (&mut [Option<usize>], &mut std::ops::RangeFrom<usize>),
) {
    for (wired, slot) in on.iter().zip(order) {
        add_string(build, plant, *wired, (&mut *strings, slot));
    }
    let limits = match Listed::of(&inverter.limits, input) {
        Listed::Has(limits) => Some(limits),
        Listed::Unlisted | Listed::Lacking => None,
    };
    build.mppt(limits, on.len());
}

/// The plant's `wired`th string and its modules, as nodes, noted in `strings` as the plan's
/// `slot`th: one without its type, its plane or its modules is a string of none.
fn add_string(
    build: &mut Builder,
    plant: &Plant,
    wired: usize,
    (strings, slot): (&mut [Option<usize>], usize),
) {
    let Some(string) = plant.strings.get(wired) else {
        return;
    };
    let (kind, modules) = match &string.wiring {
        Wiring::Placed(named) => add_placed(build, plant, named),
        Wiring::Typed {
            module: Some(module),
            count,
            plane: Some(on),
        } if *count > 0 => {
            let kind = build.kind(module);
            build.module(kind, (*on, None), u32::from(*count));
            (Some(kind), 1)
        }
        Wiring::Typed { .. } => (None, 0),
    };
    build.string(kind, string.loss, modules);
    if let Some(carried) = strings.get_mut(wired) {
        *carried = Some(slot);
    }
}

/// The placed modules `named`, in wiring order, as nodes of their first one's type: each
/// optimizer's modules in the string together where its first stands, behind it. Its type, and
/// how many nodes its string takes.
fn add_placed(build: &mut Builder, plant: &Plant, named: &[usize]) -> (Option<usize>, usize) {
    let placed = named
        .iter()
        .filter_map(|&at| Some((at, plant.modules.get(at)?)));
    let placed: Vec<(usize, &PlantModule)> = placed.collect();
    let Some(kind) = placed.first().map(|(_, first)| build.kind(&first.kind)) else {
        return (None, 0);
    };
    let node = |build: &mut Builder, (at, module): (usize, &PlantModule)| {
        build.module(kind, (module.plane, module.place), 1);
        build.placed(at);
    };
    let mut behind = Vec::new();
    let mut units = 0;
    for &(at, module) in &placed {
        let optimizer = plant
            .optimizers
            .iter()
            .position(|o| o.modules.contains(&at));
        match optimizer.and_then(|o| Some((o, plant.optimizers.get(o)?))) {
            None => node(build, (at, module)),
            Some((o, _)) if behind.contains(&o) => continue,
            Some((o, optimizer)) => {
                behind.push(o);
                let own = optimizer.modules.iter().filter(|at| named.contains(at));
                let own: Vec<(usize, &PlantModule)> = own
                    .filter_map(|&at| Some((at, plant.modules.get(at)?)))
                    .collect();
                for &placed in &own {
                    node(build, placed);
                }
                build.optimizer(kind, Converter::of(&optimizer.kind), own.len());
            }
        }
        units += 1;
    }
    (Some(kind), units)
}
