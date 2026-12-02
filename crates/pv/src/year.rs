//! A layout's run over a year of weather (ADR 17): each step's estimate, held for the step, summed
//! by UTC month and over the run.

use std::ops::Range;

use crate::chain::{Chain, Loss, Step};
use crate::estimate::{SECONDS_PER_DAY, month, sky};
use crate::module::{Open, Rays};
use crate::module_year::{Cabled, Modules, Past};
use crate::plan::{Nodes, Tallies};
use crate::sky_view::Views;
use crate::string::Tally;
use crate::{AcSide, Horizon, Layout, Location, Occluder, ShadingTable, Weather};

/// Watt-hours by UTC month, January first, and over the whole run: its months' sum, added in
/// calendar order once the run ends, so a run split by months adds up to the same bits.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Energy {
    pub months: [f64; 12],
    pub total: f64,
}

impl Energy {
    /// Both added, month by month.
    #[must_use]
    pub fn plus(&self, other: &Self) -> Self {
        Self {
            months: std::array::from_fn(|m| {
                self.months.get(m).copied().unwrap_or(0.0)
                    + other.months.get(m).copied().unwrap_or(0.0)
            }),
            total: self.total + other.total,
        }
    }

    pub fn add(&mut self, month: usize, wh: f64) {
        if let Some(of_month) = self.months.get_mut(month) {
            *of_month += wh;
        }
    }

    /// Its total, its months added in calendar order.
    #[must_use]
    pub fn totalled(mut self) -> Self {
        self.total = self.months.iter().sum();
        self
    }
}

impl Chain {
    /// Its energies totalled.
    #[must_use]
    pub fn totalled(mut self) -> Self {
        self.planes = self.planes.totalled();
        for step in &mut self.steps {
            step.after = step.after.totalled();
        }
        self
    }
}

impl AcYear {
    fn totalled(self) -> Self {
        Self {
            energy: self.energy.totalled(),
            clipped: self.clipped.totalled(),
        }
    }
}

/// A layout's energy over a run, in the layout's order.
#[derive(Debug, Clone, PartialEq)]
pub struct Year {
    pub inverters: Vec<InverterYear>,
}

impl Year {
    /// The plant's loss chain: its inverters' added, over the losses all of them have.
    #[must_use]
    pub fn chain(&self) -> Chain {
        Chain::sum(self.inverters.iter().map(|inverter| &inverter.chain))
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct InverterYear {
    /// The sum of its inputs, on the DC side.
    pub dc: Energy,
    /// Only for an inverter with an inverter type.
    pub ac: Option<AcYear>,
    pub inputs: Vec<InputYear>,
    /// From the planes to its DC sum, or with an AC side to what it delivers past its AC cable.
    pub chain: Chain,
}

/// An inverter's output after its efficiency curve, and what its AC rating cut off it.
#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct AcYear {
    pub energy: Energy,
    pub clipped: Energy,
}

/// An MPPT input's energy and each of its strings' share of it, at the inverter: past each
/// string's DC cable, if any.
#[derive(Debug, Clone, PartialEq)]
pub struct InputYear {
    pub energy: Energy,
    pub strings: Vec<Energy>,
}

/// The energy of every string, MPPT input and inverter over `weather`, each sample's power held
/// for `step` seconds and counted in the UTC month of its instant.
#[must_use]
pub fn year(layout: &Layout, weather: &[Weather], step: i64) -> Year {
    year_with(layout, &mut ShadingTable::default(), None, weather, step)
}

/// The same, its shade looked up in `table`, which is traced again first when the layout's
/// scene changed since, under the horizon profile the caller supplies, if any.
pub fn year_with(
    layout: &Layout,
    table: &mut ShadingTable,
    horizon: Option<&Horizon>,
    weather: &[Weather],
    step: i64,
) -> Year {
    let inputs = RunInputs {
        horizon,
        ..RunInputs::default()
    };
    year_run(layout, table, &inputs, weather, step)
}

/// What a run is given beside its layout and weather, never part of the layout (ADR 17).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct RunInputs<'a> {
    /// The far horizon.
    pub horizon: Option<&'a Horizon>,
    /// Of the light reaching the cells, in %.
    pub soiling: Option<f64>,
    /// Each string's cable to its inverter, in layout order; none where missing.
    pub dc_cables: Vec<Option<Cable>>,
    /// Each inverter's cable to the grid connection, in layout order; none where missing.
    pub ac_cables: Vec<Option<AcCable>>,
}

