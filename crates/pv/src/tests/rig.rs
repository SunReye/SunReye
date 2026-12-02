//! A plant as the tests write it: inverters of inputs of strings of modules, nested as the
//! physics tests think of them, compiled to the plant the model takes (ADR 34). Nothing but tests
//! reads it; the nested results are the plant's results read back in that nesting.

use crate::{
    AcCable, AcSide, AcYear, Cable, Chain, Energy, Horizon, InverterLimits, Location, ModuleType,
    MpptLimits, Occluder, OptimizerType, Place, Plan, Plane, Plant, PlantInverter, PlantModule,
    PlantOptimizer, PlantRun, PlantString, Sky, Weather, Wiring,
};

/// One module of a string.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RigModule {
    pub plane: Plane,
    /// Without a place nothing shades it.
    pub place: Option<Place>,
}

/// An optimizer of a string and the modules of it it serves, by their place in the string.
#[derive(Debug, Clone, PartialEq)]
pub struct RigOptimizer {
    pub kind: OptimizerType,
    pub modules: Vec<usize>,
}

/// Modules of one type in series.
#[derive(Debug, Clone, PartialEq)]
pub struct RigString {
    pub module: ModuleType,
    pub modules: Vec<RigModule>,
    pub optimizers: Vec<RigOptimizer>,
    pub loss: f64,
}

impl RigString {
    /// Every module on one plane, unplaced, without optimizers.
    pub fn on_one_plane(module: ModuleType, plane: Plane, modules: u16, loss: f64) -> Self {
        Self {
            module,
            modules: (0..modules)
                .map(|_| RigModule { plane, place: None })
                .collect(),
            optimizers: Vec::new(),
            loss,
        }
    }
}

