//! The flat plan (ADR 34): a plant's primitives compiled once into nodes of a closed set of kinds,
//! each after those it reads. A step walks them once: curves pass up from the modules, an MPPT
//! input finds its operating point and hands it back down to its strings, and power passes on up. A
//! micro-inverter tracks its own modules and hands AC power up to its AC circuit. The battery, the
//! meter and the grid are no kinds: they are a dispatch of their own.

use crate::ac_circuit::AcCircuit;
use crate::inverter::Inverter;
use crate::micro_inverter::{MicroInverter, Tallied};
use crate::module::{Dc, Kind, Module, Rays};
use crate::mppt::{Free, Mppt, Point};
use crate::optimizer::{Converter, Optimizer};
use crate::string::{Curve, ModuleTally, Str, Tally, Tallying};
use crate::{
    AcSide, Estimate, Input, InputEstimate, InverterEstimate, Layout, ModuleType, MpptLimits,
    OptimizerType, Place, Plane, PvString, Sky,
};

/// One node of a plan. A new kind is one more variant, and every match over them names each.
#[derive(Debug)]
pub enum Node {
    Module(Module),
    Optimizer(Optimizer),
    String(Str),
    Input(Mppt),
    Inverter(Inverter),
    MicroInverter(MicroInverter),
    AcCircuit(AcCircuit),
}

/// A plan's nodes in the order a step walks them, and its module types.
#[derive(Debug, Default)]
pub struct Nodes {
    kinds: Vec<Kind>,
    /// Each node after those it reads.
    order: Vec<Node>,
    /// How many substrings its modules have.
    substrings: usize,
    /// Each module node's place among its plant's modules, where it was compiled from one.
    placed: Vec<Option<usize>>,
}

/// Compiles a plan node by node: a string after its modules, an input after its strings, an
/// inverter after its inputs.
#[derive(Debug, Default)]
pub struct Builder {
    plan: Nodes,
}

impl Builder {
    /// Where `datasheet` stands among the plan's module types, fitted once.
    pub fn kind(&mut self, datasheet: &ModuleType) -> usize {
        let kinds = &mut self.plan.kinds;
        if let Some(known) = kinds.iter().position(|kind| kind.datasheet == *datasheet) {
            return known;
        }
        kinds.push(Kind::of(datasheet));
        kinds.len() - 1
    }

    /// `like` modules alike of type `kind`; more than one only without a place.
    pub fn module(&mut self, kind: usize, (plane, at): (Plane, Option<Place>), like: u32) {
        let parts = self.plan.kinds.get(kind).map_or(1, Kind::parts);
        let first = self.plan.substrings;
        self.plan.substrings += usize::from(parts) * usize::try_from(like).unwrap_or(usize::MAX);
        self.plan.order.push(Node::Module(Module {
            kind,
            plane,
            place: at,
            like,
            first,
        }));
        self.plan.placed.push(None);
    }

    /// The last module node is the plant's `at`th module.
    pub fn placed(&mut self, at: usize) {
        if let Some(last) = self.plan.placed.last_mut() {
            *last = Some(at);
        }
    }

    /// An optimizer of the last `modules` module nodes, of type `kind`, converting as
    /// `converter` says.
    pub fn optimizer(&mut self, kind: usize, converter: Converter, modules: usize) {
        self.plan.order.push(Node::Optimizer(Optimizer {
            kind,
            converter,
            modules,
        }));
    }

    /// A string of the last `modules` module or optimizer nodes, losing `loss` % of its current.
    pub fn string(&mut self, kind: Option<usize>, loss: f64, modules: usize) {
        self.plan.order.push(Node::String(Str {
            kind,
            loss,
            modules,
        }));
    }

    /// An MPPT input of the last `strings` strings.
    pub fn mppt(&mut self, limits: Option<MpptLimits>, strings: usize) {
        self.plan.order.push(Node::Input(Mppt { limits, strings }));
    }

    /// An inverter of the last `inputs` inputs.
    pub fn inverter(&mut self, ac: Option<AcSide>, inputs: usize) {
        self.plan
            .order
            .push(Node::Inverter(Inverter { ac, inputs }));
    }

    /// A layout's input with its strings and their modules: each of a string's optimizers over
    /// its modules, which are emitted together where the last of them stands, a plain module
    /// where it stands.
    pub fn input(&mut self, input: &Input) {
        for string in &input.strings {
            self.layout_string(string);
        }
        self.mppt(input.limits, input.strings.len());
    }

