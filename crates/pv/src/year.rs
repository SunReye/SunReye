//! A plant's run over a year of weather (ADR 17): each step's estimate, held for the step, summed
//! by UTC month and over the run.

use std::ops::Range;

use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::ac_circuit::AcCircuit;
use crate::chain::{Chain, Loss, Step};
use crate::estimate::{SECONDS_PER_DAY, month, sky};
use crate::module_year::{Cabled, Modules, Past};
use crate::plan::{Nodes, Unit, UnitKind};
use crate::sky_view::Views;
use crate::string::Tally;
use crate::unit_year::{Given, Lit, UnitYear};
use crate::{AcSide, Horizon, Location, Occluder, ShadingTable, Weather};

/// Watt-hours by UTC month, January first, and over the whole run: its months' sum, added in
/// calendar order once the run ends, so a run split by months adds up to the same bits.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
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

/// An inverter's output after its efficiency curve, and what its AC rating cut off it.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize, Deserialize)]
pub struct AcYear {
    pub energy: Energy,
    pub clipped: Energy,
}

/// What a run is given beside its plan and weather, never part of the plant (ADR 17): the
/// plan's own order.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct RunInputs<'a> {
    /// The far horizon.
    pub horizon: Option<&'a Horizon>,
    /// Of the light reaching the cells, in %.
    pub soiling: Option<f64>,
    /// Each string's cable to its inverter, in plan order; none where missing.
    pub dc_cables: Vec<Option<Cable>>,
    /// Each inverter's cable to the grid connection, in plan order; none where missing.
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
/// order. Each unit's year comes from `year_of`, which may keep it between runs (ADR 37).
pub fn run(
    shaded: &Shaded,
    (location, weather, step): (Location, &[Weather], i64),
    inputs: &RunInputs,
    year_of: &mut YearOf,
) -> Run {
    let given = Given {
        horizon: inputs.horizon,
        clean: 1.0 - inputs.soiling.unwrap_or(0.0) / 100.0,
        hours: hours(step),
    };
    let lit = lit(location, weather);
    let units = shaded.plan.units();
    let years: Vec<Arc<UnitYear>> = units
        .iter()
        .map(|unit| year_of(unit, &lit, given))
        .collect();
    let mut run = Run::empty(
        shaded.plan,
        &computed(shaded.plan, shaded.table, inputs),
        inputs,
    );
    run.add_years(
        shaded.plan,
        (&units, &years),
        &lit,
        (&inputs.dc_cables, given.hours),
    );
    run.totalled()
}

/// The UTC month `unix` counts in, 0 for January: what a run tallies each sample by.
#[must_use]
pub fn utc_month(unix: i64) -> usize {
    month(unix.div_euclid(SECONDS_PER_DAY))
}

/// Where a run takes each unit's year from: computed, or kept from an earlier run.
pub type YearOf<'a> = dyn FnMut(&Unit, &[Lit], Given) -> Arc<UnitYear> + 'a;

/// Hours in a step of `step` seconds.
#[expect(
    clippy::cast_precision_loss,
    reason = "a step is seconds, far below 2^52"
)]
fn hours(step: i64) -> f64 {
    step as f64 / 3600.0
}