/// A copper cable: its length one way, in metres, and each conductor's cross-section, in mm².
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Cable {
    pub length: f64,
    pub cross_section: f64,
}

/// Copper's conductivity in m/(Ω·mm²): the electricians' 56, near 30 °C.
const COPPER: f64 = 56.0;
/// The grid's voltage between a phase and neutral, and between two phases, in volts.
const PHASE: f64 = 230.0;
const LINE: f64 = 400.0;

impl Cable {
    /// One conductor's resistance, in ohms.
    fn resistance(self) -> f64 {
        if self.cross_section <= 0.0 {
            return 0.0;
        }
        self.length / (COPPER * self.cross_section)
    }

    /// Watts lost carrying `current` amperes out and back on a DC pair, at most `watts`.
    fn dc_loss(self, current: f64, watts: f64) -> f64 {
        (2.0 * self.resistance() * current * current)
            .min(watts)
            .max(0.0)
    }
}

/// An inverter's cable to the grid connection, single-phase at 230 V or three-phase at 400 V,
/// at a power factor of 1.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AcCable {
    pub cable: Cable,
    pub three_phase: bool,
}

impl AcCable {
    /// Watts lost carrying `watts`, at most `watts`.
    fn loss(self, watts: f64) -> f64 {
        let resistance = self.cable.resistance();
        let lost = if self.three_phase {
            // Three conductors each carrying P / (√3 · 400 V).
            resistance * (watts / LINE).powi(2)
        } else {
            // Out and back at P / 230 V.
            2.0 * resistance * (watts / PHASE).powi(2)
        };
        lost.min(watts).max(0.0)
    }
}

/// The same with everything the caller supplies the run: its horizon, soiling and cables.
pub fn year_run(
    layout: &Layout,
    table: &mut ShadingTable,
    inputs: &RunInputs,
    weather: &[Weather],
    step: i64,
) -> Year {
    // Compiled once: no step walks the layout.
    let plan = Nodes::of(layout);
    table.refresh_for(&plan, &layout.occluders);
    let views = Views::laid(&plan, table, inputs.horizon);
    let shaded = Shaded {
        plan: &plan,
        occluders: &layout.occluders,
        table,
        views: &views,
    };
    run(&shaded, layout.location, inputs, weather, step).nested()
}

/// A compiled plan and what shades it: its shading table, refreshed for it, and its sky views
/// laid over that table under the run's horizon.
pub struct Shaded<'a> {
    pub plan: &'a Nodes,
    pub occluders: &'a [Occluder],
    pub table: &'a ShadingTable,
    pub views: &'a Views,
}

/// The run of `shaded` at `location` over `weather`, each sample's power held for `step` seconds
/// and counted in the UTC month of its instant, flat in plan order. Its cables are in plan
/// order.
pub fn run(
    shaded: &Shaded,
    location: Location,
    inputs: &RunInputs,
    weather: &[Weather],
    step: i64,
) -> Run {
    let Shaded {
        plan,
        occluders,
        table,
        views,
    } = *shaded;
    let clean = 1.0 - inputs.soiling.unwrap_or(0.0) / 100.0;
    let mut run = Run::empty(plan, &computed(plan, table, inputs), inputs);
    let mut tallies = Tallies::default();
    #[expect(
        clippy::cast_precision_loss,
        reason = "a step is seconds, far below 2^52"
    )]
    let hours = step as f64 / 3600.0;
    for sample in weather {
        // Dark: nothing to model.
        if sample.ghi <= 0.0 && sample.dni <= 0.0 && sample.dhi <= 0.0 {
            continue;
        }
        let sky = sky(location, sample);
        let looked = table.shade(plan, occluders, sky.sun);
        let rays = Rays {
            shade: looked.shade(),
            open: Open {
                clean,
                ..views.open(inputs.horizon, sky.sun)
            },
        };
        let mut at = plan.step(&sky, rays, Some(&mut tallies));
        let uncabled = at.strings.clone();
        let before = run.cabled(&mut at, &inputs.dc_cables);
        let month = month(sample.unix.div_euclid(SECONDS_PER_DAY));
        run.add(&at, &tallies, (&before, &uncabled), (month, hours));
    }
    run.totalled()
}