    /// A layout's string, its optimizers over their modules.
    fn layout_string(&mut self, string: &PvString) {
        let kind = self.kind(&string.module);
        let mut waiting: Vec<Vec<&crate::Module>> = vec![Vec::new(); string.optimizers.len()];
        let mut units = 0;
        for (at, module) in string.modules.iter().enumerate() {
            let under = string
                .optimizers
                .iter()
                .zip(&mut waiting)
                .find(|(o, _)| o.modules.contains(&at));
            let Some((optimizer, held)) = under else {
                self.module(kind, (module.plane, module.place), 1);
                units += 1;
                continue;
            };
            held.push(module);
            if held.len() == optimizer.modules.len() {
                self.optimized(kind, &optimizer.kind, &std::mem::take(held));
                units += 1;
            }
        }
        for (optimizer, held) in string.optimizers.iter().zip(&waiting) {
            if !held.is_empty() {
                self.optimized(kind, &optimizer.kind, held);
                units += 1;
            }
        }
        self.string(Some(kind), string.loss, units);
    }

    /// `modules` of type `kind` under one optimizer of type `optimizer`.
    fn optimized(&mut self, kind: usize, optimizer: &OptimizerType, modules: &[&crate::Module]) {
        for module in modules {
            self.module(kind, (module.plane, module.place), 1);
        }
        self.optimizer(kind, Converter::of(optimizer), modules.len());
    }

    /// A micro-inverter of the last `micro.modules` module nodes.
    pub fn micro_inverter(&mut self, micro: MicroInverter) {
        self.plan.order.push(Node::MicroInverter(micro));
    }

    /// An AC circuit of the last `micro_inverters` micro-inverters.
    pub fn ac_circuit(&mut self, micro_inverters: usize) {
        self.plan
            .order
            .push(Node::AcCircuit(AcCircuit { micro_inverters }));
    }

    pub fn finish(self) -> Nodes {
        self.plan
    }
}

/// Each string's stages of the loss chain, in plan order, each input's watts free of its
/// limits, in plan order, each micro-inverter's of both, in plan order, and each module's own,
/// in plan order: what a year's run adds up besides the step.
#[derive(Debug, Default)]
pub struct Tallies {
    pub strings: Vec<Tally>,
    pub free: Vec<f64>,
    pub micro_inverters: Vec<Tallied>,
    pub modules: Vec<ModuleTally>,
}

/// A plan's output under one sky, flat: each string's watts, each input's operating point,
/// each inverter's DC watts, each micro-inverter's DC and AC watts and each AC circuit's watts,
/// in plan order.
#[derive(Debug, Default)]
pub struct Step {
    pub strings: Vec<f64>,
    pub inputs: Vec<Tracked>,
    pub inverters: Vec<f64>,
    pub micro_inverters: Vec<(f64, f64)>,
    pub ac_circuits: Vec<f64>,
}

/// An input's amperes, volts and watts where it runs; nothing where it cannot.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Tracked {
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
}

impl From<Option<Point>> for Tracked {
    fn from(point: Option<Point>) -> Self {
        point.map_or_else(Self::default, |point| Self {
            current: point.flowing,
            voltage: point.voltage,
            power: point.voltage * point.flowing,
        })
    }
}

/// One walk of a plan under one sky: what each kind handed up that its parent has yet to take,
/// and the step as it fills.
struct Walk<'a> {
    plan: &'a Nodes,
    sky: &'a Sky,
    rays: Rays<'a>,
    tallies: Option<&'a mut Tallies>,
    light: Vec<Dc>,
    curves: Vec<Curve>,
    /// Each curve's modules among the tallies'.
    ranges: Vec<std::ops::Range<usize>>,
    /// How many of the tallies' modules a string or micro-inverter has taken.
    claimed: usize,
    watts: Vec<f64>,
    /// AC watts.
    ac: Vec<f64>,
    step: Step,
}

impl<'a> Walk<'a> {
    const fn over(
        plan: &'a Nodes,
        sky: &'a Sky,
        rays: Rays<'a>,
        tallies: Option<&'a mut Tallies>,
    ) -> Self {
        Self {
            plan,
            sky,
            rays,
            tallies,
            light: Vec::new(),
            curves: Vec::new(),
            ranges: Vec::new(),
            claimed: 0,
            watts: Vec::new(),
            ac: Vec::new(),
            step: Step {
                strings: Vec::new(),
                inputs: Vec::new(),
                inverters: Vec::new(),
                micro_inverters: Vec::new(),
                ac_circuits: Vec::new(),
            },
        }
    }