/// Each sample of `weather` with light at `location`: its sky and its UTC month. A dark one has
/// nothing to model.
pub fn lit(location: Location, weather: &[Weather]) -> Vec<Lit> {
    weather
        .iter()
        .filter(|sample| sample.ghi > 0.0 || sample.dni > 0.0 || sample.dhi > 0.0)
        .map(|sample| Lit {
            sky: sky(location, sample),
            month: utc_month(sample.unix),
        })
        .collect()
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

/// A unit's or inverter's watts in one step from its peak free of limits on: there, before the
/// DC cables, and past its DC sum.
#[derive(Clone, Copy)]
struct Stepped {
    free: f64,
    before: f64,
    past: Past,
}

/// Adds one step's watts from the free peak on, held for `hours` in `month`, to `chain`.
fn add_stepped(chain: &mut Chain, stepped: Stepped, (month, hours): (usize, f64)) {
    let Stepped { free, before, past } = stepped;
    for step in &mut chain.steps {
        let watts = match stage(step.loss) {
            Stage::Free => free,
            Stage::Inputs => before,
            Stage::Dc => past.dc,
            Stage::Curve => past.curve,
            Stage::Ac => past.ac,
            Stage::Grid => past.grid,
            Stage::Light(_) | Stage::Cool | Stage::Warm | Stage::Kept => continue,
        };
        step.after.add(month, watts * hours);
    }
}

/// Adds units' strings' stages by month, `months`, to `chain`'s stages before the free peak.
fn add_linear(chain: &mut Chain, months: &[Tally; 12]) {
    for (month, stages) in months.iter().enumerate() {
        let light = |n: usize| stages.light.get(n).copied().unwrap_or(0.0);
        chain.planes.add(month, light(0));
        for step in &mut chain.steps {
            let watts = match stage(step.loss) {
                Stage::Light(n) => light(n),
                Stage::Cool => stages.cool,
                Stage::Warm => stages.warm,
                Stage::Kept => stages.kept,
                Stage::Free
                | Stage::Inputs
                | Stage::Dc
                | Stage::Curve
                | Stage::Ac
                | Stage::Grid => continue,
            };
            step.after.add(month, watts);
        }
    }
}

/// Units' stages added month by month, in their order.
fn summed<'a>(years: impl Iterator<Item = &'a UnitYear>) -> [Tally; 12] {
    let mut sum = [Tally::default(); 12];
    for year in years {
        for (total, stages) in sum.iter_mut().zip(&year.months) {
            total.add(stages, 1.0);
        }
    }
    sum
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
    /// How many micro-inverters each AC circuit holds, in order.
    circuit_sizes: Vec<usize>,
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

/// An inverter's inputs' watts in one step: past their cables, at their free peaks and before
/// their cables, in their order.
#[derive(Default)]
struct Sums {
    dc: Vec<f64>,
    free: Vec<f64>,
    before: Vec<f64>,
}

impl Inverter {
    /// Adds one step of its inputs' watts, `sums`, held for `hours` in `month`, and its AC
    /// side's, and returns its watts past its DC sum.
    fn add(&mut self, sums: &Sums, (_, month, hours): (usize, usize, f64)) -> Past {
        let dc = crate::inverter::Inverter::up(&sums.dc);
        self.dc.add(month, dc * hours);
        let (mut ac, mut clipped) = (0.0, 0.0);
        if let (Some(of), Some(side)) = (&mut self.ac, self.side) {
            (ac, clipped) = side.output(dc);
            of.energy.add(month, ac * hours);
            of.clipped.add(month, clipped * hours);
        }
        let past = Past {
            dc,
            curve: ac + clipped,
            ac,
            grid: self.ac_cable.map_or(ac, |cable| ac - cable.loss(ac)),
        };
        let stepped = Stepped {
            free: sums.free.iter().sum(),
            before: sums.before.iter().sum(),
            past,
        };
        add_stepped(&mut self.chain, stepped, (month, hours));
        past
    }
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
            circuit_sizes: plan.ac_circuits().map(|c| c.micro_inverters).collect(),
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
            circuit_sizes,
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
            circuit_sizes,
        }
    }

    /// Adds its units' years, `years` of `units`, over the run's lit samples, `lit`, each held
    /// for `hours`, past the strings' DC `cables`.
    fn add_years(
        &mut self,
        plan: &Nodes,
        (units, years): (&[Unit], &[Arc<UnitYear>]),
        lit: &[Lit],
        (cables, hours): (&[Option<Cable>], f64),
    ) {
        let of_kind = |input: bool| -> Vec<&UnitYear> {
            units
                .iter()
                .zip(years)
                .filter(|(unit, _)| matches!(unit.kind, UnitKind::Input(_)) == input)
                .map(|(_, year)| year.as_ref())
                .collect()
        };
        let (inputs, micro_inverters) = (of_kind(true), of_kind(false));
        let first_modules = first_modules(plan, units);
        for (t, sample) in lit.iter().enumerate() {
            let at = (t, sample.month, hours);
            self.add_inverters(&inputs, &first_modules, cables, at);
            self.add_micro(&micro_inverters, at);
        }
        self.add_months(&inputs, &micro_inverters, &first_modules);
    }

    /// Adds one lit sample, `t`, of each inverter, held for `hours` in `month`: its inputs'
    /// watts past their strings' cables, its AC side's, and its modules' past its DC sum.
    fn add_inverters(
        &mut self,
        inputs: &[&UnitYear],
        first_modules: &[(usize, usize)],
        cables: &[Option<Cable>],
        at: (usize, usize, f64),
    ) {
        for k in 0..self.inverters.len() {
            let of = self
                .inverters
                .get(k)
                .map_or(0..0, |inverter| inverter.inputs.clone());
            let (strings, sums) = self.add_inputs(of, inputs, cables, at);
            let Some(inverter) = self.inverters.get_mut(k) else {
                continue;
            };
            let past = inverter.add(&sums, at);
            for (s, cabled) in strings {
                self.add_string_modules(s, (cabled, past), (inputs, first_modules), at);
            }
        }
    }

    /// Adds inputs `of`'s watts at lit sample `t`, held for `hours` in `month`, past their
    /// strings' `cables`, and their strings': each string's watts before and after its cable, and
    /// the inputs' watts summed past the cables, at their free peaks and before the cables.
    fn add_inputs(
        &mut self,
        of: Range<usize>,
        inputs: &[&UnitYear],
        cables: &[Option<Cable>],
        (t, month, hours): (usize, usize, f64),
    ) -> (Vec<(usize, Cabled)>, Sums) {
        let mut noted: Vec<(usize, Cabled)> = Vec::new();
        let mut sums = Sums::default();
        for i in of {
            let (Some(year), Some((energy, strings))) = (inputs.get(i), self.inputs.get_mut(i))
            else {
                continue;
            };
            let after = cabled_input(year, t, cables.get(strings.start..), &mut noted, strings);
            energy.add(month, after * hours);
            sums.dc.push(after);
            sums.free.push(year.free.get(t).copied().unwrap_or(0.0));
            sums.before.push(year.power.get(t).copied().unwrap_or(0.0));
        }
        for &(s, Cabled { after, .. }) in &noted {
            if let Some(energy) = self.strings.get_mut(s) {
                energy.add(month, after * hours);
            }
        }
        (noted, sums)
    }

    /// Adds string `s`'s modules' watts at lit sample `t` past its cable and its inverter's DC
    /// sum, held for `hours` in `month`, each its watts at the operating point from its input's
    /// year among `inputs`, which `first_modules` places it in.
    fn add_string_modules(
        &mut self,
        s: usize,
        (cabled, past): (Cabled, Past),
        (inputs, first_modules): (&[&UnitYear], &[(usize, usize)]),
        (t, month, hours): (usize, usize, f64),
    ) {
        let Some(&(input, first)) = first_modules.get(s) else {
            return;
        };
        let count = self.modules.string_modules(s);
        let actual = inputs.get(input).map_or(&[][..], |year| year.actual_at(t));
        let actual = actual.get(first..first + count).unwrap_or_default();
        self.modules
            .add_string(s, actual, (cabled, past), (month, hours));
    }

    /// Adds one lit sample, `t`, of each micro-inverter and AC circuit, held for `hours` in
    /// `month`.
    fn add_micro(&mut self, micro_inverters: &[&UnitYear], (t, month, hours): (usize, usize, f64)) {
        let mut ac_watts = Vec::with_capacity(micro_inverters.len());
        for (j, (micro, year)) in self
            .micro_inverters
            .iter_mut()
            .zip(micro_inverters)
            .enumerate()
        {
            let dc = year.power.get(t).copied().unwrap_or(0.0);
            let (ac, clipped) = micro.side.output(dc);
            micro.dc.add(month, dc * hours);
            micro.ac.energy.add(month, ac * hours);
            micro.ac.clipped.add(month, clipped * hours);
            let past = Past {
                dc,
                curve: ac + clipped,
                ac,
                grid: ac,
            };
            let free = year.free.get(t).copied().unwrap_or(0.0);
            let stepped = Stepped {
                free,
                before: dc,
                past,
            };
            add_stepped(&mut micro.chain, stepped, (month, hours));
            self.modules
                .add_micro(j, year.actual_at(t), past, (month, hours));
            ac_watts.push(ac);
        }
        let mut from = 0;
        for (energy, &count) in self.ac_circuits.iter_mut().zip(&self.circuit_sizes) {
            let watts = AcCircuit::up(ac_watts.get(from..from + count).unwrap_or_default());
            energy.add(month, watts * hours);
            from += count;
        }
    }

    /// Adds the linear watts by month: each inverter's units', each micro-inverter's, and each
    /// module's own.
    fn add_months(
        &mut self,
        inputs: &[&UnitYear],
        micro_inverters: &[&UnitYear],
        first_modules: &[(usize, usize)],
    ) {
        for inverter in &mut self.inverters {
            let of = inverter
                .inputs
                .clone()
                .filter_map(|i| inputs.get(i).copied());
            add_linear(&mut inverter.chain, &summed(of));
        }
        for (micro, year) in self.micro_inverters.iter_mut().zip(micro_inverters) {
            add_linear(&mut micro.chain, &year.months);
        }
        for (s, &(input, first)) in first_modules.iter().enumerate() {
            if let Some(year) = inputs.get(input) {
                self.modules.add_string_months(s, (year, first));
            }
        }
        for (j, year) in micro_inverters.iter().enumerate() {
            self.modules.add_micro_months(j, year);
        }
    }
}