/// The losses every inverter's chain has, in order: those a plant computes whatever its
/// inverters, and those the run's inputs and scene bring.
fn computed(plan: &Nodes, table: &ShadingTable, inputs: &RunInputs) -> Vec<Loss> {
    let limits = plan.inputs().any(|input| input.limits.is_some())
        || plan.micro_inverters().next().is_some();
    let own = plan.strings().any(|string| string.loss != 0.0);
    let shading = table.shades();
    let with = [
        (Loss::Horizon, inputs.horizon.is_some()),
        (Loss::BeamShading, shading),
        (Loss::DiffuseShading, shading),
        (Loss::Incidence, true),
        (Loss::Soiling, inputs.soiling.is_some()),
        (Loss::IrradianceLevel, true),
        (Loss::Temperature, true),
        (Loss::String, own),
        (Loss::Mismatch, true),
        (Loss::MpptLimits, limits),
        (Loss::DcCable, inputs.dc_cables.iter().any(Option::is_some)),
    ];
    with.into_iter()
        .filter_map(|(loss, computed)| computed.then_some(loss))
        .collect()
}

/// Where a step's model holds the watts `loss` leaves.
const fn stage(loss: Loss) -> Stage {
    match loss {
        Loss::Horizon => Stage::Light(1),
        Loss::BeamShading => Stage::Light(2),
        Loss::DiffuseShading => Stage::Light(3),
        Loss::Incidence => Stage::Light(4),
        Loss::Soiling => Stage::Light(5),
        Loss::IrradianceLevel => Stage::Cool,
        Loss::Temperature => Stage::Warm,
        Loss::String => Stage::Kept,
        Loss::Mismatch => Stage::Free,
        Loss::MpptLimits => Stage::Inputs,
        Loss::DcCable => Stage::Dc,
        Loss::Inverter => Stage::Curve,
        Loss::Clipping => Stage::Ac,
        Loss::AcCable => Stage::Grid,
    }
}

/// Where in a step's model a loss's after-energy is read.
#[derive(Debug, Clone, Copy)]
enum Stage {
    /// An optical stage of the strings' tallies.
    Light(usize),
    Cool,
    Warm,
    Kept,
    /// The inputs' peaks free of their limits.
    Free,
    /// The inputs' watts before the DC cables.
    Inputs,
    /// The inverter's DC sum, past the cables.
    Dc,
    /// Past the efficiency curve, before the AC rating.
    Curve,
    Ac,
    /// Past the AC cable.
    Grid,
}

/// An inverter's watts at each stage of a step.
struct Watts {
    tallies: Tally,
    free: f64,
    before_cables: f64,
    dc: f64,
    /// AC watts and the watts clipped; zero without an AC side.
    ac: f64,
    clipped: f64,
    grid: f64,
}

impl Watts {
    /// Adds these watts, held for `hours` in `month`, to `chain`'s stages.
    fn add(&self, chain: &mut Chain, (month, hours): (usize, f64)) {
        chain.planes.add(month, self.tallies.light[0] * hours);
        for step in &mut chain.steps {
            step.after.add(month, self.at(stage(step.loss)) * hours);
        }
    }

