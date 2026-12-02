//! The flat plan (ADR 34): a plant's primitives compiled once into nodes of a closed set of kinds,
//! each after those it reads. A step walks them once: curves pass up from the modules, an MPPT
//! input finds its operating point and hands it back down to its strings, and power passes on up. A
//! micro-inverter tracks its own modules and hands AC power up to its AC circuit. The battery, the
//! meter and the grid are no kinds: they are a dispatch of their own.

use crate::ac_circuit::AcCircuit;
use crate::inverter::Inverter;
use crate::kept::Digest;
use crate::micro_inverter::{MicroInverter, Tallied};
use crate::module::{Dc, Kind, Module, Planes, Rays};
use crate::mppt::{Mppt, Operating, Point};
use crate::optimizer::{Converter, Optimizer};
use crate::string::{Curve, ModuleTally, Str, Tally, Tallying};
use crate::{AcSide, ModuleType, MpptLimits, Place, Plane, Sky};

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
    /// The step's planes' light.
    planes: Planes,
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
            planes: Planes(Vec::new()),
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
            let light = module.up(kind, self.sky, self.rays, &mut self.planes);
            self.light.push(light);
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
        let operating = input.up(parallel, self.tallies.is_some());
        let point = operating.point;
        let shares = (0..parallel.len()).map(|k| Str::down(at(&operating.currents, k), point));
        self.step.strings.extend(shares);
        if let Some(tallies) = self.tallies.as_deref_mut() {
            tallies.free.push(operating.free.power);
            let ranges = self.ranges.get(from..).unwrap_or_default();
            for (k, (curve, range)) in parallel.iter().zip(ranges).enumerate() {
                let modules = tallies.modules.get_mut(range.clone()).unwrap_or_default();
                split(curve, modules, (&operating, k), input.limits.is_some());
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

/// The `k`th of `currents`, none where there is none.
fn at(currents: &[f64], k: usize) -> f64 {
    currents.get(k).copied().unwrap_or(0.0)
}

/// Sets each of the `k`th string's modules' watts, `curve`'s, at its input's peak free of limits
/// and where it runs, the same point where it has no `limits`.
fn split(
    curve: &Curve,
    modules: &mut [ModuleTally],
    (operating, k): (&Operating, usize),
    limits: bool,
) {
    let free_current = at(&operating.free_currents, k);
    let at_free = operating.free.voltage * free_current;
    curve.split((free_current, at_free), modules, |m| &mut m.free);
    if !limits {
        for module in modules.iter_mut() {
            module.actual = module.free;
        }
        return;
    }
    let Some(point) = operating.point else {
        return;
    };
    let current = at(&operating.currents, k);
    let watts = Str::down(current, Some(point));
    curve.split((current, watts), modules, |m| &mut m.actual);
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

/// A part of a plan a step walks alone (ADR 37, #998): an MPPT input with its strings and their
/// modules, or a micro-inverter with its modules. It reads nothing of another unit, so a year's
/// run keeps each one's watts apart.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unit {
    /// Its nodes, in the order a step walks them.
    pub nodes: std::ops::Range<usize>,
    /// Its modules among the plan's.
    pub modules: std::ops::Range<usize>,
    /// Its strings among the plan's; none for a micro-inverter.
    pub strings: std::ops::Range<usize>,
    pub kind: UnitKind,
}

/// Which input or micro-inverter of the plan a unit is, in plan order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UnitKind {
    Input(usize),
    MicroInverter(usize),
}

impl Nodes {
    /// The plan under `sky` and what `rays` let reach its modules, tallying into `tallies`, if
    /// any, which it clears first.
    pub fn step(&self, sky: &Sky, rays: Rays, tallies: Option<&mut Tallies>) -> Step {
        self.walk(0..self.order.len(), sky, rays, tallies)
    }

    /// The same over `nodes` alone, which must hold whole units and what takes them.
    pub fn walk(
        &self,
        nodes: std::ops::Range<usize>,
        sky: &Sky,
        rays: Rays,
        mut tallies: Option<&mut Tallies>,
    ) -> Step {
        if let Some(tallies) = tallies.as_deref_mut() {
            tallies.strings.clear();
            tallies.free.clear();
            tallies.micro_inverters.clear();
            tallies.modules.clear();
        }
        let mut walk = Walk::over(self, sky, rays, tallies);
        for node in self.order.get(nodes).unwrap_or_default() {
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

    /// Its units, in plan order: each input, then each micro-inverter.
    pub fn units(&self) -> Vec<Unit> {
        let mut units = Vec::new();
        let (mut from, mut modules, mut strings) = (0, 0..0, 0..0);
        let (mut inputs, mut micro_inverters) = (0, 0);
        for (at, node) in self.order.iter().enumerate() {
            let kind = match node {
                Node::Module(_) => {
                    modules.end += 1;
                    continue;
                }
                Node::String(_) => {
                    strings.end += 1;
                    continue;
                }
                Node::Optimizer(_) => continue,
                Node::Input(_) => UnitKind::Input(inputs),
                Node::MicroInverter(_) => UnitKind::MicroInverter(micro_inverters),
                Node::Inverter(_) | Node::AcCircuit(_) => {
                    from = at + 1;
                    continue;
                }
            };
            match kind {
                UnitKind::Input(_) => inputs += 1,
                UnitKind::MicroInverter(_) => micro_inverters += 1,
            }
            units.push(Unit {
                nodes: from..at + 1,
                modules: modules.clone(),
                strings: strings.clone(),
                kind,
            });
            from = at + 1;
            modules = modules.end..modules.end;
            strings = strings.end..strings.end;
        }
        units
    }

    /// Feeds `digest` what a step reads of `nodes`: each node with what it holds by value, its
    /// module type's datasheet in place of where the plan lists it.
    pub fn describe(&self, nodes: std::ops::Range<usize>, digest: &mut Digest) {
        let datasheet = |kind: usize| self.kinds.get(kind).map(|kind| &kind.datasheet);
        for node in self.order.get(nodes).unwrap_or_default() {
            match node {
                Node::Module(module) => {
                    let Module {
                        kind,
                        plane,
                        place,
                        like,
                        ..
                    } = module;
                    digest.of(&("module", datasheet(*kind), plane, place, like));
                }
                Node::Optimizer(Optimizer {
                    kind,
                    converter,
                    modules,
                }) => {
                    digest.of(&("optimizer", datasheet(*kind), converter, modules));
                }
                Node::String(Str {
                    kind,
                    loss,
                    modules,
                }) => {
                    digest.of(&("string", kind.and_then(datasheet), loss, modules));
                }
                Node::Input(Mppt { limits, strings }) => {
                    digest.of(&("input", limits, strings));
                }
                Node::MicroInverter(MicroInverter {
                    kind,
                    inputs,
                    series,
                    modules,
                    ..
                }) => {
                    digest.of(&("micro-inverter", datasheet(*kind), inputs, series, modules));
                }
                Node::Inverter(_) | Node::AcCircuit(_) => {
                    digest.of(&node);
                }
            }
        }
    }

    /// Where `modules` of its modules' substrings stand among its substrings.
    pub fn substrings_of(&self, modules: std::ops::Range<usize>) -> std::ops::Range<usize> {
        let mut spans = self
            .order
            .iter()
            .filter_map(|node| match node {
                Node::Module(module) => {
                    let parts = self.kinds.get(module.kind).map_or(1, Kind::parts);
                    let like = usize::try_from(module.like).unwrap_or(usize::MAX);
                    Some(module.first..module.first + usize::from(parts) * like)
                }
                Node::Optimizer(_)
                | Node::String(_)
                | Node::Input(_)
                | Node::Inverter(_)
                | Node::MicroInverter(_)
                | Node::AcCircuit(_) => None,
            })
            .skip(modules.start)
            .take(modules.len());
        let first = spans.next();
        let end = spans
            .last()
            .or_else(|| first.clone())
            .map_or(0, |span| span.end);
        first.map_or(0..0, |first| first.start..end)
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