    /// A module hands up its light.
    fn module(&mut self, module: &Module) {
        if let Some(tallies) = self.tallies.as_deref_mut() {
            tallies.modules.push(ModuleTally::default());
        }
        if let Some(kind) = self.plan.kinds.get(module.kind) {
            self.light.push(module.up(kind, self.sky, self.rays));
        }
    }

    /// The modules handed up since a string or micro-inverter last took its own, which the next
    /// takes.
    fn claim(&mut self) -> std::ops::Range<usize> {
        let end = self
            .tallies
            .as_deref()
            .map_or(0, |tallies| tallies.modules.len());
        let from = std::mem::replace(&mut self.claimed, end);
        from..end
    }

    /// An optimizer takes its modules' light and hands it up behind it.
    fn optimizer(&mut self, optimizer: &Optimizer) {
        let from = self.light.len().saturating_sub(optimizer.modules);
        let below: Vec<Dc> = self.light.drain(from..).collect();
        if let Some(kind) = self.plan.kinds.get(optimizer.kind) {
            self.light.push(optimizer.up(kind, below));
        }
    }

    /// A string takes its modules' light and hands up its curve.
    fn string(&mut self, string: &Str) {
        let range = self.claim();
        let (from, below) = last(&self.light, string.modules);
        let kind = string.kind.and_then(|kind| self.plan.kinds.get(kind));
        let mut stages = Tally::default();
        let tallying = self.tallies.as_deref_mut().map(|tallies| Tallying {
            stages: &mut stages,
            modules: tallies.modules.get_mut(range.clone()).unwrap_or_default(),
        });
        self.curves.push(string.up(kind, below, tallying));
        self.ranges.push(range);
        self.light.truncate(from);
        if let Some(tallies) = self.tallies.as_deref_mut() {
            tallies.strings.push(stages);
        }
    }

    /// An input takes its strings' curves, finds its operating point, hands it back down to
    /// them and its watts on up.
    fn input(&mut self, input: &Mppt) {
        let (from, parallel) = last(&self.curves, input.strings);
        let (point, free) = input.up(parallel, self.tallies.is_some());
        let shares = parallel.iter().map(|curve| Str::down(curve, point));
        self.step.strings.extend(shares);
        if let Some(tallies) = self.tallies.as_deref_mut() {
            tallies.free.push(free.power);
            let ranges = self.ranges.get(from..).unwrap_or_default();
            for (curve, range) in parallel.iter().zip(ranges) {
                let modules = tallies.modules.get_mut(range.clone()).unwrap_or_default();
                split(curve, modules, (point, free), input.limits.is_some());
            }
        }
        self.curves.truncate(from);
        self.ranges.truncate(from);
        let tracked = Tracked::from(point);
        self.watts.push(tracked.power);
        self.step.inputs.push(tracked);
    }

    /// An inverter takes its inputs' watts.
    fn inverter(&mut self, inverter: &Inverter) {
        let (from, inputs) = last(&self.watts, inverter.inputs);
        self.step.inverters.push(Inverter::up(inputs));
        self.watts.truncate(from);
    }

    /// A micro-inverter takes its modules' light and hands up its AC watts.
    fn micro_inverter(&mut self, micro: &MicroInverter) {
        let range = self.claim();
        let (from, below) = last(&self.light, micro.modules);
        let mut tally = Tallied::default();
        let tallying = self.tallies.as_deref_mut().map(|tallies| {
            (
                &mut tally,
                tallies.modules.get_mut(range).unwrap_or_default(),
            )
        });
        let watts = self
            .plan
            .kinds
            .get(micro.kind)
            .map_or((0.0, 0.0), |kind| micro.up(kind, below, tallying));
        self.light.truncate(from);
        if let Some(tallies) = self.tallies.as_deref_mut() {
            tallies.micro_inverters.push(tally);
        }
        self.ac.push(watts.1);
        self.step.micro_inverters.push(watts);
    }

    /// An AC circuit takes its micro-inverters' AC watts.
    fn ac_circuit(&mut self, circuit: &AcCircuit) {
        let (from, micro_inverters) = last(&self.ac, circuit.micro_inverters);
        self.step.ac_circuits.push(AcCircuit::up(micro_inverters));
        self.ac.truncate(from);
    }
}