    fn at(&self, stage: Stage) -> f64 {
        match stage {
            Stage::Light(n) => self.tallies.light.get(n).copied().unwrap_or(0.0),
            Stage::Cool => self.tallies.cool,
            Stage::Warm => self.tallies.warm,
            Stage::Kept => self.tallies.kept,
            Stage::Free => self.free,
            Stage::Inputs => self.before_cables,
            Stage::Dc => self.dc,
            Stage::Curve => self.ac + self.clipped,
            Stage::Ac => self.ac,
            Stage::Grid => self.grid,
        }
    }
}

/// A run's energy as it adds up, flat in plan order: no step walks a nesting.
pub struct Run {
    pub inverters: Vec<Inverter>,
    /// Each input's energy and where its strings stand among `strings`.
    pub inputs: Vec<(Energy, Range<usize>)>,
    pub strings: Vec<Energy>,
    pub micro_inverters: Vec<Micro>,
    /// Each AC circuit's AC energy.
    pub ac_circuits: Vec<Energy>,
    /// Each module's chain, in plan order.
    pub modules: Modules,
}

/// A micro-inverter's energy as it adds up: its DC sum, its AC side, and its chain from the
/// planes to its AC output.
pub struct Micro {
    side: AcSide,
    pub dc: Energy,
    pub ac: AcYear,
    pub chain: Chain,
}

/// An inverter's energy as it adds up, and where its inputs and strings stand in the plan.
pub struct Inverter {
    pub inputs: Range<usize>,
    strings: Range<usize>,
    side: Option<AcSide>,
    ac_cable: Option<AcCable>,
    pub dc: Energy,
    pub ac: Option<AcYear>,
    pub chain: Chain,
}

/// An inverter's chain, nothing added yet: the `computed` losses, then its AC side's where it
/// has one, with its AC cable's where the run is given it.
fn chain(computed: &[Loss], ac: bool, ac_cable: bool) -> Chain {
    let tail = [
        (Loss::Inverter, ac),
        (Loss::Clipping, ac),
        (Loss::AcCable, ac && ac_cable),
    ];
    let tail = tail
        .into_iter()
        .filter_map(|(loss, computed)| computed.then_some(loss));
    let steps = computed
        .iter()
        .copied()
        .chain(tail)
        .map(|loss| Step {
            loss,
            after: Energy::default(),
        })
        .collect();
    Chain {
        planes: Energy::default(),
        steps,
    }
}

/// Each of `plan`'s modules' chain, nothing added yet: its inverter's or its micro-inverter's.
fn modules_of(plan: &Nodes, inverters: &[Inverter], micro_inverters: &[Micro]) -> Modules {
    let (of_strings, of_micro) = plan.module_ranges();
    let of_string = |s: usize| {
        let inverter = inverters.iter().find(|i| i.strings.contains(&s));
        inverter.map(|i| i.chain.clone()).unwrap_or_default()
    };
    let of_micro_chain = |m: usize| {
        micro_inverters
            .get(m)
            .map(|m| m.chain.clone())
            .unwrap_or_default()
    };
    Modules::of(of_strings, of_micro, (&of_string, &of_micro_chain))
}

/// The part of `all` that `range` names.
fn part<'a, T>(all: &'a [T], range: &Range<usize>) -> &'a [T] {
    all.get(range.clone()).unwrap_or_default()
}