/// Each string's input, and where its first module stands among its input's, in plan order.
fn first_modules(plan: &Nodes, units: &[Unit]) -> Vec<(usize, usize)> {
    let (strings, _) = plan.module_ranges();
    strings
        .iter()
        .map(|(modules, _)| {
            units
                .iter()
                .find_map(|unit| match unit.kind {
                    UnitKind::Input(i) if unit.modules.contains(&modules.start) => {
                        Some((i, modules.start - unit.modules.start))
                    }
                    UnitKind::Input(_) | UnitKind::MicroInverter(_) => None,
                })
                .unwrap_or((usize::MAX, 0))
        })
        .collect()
}

/// An input's watts at lit sample `t` past its strings' `cables`, from its `year`: each of its
/// `strings`' watts before and after its cable `noted`.
fn cabled_input(
    year: &UnitYear,
    t: usize,
    cables: Option<&[Option<Cable>]>,
    noted: &mut Vec<(usize, Cabled)>,
    strings: &Range<usize>,
) -> f64 {
    let before = year.strings_at(t);
    let mut after = before.to_vec();
    let voltage = year.voltage.get(t).copied().unwrap_or(0.0);
    let power = year.power.get(t).copied().unwrap_or(0.0);
    let lost = match cables {
        Some(cables) if voltage > 0.0 && !cables.is_empty() => {
            cable_losses(&mut after, cables, voltage)
        }
        Some(_) | None => 0.0,
    };
    for (s, (&before, &after)) in strings.clone().zip(before.iter().zip(&after)) {
        noted.push((s, Cabled { before, after }));
    }
    if lost > 0.0 { power - lost } else { power }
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