/// Sets each of `curve`'s modules' watts at its input's peak free of limits and where it runs,
/// the same point where it has no `limits`.
fn split(
    curve: &Curve,
    modules: &mut [ModuleTally],
    (point, free): (Option<Point>, Free),
    limits: bool,
) {
    let at_free = free.voltage * curve.current(free.voltage);
    curve.split((free.voltage, at_free), modules, |m| &mut m.free);
    if !limits {
        for module in modules.iter_mut() {
            module.actual = module.free;
        }
        return;
    }
    let Some(point) = point else {
        return;
    };
    let at = Str::down(curve, Some(point));
    curve.split((point.voltage, at), modules, |m| &mut m.actual);
}

/// Each string's modules among the plan's with what its own loss leaves of its current, then
/// each micro-inverter's.
pub type ModuleRanges = (
    Vec<(std::ops::Range<usize>, f64)>,
    Vec<std::ops::Range<usize>>,
);

/// The last `count` of what a kind handed up, which its parent takes.
fn last<T>(handed: &[T], count: usize) -> (usize, &[T]) {
    let from = handed.len().saturating_sub(count);
    (from, handed.get(from..).unwrap_or_default())
}

impl Nodes {
    /// A layout's plan: its inverters, inputs, strings and modules in the layout's order.
    pub fn of(layout: &Layout) -> Self {
        let mut plan = Builder::default();
        for inverter in &layout.inverters {
            for input in &inverter.inputs {
                plan.input(input);
            }
            plan.inverter(inverter.ac, inverter.inputs.len());
        }
        plan.finish()
    }

    /// The plan under `sky` and what `rays` let reach its modules, tallying into `tallies`, if
    /// any, which it clears first.
    pub fn step(&self, sky: &Sky, rays: Rays, mut tallies: Option<&mut Tallies>) -> Step {
        if let Some(tallies) = tallies.as_deref_mut() {
            tallies.strings.clear();
            tallies.free.clear();
            tallies.micro_inverters.clear();
            tallies.modules.clear();
        }
        let mut walk = Walk::over(self, sky, rays, tallies);
        for node in &self.order {
            match node {
                Node::Module(module) => walk.module(module),
                Node::Optimizer(optimizer) => walk.optimizer(optimizer),
                Node::String(string) => walk.string(string),
                Node::Input(input) => walk.input(input),
                Node::Inverter(inverter) => walk.inverter(inverter),
                Node::MicroInverter(micro) => walk.micro_inverter(micro),
                Node::AcCircuit(circuit) => walk.ac_circuit(circuit),
            }
        }
        walk.step
    }

    /// Each string's curve under `sky`, in plan order: a step's first half, for a profile.
    #[cfg(test)]
    pub fn curves(&self, sky: &Sky, rays: Rays) -> Vec<Curve> {
        let mut walk = Walk::over(self, sky, rays, None);
        for node in &self.order {
            match node {
                Node::Module(module) => walk.module(module),
                Node::Optimizer(optimizer) => walk.optimizer(optimizer),
                Node::String(string) => walk.string(string),
                Node::Input(_)
                | Node::Inverter(_)
                | Node::MicroInverter(_)
                | Node::AcCircuit(_) => {}
            }
        }
        walk.curves
    }

    /// `step` as the layout this plan was compiled from nests it.
    pub fn nested(&self, step: &Step) -> Estimate {
        let (mut strings, mut tracked) = (step.strings.iter(), step.inputs.iter());
        let mut powers = step.inverters.iter();
        let mut inputs = Vec::new();
        let mut inverters = Vec::new();
        for node in &self.order {
            match node {
                Node::Module(_)
                | Node::Optimizer(_)
                | Node::String(_)
                | Node::MicroInverter(_)
                | Node::AcCircuit(_) => {}
                Node::Input(input) => {
                    let at = tracked.next().copied().unwrap_or_default();
                    inputs.push(InputEstimate {
                        current: at.current,
                        voltage: at.voltage,
                        power: at.power,
                        strings: strings.by_ref().take(input.strings).copied().collect(),
                    });
                }
                Node::Inverter(_) => inverters.push(InverterEstimate {
                    power: powers.next().copied().unwrap_or_default(),
                    inputs: std::mem::take(&mut inputs),
                }),
            }
        }
        Estimate { inverters }
    }