impl Run {
    /// Nothing yet, for `plan`, each inverter's chain holding the `computed` losses and its own.
    fn empty(plan: &Nodes, computed: &[Loss], inputs: &RunInputs) -> Self {
        let mut strings = 0;
        let of_inputs: Vec<_> = plan
            .inputs()
            .map(|input| {
                let from = strings;
                strings += input.strings;
                (Energy::default(), from..strings)
            })
            .collect();
        let (mut first_input, mut first_string) = (0, 0);
        let inverters: Vec<Inverter> = plan
            .inverters()
            .enumerate()
            .map(|(k, (inverter, strings))| {
                let ac_cable = inputs.ac_cables.get(k).copied().flatten();
                let of_inputs = first_input..first_input + inverter.inputs;
                let of_strings = first_string..first_string + strings;
                (first_input, first_string) = (of_inputs.end, of_strings.end);
                Inverter {
                    inputs: of_inputs,
                    strings: of_strings,
                    side: inverter.ac,
                    ac_cable,
                    dc: Energy::default(),
                    ac: inverter.ac.map(|_| AcYear::default()),
                    chain: chain(computed, inverter.ac.is_some(), ac_cable.is_some()),
                }
            })
            .collect();
        let micro_inverters: Vec<Micro> = plan
            .micro_inverters()
            .map(|micro| Micro {
                side: micro.ac,
                dc: Energy::default(),
                ac: AcYear::default(),
                chain: chain(computed, true, false),
            })
            .collect();
        let modules = modules_of(plan, &inverters, &micro_inverters);
        Self {
            inverters,
            inputs: of_inputs,
            strings: vec![Energy::default(); strings],
            micro_inverters,
            ac_circuits: vec![Energy::default(); plan.ac_circuits().count()],
            modules,
        }
    }

    /// Its energies totalled, each its months added in calendar order.
    fn totalled(self) -> Self {
        let Self {
            inverters,
            inputs,
            strings,
            micro_inverters,
            ac_circuits,
            modules,
        } = self;
        Self {
            modules: modules.totalled(),
            inverters: inverters
                .into_iter()
                .map(|inverter| Inverter {
                    dc: inverter.dc.totalled(),
                    ac: inverter.ac.map(AcYear::totalled),
                    chain: inverter.chain.totalled(),
                    ..inverter
                })
                .collect(),
            inputs: inputs
                .into_iter()
                .map(|(energy, of)| (energy.totalled(), of))
                .collect(),
            strings: strings.into_iter().map(Energy::totalled).collect(),
            micro_inverters: micro_inverters
                .into_iter()
                .map(|micro| Micro {
                    dc: micro.dc.totalled(),
                    ac: micro.ac.totalled(),
                    chain: micro.chain.totalled(),
                    ..micro
                })
                .collect(),
            ac_circuits: ac_circuits.into_iter().map(Energy::totalled).collect(),
        }
    }

    /// Takes each string's DC cable loss off its watts, and so off its input's and inverter's,
    /// and returns each input's watts before, in plan order. A string's current is its watts
    /// over its input's voltage.
    fn cabled(&self, at: &mut crate::plan::Step, cables: &[Option<Cable>]) -> Vec<f64> {
        let before = at.inputs.iter().map(|tracked| tracked.power).collect();
        if cables.is_empty() {
            return before;
        }
        let inputs = self.inverters.iter().enumerate();
        for (k, input) in
            inputs.flat_map(|(k, inverter)| inverter.inputs.clone().map(move |i| (k, i)))
        {
            let (Some(tracked), Some((_, strings))) =
                (at.inputs.get_mut(input), self.inputs.get(input))
            else {
                continue;
            };
            if tracked.voltage <= 0.0 {
                continue;
            }
            let of_input = cables.get(strings.start..).unwrap_or_default();
            let watts = at.strings.get_mut(strings.clone()).unwrap_or_default();
            let lost = cable_losses(watts, of_input, tracked.voltage);
            if let (true, Some(power)) = (lost > 0.0, at.inverters.get_mut(k)) {
                tracked.power -= lost;
                *power -= lost;
            }
        }
        before
    }

