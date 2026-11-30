//! A plant of primitives (ADR 34): modules, strings and inverters as plain data, joined by
//! naming each other. `Plan::compile` is the one call that takes it: the plan it returns holds
//! the plant's warnings and answers its electrical results under any weather.

use std::collections::BTreeMap;

use crate::estimate::sky;
use crate::module::{Open, Rays, Shade};
use crate::mppt::Mppt;
use crate::optimizer::{Converter, Optimizer};
use crate::plan::{Builder, Nodes};
use crate::shade::Casters;
use crate::string::Str;
use crate::{
    AcSide, InverterLimits, Location, ModuleType, MpptLimits, Occluder, OptimizerType, Place,
    Plane, Weather,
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
}

/// A plant compiled once (ADR 34): its warnings, and its electrical results under any weather.
#[derive(Debug)]
pub struct Plan {
    occluders: Vec<Occluder>,
    nodes: Nodes,
    warnings: Vec<Warning>,
    /// Each of the plant's strings' place among the plan's, where it carries power.
    strings: Vec<Option<usize>>,
    /// Each of the plan's inputs: its inverter's place in the plant and its number.
    inputs: Vec<(usize, u32)>,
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
        Self {
            occluders: plant.occluders.clone(),
            nodes: build.finish(),
            warnings: warnings(plant, &judged),
            strings,
            inputs,
        }
    }

    /// Where the plant leaves a limit: each string's own in the plant's order, then each
    /// input's by device and input, then each optimizer's in the plant's order.
    #[must_use]
    pub fn warnings(&self) -> &[Warning] {
        &self.warnings
    }

    /// The plant's electrical results at `location` under `weather`, its shade traced at the
    /// sun. Where it stands is no part of a plant: a scene does not know it.
    #[must_use]
    pub fn at(&self, location: Location, weather: &Weather) -> Results {
        let sky = sky(location, weather);
        let casters = Casters::under(sky.sun, &self.occluders);
        let rays = Rays {
            shade: Shade::Traced(&casters),
            open: Open::SKY,
        };
        let step = self.nodes.step(&sky, rays, None);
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
        }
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
    own.chain(together).chain(optimized(plant)).collect()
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
    let node = |build: &mut Builder, module: &PlantModule| {
        build.module(kind, (module.plane, module.place), 1);
    };
    let mut behind = Vec::new();
    let mut units = 0;
    for &(at, module) in &placed {
        let optimizer = plant
            .optimizers
            .iter()
            .position(|o| o.modules.contains(&at));
        match optimizer.and_then(|o| Some((o, plant.optimizers.get(o)?))) {
            None => node(build, module),
            Some((o, _)) if behind.contains(&o) => continue,
            Some((o, optimizer)) => {
                behind.push(o);
                let own = optimizer.modules.iter().filter(|at| named.contains(at));
                let own: Vec<&PlantModule> = own.filter_map(|&at| plant.modules.get(at)).collect();
                for module in &own {
                    node(build, module);
                }
                build.optimizer(kind, Converter::of(&optimizer.kind), own.len());
            }
        }
        units += 1;
    }
    (Some(kind), units)
}