    /// Its modules with their types, in plan order: a row of the shading table.
    pub fn modules(&self) -> impl Iterator<Item = (&ModuleType, &Module)> {
        self.order.iter().filter_map(|node| match node {
            Node::Module(module) => {
                let kind = self.kinds.get(module.kind)?;
                Some((&kind.datasheet, module))
            }
            Node::Optimizer(_)
            | Node::String(_)
            | Node::Input(_)
            | Node::Inverter(_)
            | Node::MicroInverter(_)
            | Node::AcCircuit(_) => None,
        })
    }

    /// Each module node's place among its plant's modules, in plan order, where it was compiled
    /// from one.
    pub fn placed(&self) -> &[Option<usize>] {
        &self.placed
    }

    /// How many substrings its modules have: a row's width.
    pub const fn substrings(&self) -> usize {
        self.substrings
    }

    /// Its strings, in plan order.
    pub fn strings(&self) -> impl Iterator<Item = &Str> {
        self.order.iter().filter_map(|node| match node {
            Node::String(string) => Some(string),
            Node::Module(_)
            | Node::Optimizer(_)
            | Node::Input(_)
            | Node::Inverter(_)
            | Node::MicroInverter(_)
            | Node::AcCircuit(_) => None,
        })
    }

    /// Its inputs, in plan order.
    pub fn inputs(&self) -> impl Iterator<Item = &Mppt> {
        self.order.iter().filter_map(|node| match node {
            Node::Input(input) => Some(input),
            Node::Module(_)
            | Node::Optimizer(_)
            | Node::String(_)
            | Node::Inverter(_)
            | Node::MicroInverter(_)
            | Node::AcCircuit(_) => None,
        })
    }

    /// Its inverters, in plan order, each with how many strings are on its inputs.
    pub fn inverters(&self) -> impl Iterator<Item = (&Inverter, usize)> {
        let mut strings = 0;
        self.order.iter().filter_map(move |node| match node {
            Node::Input(input) => {
                strings += input.strings;
                None
            }
            Node::Inverter(inverter) => Some((inverter, std::mem::take(&mut strings))),
            Node::Module(_)
            | Node::Optimizer(_)
            | Node::String(_)
            | Node::MicroInverter(_)
            | Node::AcCircuit(_) => None,
        })
    }

    /// Its micro-inverters, in plan order.
    pub fn micro_inverters(&self) -> impl Iterator<Item = &MicroInverter> {
        self.order.iter().filter_map(|node| match node {
            Node::MicroInverter(micro) => Some(micro),
            Node::Module(_)
            | Node::Optimizer(_)
            | Node::String(_)
            | Node::Input(_)
            | Node::Inverter(_)
            | Node::AcCircuit(_) => None,
        })
    }

    /// Its AC circuits, in plan order, each with how many micro-inverters it holds.
    pub fn ac_circuits(&self) -> impl Iterator<Item = &AcCircuit> {
        self.order.iter().filter_map(|node| match node {
            Node::AcCircuit(circuit) => Some(circuit),
            Node::Module(_)
            | Node::Optimizer(_)
            | Node::String(_)
            | Node::Input(_)
            | Node::Inverter(_)
            | Node::MicroInverter(_) => None,
        })
    }

    /// Where each string's modules stand among the plan's, in plan order, with what its own loss
    /// leaves of its current; then each micro-inverter's.
    pub fn module_ranges(&self) -> ModuleRanges {
        let (mut strings, mut micro_inverters) = (Vec::new(), Vec::new());
        let (mut from, mut end) = (0, 0);
        for node in &self.order {
            match node {
                Node::Module(_) => end += 1,
                Node::String(string) => {
                    strings.push((from..end, 1.0 - string.loss / 100.0));
                    from = end;
                }
                Node::MicroInverter(_) => {
                    micro_inverters.push(from..end);
                    from = end;
                }
                Node::Optimizer(_) | Node::Input(_) | Node::Inverter(_) | Node::AcCircuit(_) => {}
            }
        }
        (strings, micro_inverters)
    }

    /// Where each string's substrings start among the plan's, and where the last ends.
    pub fn string_starts(&self) -> Vec<usize> {
        let mut starts = vec![0];
        let mut end = 0;
        for node in &self.order {
            match node {
                Node::Module(module) => {
                    let parts = self.kinds.get(module.kind).map_or(1, Kind::parts);
                    end += usize::from(parts) * module.like as usize;
                }
                Node::String(_) => starts.push(end),
                Node::Optimizer(_)
                | Node::Input(_)
                | Node::Inverter(_)
                | Node::MicroInverter(_)
                | Node::AcCircuit(_) => {}
            }
        }
        starts
    }
}