    /// Adds one step's energy, held for `hours` in `month`: `at` past its cables, what its
    /// model tallied, and each input's and each string's watts before the strings' cables, in
    /// plan order.
    fn add(
        &mut self,
        at: &crate::plan::Step,
        tallies: &Tallies,
        (before_cables, uncabled): (&[f64], &[f64]),
        (month, hours): (usize, f64),
    ) {
        for (inverter, &dc) in self.inverters.iter_mut().zip(&at.inverters) {
            let sum_of = |all: &[f64]| -> f64 { part(all, &inverter.inputs).iter().sum() };
            let (free, before_cables) = (sum_of(&tallies.free), sum_of(before_cables));
            let stages = Tally::sum(part(&tallies.strings, &inverter.strings));

            inverter.dc.add(month, dc * hours);
            let (mut ac, mut clipped) = (0.0, 0.0);
            if let (Some(of), Some(side)) = (&mut inverter.ac, inverter.side) {
                (ac, clipped) = side.output(dc);
                of.energy.add(month, ac * hours);
                of.clipped.add(month, clipped * hours);
            }
            let inputs = inverter.inputs.clone();
            let energies = self.inputs.get_mut(inputs.clone()).unwrap_or_default();
            for ((energy, _), tracked) in energies.iter_mut().zip(part(&at.inputs, &inputs)) {
                energy.add(month, tracked.power * hours);
            }
            let strings = inverter.strings.clone();
            let energies = self.strings.get_mut(strings.clone()).unwrap_or_default();
            for (energy, watts) in energies.iter_mut().zip(part(&at.strings, &strings)) {
                energy.add(month, watts * hours);
            }

            let watts = Watts {
                tallies: stages,
                free,
                before_cables,
                dc,
                ac,
                clipped,
                grid: inverter.ac_cable.map_or(ac, |cable| ac - cable.loss(ac)),
            };
            watts.add(&mut inverter.chain, (month, hours));
            let past = Past {
                dc,
                curve: ac + clipped,
                ac,
                grid: watts.grid,
            };
            for s in strings {
                let cabled = Cabled {
                    before: uncabled.get(s).copied().unwrap_or(0.0),
                    after: at.strings.get(s).copied().unwrap_or(0.0),
                };
                self.modules
                    .add_string(s, &tallies.modules, (cabled, past), (month, hours));
            }
        }
        self.add_micro(at, tallies, (month, hours));
    }

    /// Adds one step's energy of the micro-inverters and AC circuits, held for `hours` in
    /// `month`.
    fn add_micro(
        &mut self,
        at: &crate::plan::Step,
        tallies: &Tallies,
        (month, hours): (usize, f64),
    ) {
        let micro = self.micro_inverters.iter_mut().enumerate();
        for (((j, micro), &(dc, ac)), tally) in
            micro.zip(&at.micro_inverters).zip(&tallies.micro_inverters)
        {
            let clipped = micro.side.output(dc).1;
            micro.dc.add(month, dc * hours);
            micro.ac.energy.add(month, ac * hours);
            micro.ac.clipped.add(month, clipped * hours);
            let watts = Watts {
                tallies: tally.stages,
                free: tally.free,
                before_cables: dc,
                dc,
                ac,
                clipped,
                grid: ac,
            };
            watts.add(&mut micro.chain, (month, hours));
            let past = Past {
                dc,
                curve: ac + clipped,
                ac,
                grid: ac,
            };
            self.modules
                .add_micro(j, &tallies.modules, past, (month, hours));
        }
        for (energy, watts) in self.ac_circuits.iter_mut().zip(&at.ac_circuits) {
            energy.add(month, watts * hours);
        }
    }

    /// The run as the layout its plan was compiled from nests it.
    fn nested(self) -> Year {
        let Self {
            inverters,
            inputs,
            strings,
            ..
        } = self;
        let inverters = inverters
            .into_iter()
            .map(|inverter| InverterYear {
                dc: inverter.dc,
                ac: inverter.ac,
                inputs: part(&inputs, &inverter.inputs)
                    .iter()
                    .map(|(energy, of)| InputYear {
                        energy: *energy,
                        strings: part(&strings, of).to_vec(),
                    })
                    .collect(),
                chain: inverter.chain,
            })
            .collect();
        Year { inverters }
    }
}

/// Takes each string's cable loss off its watts and returns their sum.
fn cable_losses(strings: &mut [f64], cables: &[Option<Cable>], voltage: f64) -> f64 {
    let mut lost = 0.0;
    for (watts, cable) in strings.iter_mut().zip(cables) {
        if let Some(cable) = cable {
            let watts_lost = cable.dc_loss(*watts / voltage, *watts);
            *watts -= watts_lost;
            lost += watts_lost;
        }
    }
    lost
}