/// One MPPT input and its strings in parallel.
#[derive(Debug, Clone, PartialEq)]
pub struct RigInput {
    pub limits: Option<MpptLimits>,
    pub strings: Vec<RigString>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct RigInverter {
    pub inputs: Vec<RigInput>,
    pub ac: Option<AcSide>,
}

/// A plant's wiring: inverters, their MPPT inputs and the strings in parallel on each.
#[derive(Debug, Clone, PartialEq)]
pub struct Rig {
    pub location: Location,
    pub inverters: Vec<RigInverter>,
    pub occluders: Vec<Occluder>,
}

impl Rig {
    /// The plant: inverter `i` is device `i + 1`, its inputs numbered from 1, strings in the
    /// rig's order.
    pub fn plant(&self) -> Plant {
        let mut plant = Plant {
            occluders: self.occluders.clone(),
            modules: Vec::new(),
            optimizers: Vec::new(),
            strings: Vec::new(),
            inverters: Vec::new(),
            micro_inverters: Vec::new(),
            ac_circuits: Vec::new(),
        };
        for (at, inverter) in self.inverters.iter().enumerate() {
            let device = u32::try_from(at + 1).unwrap();
            plant.inverters.push(PlantInverter {
                device,
                limits: InverterLimits {
                    max_input_voltage: None,
                    inputs: listed(inverter),
                },
                ac: inverter.ac,
            });
            let wired = inverter
                .inputs
                .iter()
                .enumerate()
                .flat_map(|(number, input)| {
                    let on = (device, u32::try_from(number + 1).unwrap());
                    input.strings.iter().map(move |string| (string, on))
                });
            for (string, on) in wired {
                add_string(&mut plant, string, on);
            }
        }
        plant
    }
}

/// An inverter's inputs' limits as the plant lists them: none where no input has any; an input
/// with none beside one with some is limited by nothing.
fn listed(inverter: &RigInverter) -> Option<Vec<MpptLimits>> {
    let unlimited = MpptLimits {
        max_current: f64::INFINITY,
        min_voltage: 0.0,
        max_voltage: f64::INFINITY,
        start_voltage: 0.0,
    };
    inverter
        .inputs
        .iter()
        .any(|input| input.limits.is_some())
        .then(|| {
            inverter
                .inputs
                .iter()
                .map(|input| input.limits.unwrap_or(unlimited))
                .collect()
        })
}

/// `string` as the plant's modules, optimizers and string, on `(device, input)`.
fn add_string(plant: &mut Plant, string: &RigString, (device, input): (u32, u32)) {
    let first = plant.modules.len();
    plant
        .modules
        .extend(string.modules.iter().map(|module| PlantModule {
            kind: string.module,
            plane: module.plane,
            place: module.place,
        }));
    plant
        .optimizers
        .extend(string.optimizers.iter().map(|optimizer| PlantOptimizer {
            kind: optimizer.kind.clone(),
            modules: optimizer.modules.iter().map(|m| first + m).collect(),
        }));
    plant.strings.push(PlantString {
        wiring: Wiring::Placed((first..plant.modules.len()).collect()),
        loss: string.loss,
        device: Some(device),
        input: Some(input),
    });
}

/// An MPPT input's operating point and each string's share of its power, in watts.
#[derive(Debug, Clone, PartialEq)]
pub struct InputEstimate {
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
    pub strings: Vec<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InverterEstimate {
    /// Watts, the sum of its inputs: the DC side.
    pub power: f64,
    pub inputs: Vec<InputEstimate>,
}

/// A rig's output at one instant, in the rig's order.
#[derive(Debug, Clone, PartialEq)]
pub struct Estimate {
    pub inverters: Vec<InverterEstimate>,
}

/// An MPPT input's operating point under `sky`: its sun as given, its sky open (the physics
/// against pvlib's instant).
pub fn input_output(input: &RigInput, sky: &Sky, occluders: &[Occluder]) -> InputEstimate {
    let rig = Rig {
        location: Location {
            latitude: 0.0,
            longitude: 0.0,
        },
        inverters: vec![RigInverter {
            inputs: vec![input.clone()],
            ac: None,
        }],
        occluders: occluders.to_vec(),
    };

    nested(&rig, &plan(&rig).traced_open(sky))
        .inverters
        .remove(0)
        .inputs
        .remove(0)
}

/// `rig`'s estimate under `weather` with its sky open: what the shade of the beam does alone.
pub fn estimate(rig: &Rig, weather: &Weather) -> Estimate {
    let sky = crate::estimate::sky(rig.location, weather);

    nested(rig, &plan(rig).traced_open(&sky))
}

/// The plan of `rig`.
pub fn plan(rig: &Rig) -> Plan {
    Plan::compile(&rig.plant())
}

/// `rig`'s estimate under `weather`, its beam traced at the sun, its sky closed by the scene and
/// by `horizon` if any.
pub fn estimate_under(rig: &Rig, horizon: Option<&Horizon>, weather: &Weather) -> Estimate {
    let mut plan = plan(rig);
    estimate_of(rig, &mut plan, horizon, weather)
}

/// The same of a `plan` compiled from `rig`, which a caller holding one reads many instants by.
pub fn estimate_of(
    rig: &Rig,
    plan: &mut Plan,
    horizon: Option<&Horizon>,
    weather: &Weather,
) -> Estimate {
    nested(rig, &plan.traced_at(rig.location, weather, horizon))
}

/// `results` read back in `rig`'s nesting.
fn nested(rig: &Rig, results: &crate::Results) -> Estimate {
    let mut strings = results.strings.iter();
    let mut estimate = Estimate {
        inverters: Vec::new(),
    };
    for (at, inverter) in rig.inverters.iter().enumerate() {
        let mut inputs = Vec::new();
        for (number, input) in inverter.inputs.iter().enumerate() {
            let own: Vec<f64> = strings
                .by_ref()
                .take(input.strings.len())
                .copied()
                .collect();
            let found = results
                .inputs
                .iter()
                .find(|found| found.inverter == at && found.input as usize == number + 1);
            inputs.push(InputEstimate {
                current: found.map_or(0.0, |found| found.current),
                voltage: found.map_or(0.0, |found| found.voltage),
                power: found.map_or(0.0, |found| found.power),
                strings: own,
            });
        }
        estimate.inverters.push(InverterEstimate {
            power: results.inverters[at].dc,
            inputs,
        });
    }
    estimate
}

/// What a run is given beside its rig and weather.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Run {
    pub horizon: Option<Horizon>,
    pub soiling: Option<f64>,
    pub dc_cables: Vec<Option<Cable>>,
    pub ac_cables: Vec<Option<AcCable>>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InputYear {
    pub energy: Energy,
    pub strings: Vec<Energy>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InverterYear {
    pub dc: Energy,
    pub ac: Option<AcYear>,
    pub inputs: Vec<InputYear>,
    pub chain: Chain,
}

/// A rig's energy over a run, in the rig's order.
#[derive(Debug, Clone, PartialEq)]
pub struct Year {
    pub inverters: Vec<InverterYear>,
    pub traced: bool,
}

impl Year {
    /// The plant's loss chain: its inverters' added, over the losses all of them have.
    pub fn chain(&self) -> Chain {
        Chain::sum(self.inverters.iter().map(|inverter| &inverter.chain))
    }
}

/// `rig`'s energy over `weather` at `step` seconds, under `run`, by `plan`, which keeps its
/// shading table between calls.
pub fn year_by(rig: &Rig, plan: &mut Plan, run: &Run, weather: &[Weather], step: i64) -> Year {
    let ran = plan.year(
        rig.location,
        &PlantRun {
            horizon: run.horizon.clone(),
            soiling: run.soiling,
            dc_cables: run.dc_cables.clone(),
            ac_cables: run.ac_cables.clone(),
        },
        weather,
        step,
    );
    let mut strings = ran.strings.iter();
    let mut inverters = Vec::new();
    for (at, inverter) in rig.inverters.iter().enumerate() {
        let mut inputs = Vec::new();
        for (number, input) in inverter.inputs.iter().enumerate() {
            let own: Vec<Energy> = strings
                .by_ref()
                .take(input.strings.len())
                .copied()
                .collect();
            let energy = ran
                .inputs
                .iter()
                .find(|found| found.inverter == at && found.input as usize == number + 1)
                .map_or_else(Energy::default, |found| found.energy);
            inputs.push(InputYear {
                energy,
                strings: own,
            });
        }
        let found = &ran.inverters[at];
        inverters.push(InverterYear {
            dc: found.dc,
            ac: found.ac,
            inputs,
            chain: found.chain.clone(),
        });
    }
    Year {
        inverters,
        traced: ran.traced,
    }
}

/// The energy of every string, input and inverter of `rig` over `weather`, each sample held for
/// `step` seconds, nothing but the weather given.
pub fn year(rig: &Rig, weather: &[Weather], step: i64) -> Year {
    year_by(rig, &mut plan(rig), &Run::default(), weather, step)
}

/// Each substring's sky view of a rig's strings, under a horizon: what a plan lays over its table.
pub struct RigViews {
    horizon: Option<Horizon>,
    strings: Vec<Vec<f64>>,
}

impl RigViews {
    pub fn new(rig: &Rig, horizon: Option<&Horizon>) -> Self {
        Self {
            horizon: horizon.cloned(),
            strings: plan(rig).sky_views(horizon),
        }
    }

    /// The `string`th string's substrings' views, module by module.
    pub fn of(&self, string: usize) -> &[f64] {
        self.strings.get(string).map_or(&[], Vec::as_slice)
    }
}

/// `rig`'s estimate under the horizon `views` were laid under.
pub fn estimate_under_views(rig: &Rig, views: &RigViews, weather: &Weather) -> Estimate {
    estimate_under(rig, views.horizon.as_ref(), weather)
}
