//! The string kind of the plan (ADR 34): its modules' substrings in series behind bypass diodes,
//! plus the power its optimizers deliver whatever the current, as one current-voltage curve.

use crate::diode::{BYPASS_DROP, Diode};
use crate::module::{Dc, Kind, LIGHT, Lit};
use crate::mppt::Point;
use crate::optimizer::Own;
use crate::{COLD, ModuleType, Warning, open_circuit_voltage};

/// Substrings at one temperature whose effective irradiance lies within this share above the
/// dimmest of them share one circuit: each distinct circuit costs a diode solve wherever the
/// curve is read.
const MERGE: f64 = 0.02;
/// Points per module's own curve before refining; a shaded curve has one peak per shade level.
const SAMPLES: u32 = 128;
/// Currents a string's curve is solved at, spread evenly from none to its highest, beside its
/// circuits' knees (ADR 17, amended for #1008).
const SPREAD: u32 = 4;
/// Where a circuit's curve bends towards its photocurrent, as shares of it: its peak lies among
/// them.
const KNEES: [f64; 6] = [0.86, 0.93, 0.97, 0.985, 0.995, 1.0];
/// Powers this close are equal: an optimized string delivers the same at any current.
pub const TIE: f64 = 1e-12;
/// The most exact steps that refine a peak read off the solved points (ADR 17, amended for
/// #1008): Newton's method lands a smooth peak in two or three; a weak substring's knee may take
/// more.
pub const STEPS: usize = 8;
/// How near a refined peak is sought, relative to where it lies.
const NEAR_PEAK: f64 = 1e-9;
/// How many solved points a refined peak may climb past, where the points misplaced it.
const SHIFTS: usize = 3;

/// How near a module's own peak current is sought, relative: its curve may bend sharply there,
/// where an optimizer's bounds meet.
const OWN: f64 = 1e-13;

#[cfg(test)]
thread_local! {
    /// Each substring its own circuit: the reference merging is measured against.
    pub static EXACT: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
}

/// A string of a plan: what hands it its modules' light is the nodes just before it.
#[derive(Debug)]
pub struct Str {
    /// Its modules' type, among the plan's; none for a string without one, which gives nothing.
    pub kind: Option<usize>,
    /// Wiring, soiling and mismatch on its current, in %.
    pub loss: f64,
    /// How many of the nodes before it hand it their light.
    pub modules: usize,
}

impl Str {
    /// Its curve upward: its modules' substrings in series, as `below` hands them up, its stages
    /// of the loss chain and its modules' own added to `tally`, if any.
    pub fn up(&self, kind: Option<&Kind>, below: &[Dc], tally: Option<Tallying>) -> Curve {
        Curve::series(kind, 1.0 - self.loss / 100.0, below, tally)
    }

    /// Its operating point downward: the watts it carries of its input's at `point`, split by
    /// its `current` there after its loss.
    pub fn down(current: f64, point: Option<Point>) -> f64 {
        match point {
            // Its share first: a string alone on its input carries all of it, to the bit.
            Some(point) if point.total > 0.0 => {
                point.voltage * point.flowing * (current / point.total)
            }
            _ => 0.0,
        }
    }

    /// Its own check: whether `modules` of `module` in series, the plant's `string`th string,
    /// exceed `limit`, their inverter's maximum DC input voltage, open at −10 °C.
    pub fn check(string: usize, module: &ModuleType, modules: u16, limit: f64) -> Option<Warning> {
        let volts = open_circuit_voltage(module, modules, COLD);
        (volts > limit).then_some(Warning::Open {
            string,
            volts,
            limit,
        })
    }
}

/// Equal substrings and how many of them.
type Group = (Diode, u32);

/// A string under one sky.
pub struct Curve {
    /// Lit substrings by their circuit.
    groups: Vec<Group>,
    /// Substrings without light, bypassed at any current.
    dark: u32,
    /// What its optimizers that nothing bounds deliver, in watts.
    optimized: f64,
    /// Each of its other optimizers.
    bounded: Vec<Bounded>,
    /// The highest current it carries, before the loss.
    pub top: f64,
    /// What the loss leaves, of 1.
    keep: f64,
    /// Its current and voltage before the loss at each sample, from no current up to `top`.
    sampled: Vec<(f64, f64)>,
    /// Its plain substrings' volts at each sample, without its optimizers'.
    plain: Vec<f64>,
    /// How its voltage parts among its modules, where it was tallied.
    shares: Shares,
}

/// How a string's voltage at a current parts among its modules: what splits its watts among
/// them (ADR 37).
#[derive(Default)]
struct Shares {
    /// Its plain substrings' circuits, none in the dark.
    circuits: Vec<Option<Diode>>,
    /// Each of its modules, as its tally holds them.
    held: Vec<Held>,
}

/// What a module's voltage is made of.
enum Held {
    /// Its substrings' circuits, among the string's plain ones.
    Plain(Vec<usize>),
    /// Its share of its optimizer's voltage.
    Behind { unit: Unit, share: f64 },
}

/// An optimizer as one unit of its string's curve.
#[derive(Clone, Copy)]
enum Unit {
    /// Delivering its watts at any current.
    Unbounded(f64),
    /// One of the curve's bounded optimizers.
    Bounded(usize),
    /// Delivering nothing.
    Dark,
}

/// An optimizer whose output a limit bounds: what it delivers is its own power at any current
/// up to its maximum output current, within its maximum output voltage, which for one that only
/// bucks is also its input's voltage at its peak. Past its current it is bypassed.
struct Bounded {
    power: f64,
    max_voltage: f64,
    max_current: f64,
}

impl Bounded {
    /// Volts at `current` amperes: never rising with the current.
    fn voltage(&self, current: f64) -> f64 {
        if current > self.max_current || self.power <= 0.0 {
            return 0.0;
        }
        (self.power / current).min(self.max_voltage)
    }
}

/// A string's watts at each stage of the loss chain before its own curve (ADR 17).
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Tally {
    /// Light at the datasheet's efficiency: on the planes, past the horizon, past the scene's
    /// beam shade, past its diffuse shade, through the glass, past the dirt.
    pub light: [f64; LIGHT],
    /// Every lit substring at its own maximum power point at 25 °C, then at its cells'
    /// temperature, then after the string's loss.
    pub cool: f64,
    pub warm: f64,
    pub kept: f64,
}

impl Tally {
    /// Several tallies added stage by stage.
    pub fn sum(tallies: &[Self]) -> Self {
        tallies.iter().fold(Self::default(), |sum, t| Self {
            light: std::array::from_fn(|n| {
                sum.light.get(n).copied().unwrap_or(0.0) + t.light.get(n).copied().unwrap_or(0.0)
            }),
            cool: sum.cool + t.cool,
            warm: sum.warm + t.warm,
            kept: sum.kept + t.kept,
        })
    }
}

/// A module's watts at each stage of the loss chain that arises in it, as [`Tally`] holds a
/// string's, and what it delivers at its input's operating point free of limits and at the one
/// it runs at: its string's watts there by its share of the string's voltage (ADR 37).
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct ModuleTally {
    pub light: [f64; LIGHT],
    pub cool: f64,
    pub warm: f64,
    pub free: f64,
    pub actual: f64,
}

/// What a string's curve tallies: its stages, and its modules' own, in its order.
pub struct Tallying<'a> {
    pub stages: &'a mut Tally,
    pub modules: &'a mut [ModuleTally],
}

/// Solves a string's substrings at their own maximum power points for its tally.
struct Owner<'a> {
    reference: &'a Diode,
    module: &'a ModuleType,
    /// Each substring's datasheet watts per W/m².
    nominal: f64,
    keep: f64,
    /// Solved: the own maximum power at 25 °C and at the cells' temperature by effective
    /// irradiance and cell temperature, so substrings alike are solved once.
    owns: Vec<((u64, u64), f64, f64)>,
}

impl Owner<'_> {
    /// Adds a module's substrings' light, `lit`, to `tally`.
    fn light(&self, tally: &mut Tally, lit: &Lit) {
        for part in &lit.parts {
            for (sum, light) in tally.light.iter_mut().zip(part.light) {
                *sum += self.nominal * light;
            }
        }
    }

    /// Adds a module's substrings' light, `lit`, to its `module` tally.
    fn module_light(&self, module: &mut ModuleTally, parts: &[crate::module::Part]) {
        for part in parts {
            for (sum, light) in module.light.iter_mut().zip(part.light) {
                *sum += self.nominal * light;
            }
        }
    }

    /// Adds each of a string's substrings at its circuit's own maximum power points to its
    /// module's tally: substring `k` shares `shared[members[k]]` and lies in `modules[of[k]]`.
    fn attribute(
        &mut self,
        shared: &[Shared],
        (members, of): (&[usize], &[usize]),
        modules: &mut [ModuleTally],
    ) {
        for (&circuit, &module) in members.iter().zip(of) {
            let (Some(circuit), Some(module)) = (shared.get(circuit), modules.get_mut(module))
            else {
                continue;
            };
            let (cool, warm) = self.own(circuit);
            module.cool += cool;
            module.warm += warm;
        }
    }

    /// Adds substrings, by the circuits they share, at their own maximum power points to `tally`.
    fn add(&mut self, tally: Option<&mut Tally>, shared: &[Shared]) {
        let Some(tally) = tally else {
            return;
        };
        for circuit in shared {
            let (cool, warm) = self.own(circuit);
            let count = f64::from(circuit.count);
            tally.cool += count * cool;
            tally.warm += count * warm;
            tally.kept += (self.keep * count) * warm;
        }
    }

    /// A shared circuit's own maximum power at 25 °C and at its cells' temperature.
    fn own(&mut self, shared: &Shared) -> (f64, f64) {
        let Some(circuit) = shared.circuit else {
            return (0.0, 0.0);
        };
        let key = (shared.effective.to_bits(), shared.cell.to_bits());
        if let Some(&(_, cool, warm)) = self.owns.iter().find(|(k, _, _)| *k == key) {
            return (cool, warm);
        }
        let parts = self.module.bypass_diodes.max(1);
        let cool = self
            .reference
            .substring(self.module, parts, shared.effective, STC_CELL)
            .map_or(0.0, |d| peak_power(&d));
        let warm = peak_power(&circuit);
        self.owns.push((key, cool, warm));
        (cool, warm)
    }
}

/// What a string's curve gathers of its modules as it walks them: its stages and its modules'
/// own where it tallies, and its plain substrings, merged across its modules once all are in.
struct Gather<'a, 'o> {
    owner: Owner<'o>,
    stages: Option<&'a mut Tally>,
    modules: Option<&'a mut [ModuleTally]>,
    /// A module's substrings.
    parts: usize,
    plain: Vec<(f64, f64)>,
    /// Each plain substring's module.
    plain_of: Vec<usize>,
    held: Vec<Held>,
}

impl Gather<'_, '_> {
    /// Takes one unit of the string, a module or an optimizer's modules, `dc`, into `curve`.
    fn unit(&mut self, curve: &mut Curve, dc: &Dc) {
        let first = self.held.len();
        for _ in 0..dc.like {
            self.light(dc, first);
            match &dc.own {
                Some(own) => self.behind(curve, own, (first, dc.lit.parts.len())),
                None => self.plain(dc, first),
            }
        }
        if let Some(modules) = self.modules.as_deref() {
            shares_behind(&mut self.held, first, modules);
        }
    }

    /// Adds `dc`'s light to the stages and to its modules' from `first`.
    fn light(&mut self, dc: &Dc, first: usize) {
        if let Some(stages) = self.stages.as_deref_mut() {
            self.owner.light(stages, &dc.lit);
        }
        let Some(modules) = self.modules.as_deref_mut() else {
            return;
        };
        let chunks = dc.lit.parts.chunks(self.parts);
        for (module, chunk) in modules.iter_mut().skip(first).zip(chunks) {
            self.owner.module_light(module, chunk);
        }
    }

    /// Takes an optimizer's modules from `first`, `substrings` of them, at their own peaks.
    fn behind(&mut self, curve: &mut Curve, own: &Own, (first, substrings): (usize, usize)) {
        self.owner.add(self.stages.as_deref_mut(), &own.shared);
        if let Some(modules) = self.modules.as_deref_mut() {
            let of: Vec<usize> = (0..own.members.len())
                .map(|k| first + k / self.parts)
                .collect();
            self.owner
                .attribute(&own.shared, (&own.members, &of), modules);
        }
        let unit = curve.behind(own);
        if self.held.len() == first {
            let count = substrings / self.parts;
            self.held
                .extend((0..count).map(|_| Held::Behind { unit, share: 0.0 }));
        }
    }

    /// Takes a plain module, its place `first`, whose substrings merge with the string's.
    fn plain(&mut self, dc: &Dc, first: usize) {
        self.plain.extend(dc.lit.lights());
        self.plain_of
            .extend(std::iter::repeat_n(first, dc.lit.parts.len()));
        if self.held.len() == first {
            self.held.push(Held::Plain(Vec::new()));
        }
    }

    /// Merges the plain substrings into circuits and adds them to `curve`, tallied.
    fn finish(mut self, curve: &mut Curve) {
        let (reference, module) = (self.owner.reference, self.owner.module);
        let (shared, members) = circuits(reference, module, &self.plain);
        self.owner.add(self.stages, &shared);
        if let Some(modules) = self.modules {
            self.owner
                .attribute(&shared, (&members, &self.plain_of), modules);
            hold_plain(&mut self.held, &members, &self.plain_of);
            curve.shares = Shares {
                circuits: shared.iter().map(|circuit| circuit.circuit).collect(),
                held: self.held,
            };
        }
        curve.add_all(&shared);
    }
}

impl Curve {
    /// A string's curve from what its modules hand up, of type `kind` and keeping `keep` of its
    /// current, adding the string's stages of the loss chain and its modules' own to `tally`,
    /// if any.
    fn series(kind: Option<&Kind>, keep: f64, below: &[Dc], tally: Option<Tallying>) -> Self {
        let mut curve = Self::empty(keep);
        let Some((kind, reference)) = kind.and_then(|kind| Some((kind, kind.reference.as_ref()?)))
        else {
            return curve;
        };
        let module = &kind.datasheet;
        let (stages, modules) = tally.map_or((None, None), |tally| {
            (Some(tally.stages), Some(tally.modules))
        });
        let mut gather = Gather {
            owner: Owner {
                reference,
                module,
                nominal: module.vmp * module.imp / f64::from(kind.parts()) / 1000.0,
                keep,
                owns: Vec::new(),
            },
            stages,
            modules,
            parts: usize::from(kind.parts()),
            plain: Vec::new(),
            plain_of: Vec::new(),
            held: Vec::new(),
        };
        for dc in below {
            gather.unit(&mut curve, dc);
        }
        gather.finish(&mut curve);
        if curve.top > 0.0 {
            let currents = curve.solved_at();
            curve.plain = currents.iter().map(|&i| curve.plain_voltage(i)).collect();
            curve.sampled = currents
                .iter()
                .zip(&curve.plain)
                .map(|(&i, &plain)| (i, plain + curve.optimizers_voltage(i)))
                .collect();
        }
        curve
    }

    /// The currents its curve is solved at: a few spread from none to its highest, each
    /// circuit's knees and where its bypass diode takes over, and each bounded optimizer's
    /// knees, where its voltage limit stops binding and where it stops delivering.
    fn solved_at(&self) -> Vec<f64> {
        let top = self.top;
        let spread = (0..=SPREAD).map(|k| top * f64::from(k) / f64::from(SPREAD));
        let knees = self.groups.iter().flat_map(|(circuit, _)| {
            let bends = KNEES.map(|share| share * circuit.photocurrent);
            bends.into_iter().chain([circuit.bypassed()])
        });
        let bounded = self
            .bounded
            .iter()
            .flat_map(|b| [b.power / b.max_voltage, b.max_current]);
        let mut currents: Vec<f64> = spread
            .chain(knees)
            .chain(bounded)
            .filter(|i| i.is_finite() && (0.0..=top).contains(i))
            .collect();
        currents.sort_by(f64::total_cmp);
        currents.dedup();
        currents
    }

    /// Adds an optimizer's output, what its modules give at their peak, `own`, as which unit.
    fn behind(&mut self, own: &Own) -> Unit {
        let converter = own.converter;
        if converter.unbounded() {
            self.optimized += converter.efficiency * own.power;
            self.top = self.top.max(own.current);
            return Unit::Unbounded(converter.efficiency * own.power);
        }
        // In the dark it delivers nothing at any current.
        if own.power <= 0.0 {
            return Unit::Dark;
        }
        let bounded = Bounded {
            power: converter.efficiency * own.power,
            max_voltage: if converter.buck {
                converter.max_voltage.min(own.voltage)
            } else {
                converter.max_voltage
            },
            max_current: converter.max_current,
        };
        // It delivers its power down to its maximum voltage's current.
        let reach = bounded.max_current.min(bounded.power / bounded.max_voltage);
        self.top = self.top.max(own.current).max(reach);
        self.bounded.push(bounded);
        Unit::Bounded(self.bounded.len() - 1)
    }

    /// Sets each of its modules' `into` watts to the string's `watts` at `current` amperes, both
    /// after the loss, by its share of the string's voltage there; nothing where it was not
    /// tallied or carries nothing.
    pub fn split(
        &self,
        (current, watts): (f64, f64),
        modules: &mut [ModuleTally],
        into: fn(&mut ModuleTally) -> &mut f64,
    ) {
        if watts == 0.0 || self.keep <= 0.0 || self.shares.held.is_empty() {
            return;
        }
        let current = current / self.keep;
        // Each circuit solved once: a module sums its substrings' circuits.
        let circuits: Vec<f64> = self
            .shares
            .circuits
            .iter()
            .map(|circuit| match circuit {
                Some(circuit) => circuit.voltage(current),
                None if current > 0.0 => -BYPASS_DROP,
                None => 0.0,
            })
            .collect();
        let volts: Vec<f64> = self
            .shares
            .held
            .iter()
            .map(|held| self.voltage_of(held, (current, &circuits)))
            .collect();
        let sum: f64 = volts.iter().sum();
        if sum == 0.0 {
            return;
        }
        for (module, volts) in modules.iter_mut().zip(volts) {
            *into(module) = watts * volts / sum;
        }
    }

    /// One module's volts at `current` amperes before the loss, its plain circuits' at it being
    /// `circuits`.
    fn voltage_of(&self, held: &Held, (current, circuits): (f64, &[f64])) -> f64 {
        match held {
            Held::Plain(own) => own
                .iter()
                .map(|&k| circuits.get(k).copied().unwrap_or(0.0))
                .sum(),
            Held::Behind { unit, share } => {
                let volts = match unit {
                    Unit::Unbounded(watts) if current > 0.0 => watts / current,
                    Unit::Bounded(k) => self.bounded.get(*k).map_or(0.0, |b| b.voltage(current)),
                    Unit::Unbounded(_) | Unit::Dark => 0.0,
                };
                share * volts
            }
        }
    }

    /// The current and the power at the maximum power point of substrings in series, by the
    /// circuits they share: a module on its own.
    pub fn peak_of(shared: &[Shared]) -> (f64, f64) {
        let mut own = Self::empty(1.0);
        own.add_all(shared);
        own.peak_of_own()
    }

    const fn empty(keep: f64) -> Self {
        Self {
            groups: Vec::new(),
            dark: 0,
            optimized: 0.0,
            bounded: Vec::new(),
            top: 0.0,
            keep,
            sampled: Vec::new(),
            plain: Vec::new(),
            shares: Shares {
                circuits: Vec::new(),
                held: Vec::new(),
            },
        }
    }

    fn add_all(&mut self, shared: &[Shared]) {
        for circuit in shared {
            self.add(circuit.circuit, circuit.count);
        }
    }

    fn add(&mut self, diode: Option<Diode>, count: u32) {
        if count == 0 {
            return;
        }
        let Some(diode) = diode else {
            self.dark += count;
            return;
        };
        self.top = self.top.max(diode.photocurrent);
        match self.groups.iter_mut().find(|(d, _)| same(d, &diode)) {
            Some((_, n)) => *n += count,
            None => self.groups.push((diode, count)),
        }
    }

    /// A module's own maximum power point: its current and power.
    fn peak_of_own(&self) -> (f64, f64) {
        let power = |i: f64| i * self.voltage(i);
        let current = peak(&samples(self.top), &power, |_| true, OWN);
        (current, power(current).max(0.0))
    }

    /// Volts at `current` amperes before the loss.
    #[must_use]
    pub fn voltage(&self, current: f64) -> f64 {
        self.plain_voltage(current) + self.optimizers_voltage(current)
    }

    /// Its plain substrings' volts at `current` amperes, lit or bypassed.
    fn plain_voltage(&self, current: f64) -> f64 {
        let plain: f64 = self
            .groups
            .iter()
            .map(|(d, n)| f64::from(*n) * d.voltage(current))
            .sum();
        let bypassed = if current > 0.0 {
            f64::from(self.dark) * BYPASS_DROP
        } else {
            0.0
        };
        plain - bypassed
    }

    /// Its optimizers' volts at `current` amperes.
    fn optimizers_voltage(&self, current: f64) -> f64 {
        let optimizers = if self.optimized > 0.0 {
            self.optimized / current
        } else {
            0.0
        };
        let bounded: f64 = self.bounded.iter().map(|b| b.voltage(current)).sum();
        optimizers + bounded
    }

    /// Its optimizers' watts at `current` amperes before the loss: exact in the current, never
    /// read off a chord.
    fn optimizers_power(&self, current: f64) -> f64 {
        let bounded: f64 = self
            .bounded
            .iter()
            .map(|b| current * b.voltage(current))
            .sum();
        self.optimized + bounded
    }

    /// The same and its slope, where no optimizer's limit bounds it: its volts then fall
    /// smoothly as the current rises.
    fn voltage_and_slope(&self, current: f64) -> (f64, f64) {
        let solved: Vec<(f64, f64)> = self
            .groups
            .iter()
            .map(|(d, n)| {
                let (volts, slope) = d.voltage_and_slope(current);
                (f64::from(*n) * volts, f64::from(*n) * slope)
            })
            .collect();
        let plain: f64 = solved.iter().map(|(volts, _)| volts).sum();
        let falling: f64 = solved.iter().map(|(_, slope)| slope).sum();
        let bypassed = if current > 0.0 {
            f64::from(self.dark) * BYPASS_DROP
        } else {
            0.0
        };
        let (optimizers, optimized) = if self.optimized > 0.0 {
            (
                self.optimized / current,
                -self.optimized / (current * current),
            )
        } else {
            (0.0, 0.0)
        };
        (plain - bypassed + optimizers, falling + optimized)
    }

    /// Amperes at `voltage`, after the loss.
    #[must_use]
    pub fn current(&self, voltage: f64) -> f64 {
        self.current_before(voltage) * self.keep
    }

    /// Amperes at `voltage`, before the loss: its exact curve, inverted.
    #[must_use]
    pub fn current_before(&self, voltage: f64) -> f64 {
        let (Some(&open), Some(&short)) = (self.sampled.first(), self.sampled.last()) else {
            return 0.0;
        };
        if voltage >= open.1 {
            return 0.0;
        }
        if voltage <= short.1 {
            return self.top;
        }
        // The voltage falls as the current rises: the samples on either side of it hold the
        // current, so the search starts a sample wide.
        let after = self.sampled.partition_point(|(_, v)| *v > voltage);
        let before = after.checked_sub(1).and_then(|k| self.sampled.get(k));
        let low = before.copied().unwrap_or(open);
        let high = self.sampled.get(after).copied().unwrap_or(short);
        let tolerance = 1e-13 * voltage.abs().max(1.0);
        let ends = [(low.0, low.1 - voltage), (high.0, high.1 - voltage)];
        if self.bounded.is_empty() {
            let excess = |i: f64| {
                let (volts, slope) = self.voltage_and_slope(i);
                (volts - voltage, slope)
            };
            newton(&excess, ends, tolerance)
        } else {
            let excess = |i: f64| self.voltage(i) - voltage;
            illinois(&excess, ends, tolerance)
        }
    }

    /// Amperes at `voltage`, after the loss, as its solved points have it: linear in the voltage
    /// between them (ADR 17, amended for #1008).
    #[must_use]
    pub fn interpolated(&self, voltage: f64) -> f64 {
        let (Some(&open), Some(&short)) = (self.sampled.first(), self.sampled.last()) else {
            return 0.0;
        };
        if voltage >= open.1 {
            return 0.0;
        }
        if voltage <= short.1 {
            return self.top * self.keep;
        }
        let after = self.sampled.partition_point(|(_, v)| *v > voltage);
        let (Some(&(i0, v0)), Some(&(i1, v1))) = (
            after.checked_sub(1).and_then(|k| self.sampled.get(k)),
            self.sampled.get(after),
        ) else {
            return 0.0;
        };
        (i0 + (i1 - i0) * (v0 - voltage) / (v0 - v1)) * self.keep
    }

    /// The voltages it was solved at, from no current up, its open circuit first.
    pub fn solved_voltages(&self) -> impl Iterator<Item = f64> + '_ {
        self.sampled.iter().map(|(_, v)| *v)
    }

    /// Whether an optimizer is among its units.
    #[must_use]
    pub fn optimized(&self) -> bool {
        self.optimized > 0.0 || !self.bounded.is_empty()
    }

    /// What the loss leaves of its current, of 1.
    #[must_use]
    pub const fn keep(&self) -> f64 {
        self.keep
    }

    /// Its peak alone between the currents `low` and `high` before the loss: the current there,
    /// its volts and its watts after the loss. Its plain substrings' volts are linear between
    /// its solved points, so its watts are a quadratic in the current on each segment between
    /// them, peaking in closed form; its optimizers' watts are exact. Ties go to the highest
    /// current. One plain circuit keeps its exact peak (ADR 17, amended for #1008).
    #[must_use]
    pub fn peak_alone(&self, (low, high): (f64, f64)) -> (f64, f64, f64) {
        if let Some((circuit, count)) = self.one_circuit() {
            // Its power is concave in the current: held to the span, its peak is at the nearer end.
            let current = circuit.peak().clamp(low, high);
            let volts = count * circuit.voltage(current);
            return (current, volts, volts * current * self.keep);
        }
        let mut ends: Vec<f64> = self
            .sampled
            .iter()
            .map(|(i, _)| *i)
            .filter(|&i| i > low && i < high)
            .collect();
        ends.insert(0, low);
        ends.push(high);
        ends.dedup();
        let watts = |i: f64| (i * self.plain_at(i) + self.optimizers_power(i)) * self.keep;
        let mut best = (f64::NAN, f64::NEG_INFINITY);
        let mut consider = |i: f64| {
            let volts = self.plain_at(i) + self.optimizers_voltage(i);
            let power = watts(i);
            if volts.is_finite() && (power > best.1 * (1.0 + TIE) || best.0.is_nan()) {
                best = (i, power);
            }
        };
        for pair in ends.windows(2).rev() {
            let &[a, b] = pair else {
                continue;
            };
            consider(b);
            if let Some(vertex) = self.vertex((a, b)) {
                consider(vertex);
            }
            consider(a);
        }
        let current = if best.0.is_nan() { low } else { best.0 };
        let volts = self.plain_at(current) + self.optimizers_voltage(current);
        (current, volts, watts(current))
    }

    /// Its peak alone near `current` amperes before the loss, within `low` and `high` and its
    /// solved points on either side, climbed on its exact curve (ADR 17, amended for #1008):
    /// the current and its volts.
    #[must_use]
    pub fn refined(&self, current: f64, (low, high): (f64, f64)) -> (f64, f64) {
        if self.one_circuit().is_some() {
            return (current, self.modelled(current));
        }
        let currents: Vec<f64> = self.sampled.iter().map(|(i, _)| *i).collect();
        climb(&currents, current, (low, high), |i| {
            let (volts, slope, bend) = self.plain_bends(i);
            let total = volts + self.optimizers_voltage(i);
            let rising = volts + i * slope + self.rising(i);
            (i * total, rising, 2.0f64.mul_add(slope, i * bend), total)
        })
    }

    /// Its plain substrings' volts at `current` amperes before the loss and their first two
    /// derivatives by the current, exact.
    #[must_use]
    pub fn plain_bends(&self, current: f64) -> (f64, f64, f64) {
        let mut sum = (0.0, 0.0, 0.0);
        for (circuit, count) in &self.groups {
            let (volts, slope, bend) = circuit.bends(current);
            let n = f64::from(*count);
            sum = (sum.0 + n * volts, sum.1 + n * slope, sum.2 + n * bend);
        }
        if current > 0.0 {
            sum.0 -= f64::from(self.dark) * BYPASS_DROP;
        }
        sum
    }

    /// The volts its bounded optimizers add per ampere at `current`: those whose voltage
    /// limit binds there, their watts rising with the current.
    fn rising(&self, current: f64) -> f64 {
        self.bounded
            .iter()
            .filter(|o| current <= o.max_current && current * o.max_voltage < o.power)
            .map(|o| o.max_voltage)
            .sum()
    }

    /// Its one lit circuit and how many substrings share it, where nothing else is in it.
    fn one_circuit(&self) -> Option<(&Diode, f64)> {
        match (self.groups.as_slice(), self.dark, self.optimized()) {
            ([(circuit, count)], 0, false) => Some((circuit, f64::from(*count))),
            _ => None,
        }
    }

    /// Its volts at `current` amperes before the loss as its peak alone takes them: exact with
    /// one circuit, else its plain substrings' linear between its solved points and its
    /// optimizers' exact.
    #[must_use]
    pub fn modelled(&self, current: f64) -> f64 {
        match self.one_circuit() {
            Some((circuit, count)) => count * circuit.voltage(current),
            None => self.plain_at(current) + self.optimizers_voltage(current),
        }
    }

    /// Where its watts peak inside the segment between currents `a` and `b`, if they do: its
    /// plain volts fall linearly there, its bounded optimizers' watts rise linearly, and the
    /// unbounded ones' stay.
    fn vertex(&self, (a, b): (f64, f64)) -> Option<f64> {
        let (at_a, at_b) = (self.plain_at(a), self.plain_at(b));
        let slope = (at_b - at_a) / (b - a);
        let rising = self.rising(f64::midpoint(a, b));
        let vertex = (slope * a - at_a - rising) / (2.0 * slope);
        (slope < 0.0 && vertex > a && vertex < b).then_some(vertex)
    }

    /// Its plain substrings' volts at `current` before the loss, linear between its solved
    /// points.
    fn plain_at(&self, current: f64) -> f64 {
        let after = self.sampled.partition_point(|(i, _)| *i < current);
        let (Some(&(i1, _)), Some(&v1)) = (self.sampled.get(after), self.plain.get(after)) else {
            return self.plain.last().copied().unwrap_or(0.0);
        };
        let before = after.checked_sub(1);
        let (Some(&(i0, _)), Some(&v0)) = (
            before.and_then(|k| self.sampled.get(k)),
            before.and_then(|k| self.plain.get(k)),
        ) else {
            return v1;
        };
        if i1 <= i0 {
            return v1;
        }
        v0 + (v1 - v0) * (current - i0) / (i1 - i0)
    }

    /// The most amperes after the loss it carries at any voltage from `voltage` up, read off its
    /// samples: what `current` finds there never exceeds it, as the current falls as the voltage
    /// rises and `current` searches between the samples on either side.
    #[must_use]
    pub fn current_from(&self, voltage: f64) -> f64 {
        let (Some(&open), Some(&short)) = (self.sampled.first(), self.sampled.last()) else {
            return 0.0;
        };
        if voltage >= open.1 {
            return 0.0;
        }
        if voltage <= short.1 {
            return self.top * self.keep;
        }
        let after = self.sampled.partition_point(|(_, v)| *v > voltage);
        self.sampled.get(after).copied().unwrap_or(short).0 * self.keep
    }

    /// Whether it carries what `other` carries at every voltage, to the bit: alike strings in
    /// parallel, as under diffuse light alone.
    pub fn twin(&self, other: &Self) -> bool {
        let floats = |a: &[f64], b: &[f64]| {
            a.len() == b.len() && a.iter().zip(b).all(|(a, b)| a.to_bits() == b.to_bits())
        };
        let bounded = |a: &Bounded, b: &Bounded| {
            floats(
                &[a.power, a.max_voltage, a.max_current],
                &[b.power, b.max_voltage, b.max_current],
            )
        };
        self.dark == other.dark
            && floats(
                &[self.optimized, self.top, self.keep],
                &[other.optimized, other.top, other.keep],
            )
            && self.groups.len() == other.groups.len()
            && self
                .groups
                .iter()
                .zip(&other.groups)
                .all(|((a, n), (b, m))| n == m && same(a, b))
            && self.bounded.len() == other.bounded.len()
            && self
                .bounded
                .iter()
                .zip(&other.bounded)
                .all(|(a, b)| bounded(a, b))
            && self.sampled.len() == other.sampled.len()
            && self
                .sampled
                .iter()
                .zip(&other.sampled)
                .all(|(a, b)| a.0.to_bits() == b.0.to_bits() && a.1.to_bits() == b.1.to_bits())
    }

    /// Voltages along the curve at evenly spaced currents, from the highest down: where an exact
    /// search of strings in parallel with an optimizer looks, as before #1008.
    pub fn voltages(&self) -> impl Iterator<Item = f64> + '_ {
        (1..=SAMPLES)
            .rev()
            .map(|k| self.voltage(sample(self.top, k)))
    }
}

/// Each plain module's circuits: plain substring `k` shares circuit `members[k]` and lies in
/// module `of[k]`.
fn hold_plain(held: &mut [Held], members: &[usize], of: &[usize]) {
    for (&circuit, &module) in members.iter().zip(of) {
        if let Some(Held::Plain(circuits)) = held.get_mut(module) {
            circuits.push(circuit);
        }
    }
}

/// Each module behind an optimizer from `first` on its share of its voltage: its own peak's share
/// of theirs, alike where they have none.
fn shares_behind(held: &mut [Held], first: usize, modules: &[ModuleTally]) {
    let behind = held.get_mut(first..).unwrap_or_default();
    let warm = |k: usize| modules.get(first + k).map_or(0.0, |module| module.warm);
    let count = behind.len();
    let sum: f64 = (0..count).map(warm).sum();
    for (k, held) in behind.iter_mut().enumerate() {
        if let Held::Behind { share, .. } = held {
            #[expect(
                clippy::cast_precision_loss,
                reason = "an optimizer serves at most four"
            )]
            let alike = 1.0 / count as f64;
            *share = if sum > 0.0 { warm(k) / sum } else { alike };
        }
    }
}

/// Where the falling `f`, given with its slope, crosses zero between two `ends`, each a point
/// and `f` there, by Newton's method from their secant: halving wherever a step would leave the
/// bracket, as where a substring's bypass diode starts to conduct.
fn newton(f: &impl Fn(f64) -> (f64, f64), ends: [(f64, f64); 2], tolerance: f64) -> f64 {
    let [(mut low, at_low), (mut high, at_high)] = ends;
    if at_high.abs() <= tolerance {
        return high;
    }
    if at_low.abs() <= tolerance {
        return low;
    }
    let top = high;
    let secant = (high * at_low - low * at_high) / (at_low - at_high);
    let mut x = if secant > low && secant < high {
        secant
    } else {
        f64::midpoint(low, high)
    };
    for _ in 0..100 {
        let (value, slope) = f(x);
        if value.abs() <= tolerance || high - low <= 1e-15 * top {
            break;
        }
        if value > 0.0 {
            low = x;
        } else {
            high = x;
        }
        let step = x - value / slope;
        x = if step > low && step < high {
            step
        } else {
            f64::midpoint(low, high)
        };
    }
    x
}

/// The steps after which the Illinois search halves its bracket.
const HALVE_AFTER: usize = 50;

/// Where the falling `f` crosses zero between two `ends`, each a point and `f` there, by the
/// Illinois method: false position that halves the weight of an end that keeps its place.
fn illinois(f: &impl Fn(f64) -> f64, ends: [(f64, f64); 2], tolerance: f64) -> f64 {
    let [(mut low, mut at_low), (mut high, mut at_high)] = ends;
    if at_high.abs() <= tolerance {
        return high;
    }
    if at_low.abs() <= tolerance {
        return low;
    }
    let top = high;
    let mut moved_low = None;
    let mut x = high;
    for step in 0..100 {
        let secant = (high * at_low - low * at_high) / (at_low - at_high);
        // A smooth curve is found in a few steps; where it jumps, as at an optimizer's current
        // limit, halving closes in on the jump, which the secant only creeps up on.
        x = if secant > low && secant < high && step < HALVE_AFTER {
            secant
        } else {
            f64::midpoint(low, high)
        };
        let value = f(x);
        if value.abs() <= tolerance || high - low <= 1e-15 * top {
            break;
        }
        let rising = value > 0.0;
        if rising {
            (low, at_low) = (x, value);
        } else {
            (high, at_high) = (x, value);
        }
        match (moved_low, rising) {
            (Some(true), true) => at_high /= 2.0,
            (Some(false), false) => at_low /= 2.0,
            _ => {}
        }
        moved_low = Some(rising);
    }
    x
}

/// Substrings that share one circuit: it, `None` in the dark; how many; and their mean effective
/// irradiance and cells' temperature.
pub struct Shared {
    circuit: Option<Diode>,
    count: u32,
    effective: f64,
    cell: f64,
}

/// A circuit's own maximum power, in watts. Power is flat at its peak, so a current to 1e-8
/// leaves it within 1e-15.
fn peak_power(circuit: &Diode) -> f64 {
    let power = |i: f64| i * circuit.voltage(i);
    brent(&power, (0.0, circuit.photocurrent), 1e-8).1.max(0.0)
}

/// The cell temperature of standard test conditions, in °C.
const STC_CELL: f64 = 25.0;

/// The circuits of substrings, each its effective irradiance and cell temperature: those at one
/// temperature within `MERGE` above the dimmest of them share one at their mean irradiance,
/// which keeps their summed photocurrent and shunt conductance, both proportional to it; and
/// which of them each of `lights`, in its order, shares.
pub fn circuits(
    reference: &Diode,
    module_type: &ModuleType,
    lights: &[(f64, f64)],
) -> (Vec<Shared>, Vec<usize>) {
    let parts = module_type.bypass_diodes.max(1);
    let width = merge();
    let mut order: Vec<usize> = (0..lights.len()).collect();
    let light = |k: usize| lights.get(k).copied().unwrap_or_default();
    order.sort_by(|&a, &b| {
        let ((a, hot), (b, warm)) = (light(a), light(b));
        hot.total_cmp(&warm).then(a.total_cmp(&b))
    });
    let mut members = vec![0; lights.len()];
    let mut merged = Vec::new();
    let mut rest = order.as_slice();
    while let Some(&first) = rest.first() {
        let (dimmest, cell) = light(first);
        let alike = |&&k: &&usize| {
            let (effective, at) = light(k);
            at.to_bits() == cell.to_bits() && effective <= width * dimmest.abs() + dimmest
        };
        let n = rest.iter().take_while(alike).count();
        let (these, after) = rest.split_at(n);
        // Summed from the dimmest, so substrings alike keep their irradiance to the bit.
        let above: f64 = these.iter().map(|&k| light(k).0 - dimmest).sum();
        let count = u32::try_from(n).unwrap_or(u32::MAX);
        let mean = above / f64::from(count) + dimmest;
        for &k in these {
            if let Some(member) = members.get_mut(k) {
                *member = merged.len();
            }
        }
        merged.push(Shared {
            circuit: reference.substring(module_type, parts, mean, cell),
            count,
            effective: mean,
            cell,
        });
        rest = after;
    }
    (merged, members)
}

#[cfg(test)]
fn merge() -> f64 {
    if EXACT.get() { 0.0 } else { MERGE }
}

#[cfg(not(test))]
const fn merge() -> f64 {
    MERGE
}

const fn same(a: &Diode, b: &Diode) -> bool {
    a.photocurrent.to_bits() == b.photocurrent.to_bits()
        && a.saturation_current.to_bits() == b.saturation_current.to_bits()
        && a.shunt_resistance.to_bits() == b.shunt_resistance.to_bits()
        && a.ideality.to_bits() == b.ideality.to_bits()
}

/// The `k`th of the evenly spaced currents from zero up to `top`.
fn sample(top: f64, k: u32) -> f64 {
    top * f64::from(k) / f64::from(SAMPLES)
}

/// Evenly spaced currents above zero up to `top`.
fn samples(top: f64) -> Vec<f64> {
    (1..=SAMPLES).map(|k| sample(top, k)).collect()
}

/// Where `f` peaks among ascending `points` admitted by `admit`, each local peak refined by
/// Brent's method between its neighbours to `tolerance` of where it lies, relative. Ties go to
/// the first point.
pub fn peak(
    points: &[f64],
    f: &impl Fn(f64) -> f64,
    admit: impl Fn(f64) -> bool,
    tolerance: f64,
) -> f64 {
    peak_within(points, f, admit, tolerance, |_, _| f64::INFINITY)
}

/// The same, where `bound` holds `f` from above between two of the points: a point is valued
/// only where `f` may reach, between its neighbours, the value of the point it may reach highest.
/// A peak near `start` within `low` and `high` (ADR 17, amended for #1008), `points` holding the
/// solved points, rising, that it was read off: it is sought between those on either side of
/// it, and past one where its slope leads on. `at` gives the power at a point, its slope and its
/// curvature there, and what goes with them. The best point landed on and what goes with it.
pub fn climb<T>(
    points: &[f64],
    start: f64,
    (low, high): (f64, f64),
    mut at: impl FnMut(f64) -> (f64, f64, f64, T),
) -> (f64, T) {
    let under = |x: f64| {
        points
            .iter()
            .rev()
            .find(|p| **p < x)
            .map_or(low, |p| p.max(low))
    };
    let over = |x: f64| {
        points
            .iter()
            .find(|p| **p > x)
            .map_or(high, |p| p.min(high))
    };
    let mut span = (under(start), over(start));
    let mut best = climbed(start, span, &mut at);
    for _ in 0..SHIFTS {
        span = match best {
            Climbed { x, slope, .. } if x >= span.1 && slope > 0.0 && x < high => (x, over(x)),
            Climbed { x, slope, .. } if x <= span.0 && slope < 0.0 && x > low => (under(x), x),
            _ => break,
        };
        let next = climbed(best.x, span, &mut at);
        if next.power <= best.power {
            break;
        }
        best = next;
    }
    (best.x, best.with)
}

/// The best point a climb landed on: where, its power and slope there, and what goes with it.
struct Climbed<T> {
    x: f64,
    power: f64,
    slope: f64,
    with: T,
}

/// A peak near `start` within `floor` and `ceiling`: Newton's method on the slope `at` gives, at
/// most [`STEPS`] times; where its step leaves the span the slope's signs have narrowed, the
/// secant between the span's ends instead, Illinois' way.
fn climbed<T>(
    start: f64,
    (floor, ceiling): (f64, f64),
    at: &mut impl FnMut(f64) -> (f64, f64, f64, T),
) -> Climbed<T> {
    let (mut below, mut above) = ((floor, None), (ceiling, None));
    let mut kept = None;
    let mut x = start;
    let (power, mut rising, mut falling, with) = at(x);
    let mut best = Climbed {
        x,
        power,
        slope: rising,
        with,
    };
    for k in 0..=STEPS {
        // An end kept twice has its slope halved, so the secant reaches past it.
        let side = rising > 0.0;
        let (moved, other) = if side {
            (&mut below, &mut above)
        } else {
            (&mut above, &mut below)
        };
        *moved = (x, Some(rising));
        if kept == Some(side) {
            other.1 = other.1.map(|slope: f64| slope / 2.0);
        }
        kept = Some(side);
        let newton = x - rising / falling;
        let to = match (below, above) {
            _ if falling < 0.0 && newton > below.0 && newton < above.0 => newton,
            ((low, Some(a)), (high, Some(b))) => (high - low).mul_add(a / (a - b), low),
            _ if side => above.0,
            _ => below.0,
        };
        if k == STEPS || !to.is_finite() || (to - x).abs() <= NEAR_PEAK * x.abs() {
            break;
        }
        x = to;
        let (power, slope, curving, with) = at(x);
        (rising, falling) = (slope, curving);
        if power > best.power {
            best = Climbed {
                x,
                power,
                slope,
                with,
            };
        }
    }
    best
}

/// Any other could only lose to the peak, so the peak is the same to the bit.
pub fn peak_within(
    points: &[f64],
    f: &impl Fn(f64) -> f64,
    admit: impl Fn(f64) -> bool,
    tolerance: f64,
    bound: impl Fn(f64, f64) -> f64,
) -> f64 {
    let mut points: Vec<f64> = points.iter().copied().filter(|p| admit(*p)).collect();
    // Equal strings in parallel offer each point twice, and each pair would pass for a peak.
    points.dedup();
    let values = valued(&points, f, bound);
    let mut best = (f64::NAN, f64::NEG_INFINITY);
    for (k, (&x, &y)) in points.iter().zip(&values).enumerate() {
        let Some(Valued::Wanted(y)) = y else {
            continue;
        };
        let value = |k: usize| values.get(k).copied().flatten().map(Valued::value);
        let before = k.checked_sub(1).and_then(value);
        if [before, value(k + 1)]
            .into_iter()
            .flatten()
            .any(|n| n > y * (1.0 + TIE))
        {
            continue;
        }
        let low = k
            .checked_sub(1)
            .and_then(|k| points.get(k))
            .copied()
            .unwrap_or(x);
        let high = points.get(k + 1).copied().unwrap_or(x);
        let (refined, at_refined) = brent(f, (low, high), tolerance);
        let (x, y) = if at_refined > y * (1.0 + TIE) {
            (refined, at_refined)
        } else {
            (x, y)
        };
        if y > best.1 * (1.0 + TIE) || best.0.is_nan() {
            best = (x, y);
        }
    }
    best.0
}

/// A point's value: one that may be the peak, or the neighbour of one.
#[derive(Clone, Copy)]
enum Valued {
    Wanted(f64),
    Beside(f64),
}

impl Valued {
    const fn value(self) -> f64 {
        match self {
            Self::Wanted(value) | Self::Beside(value) => value,
        }
    }
}

/// `f` at each of `points` that may be its peak by `bound`, and at their neighbours.
fn valued(
    points: &[f64],
    f: &impl Fn(f64) -> f64,
    bound: impl Fn(f64, f64) -> f64,
) -> Vec<Option<Valued>> {
    let spans: Vec<f64> = points
        .windows(2)
        .map(|pair| match pair {
            [low, high] => bound(*low, *high),
            _ => f64::INFINITY,
        })
        .collect();
    // What `f` may reach between each point's neighbours.
    let reaches: Vec<f64> = (0..points.len())
        .map(|k| {
            let before = k.checked_sub(1).and_then(|k| spans.get(k)).copied();
            before
                .into_iter()
                .chain(spans.get(k).copied())
                .reduce(f64::max)
                .unwrap_or(f64::INFINITY)
        })
        .collect();
    let mut values: Vec<Option<f64>> = vec![None; points.len()];
    // The point that may reach highest, valued first: the floor every other must reach.
    let first = reaches
        .iter()
        .enumerate()
        .reduce(|best, next| if next.1 > best.1 { next } else { best })
        .map(|(k, _)| k);
    let floor = first.and_then(|k| {
        let value = f(*points.get(k)?);
        *values.get_mut(k)? = Some(value);
        Some(value)
    });
    // Short of the floor by more than ties: it could only lose to the peak.
    let wanted = |k: usize| {
        let reach = reaches.get(k).copied().unwrap_or(f64::NEG_INFINITY);
        floor.is_none_or(|floor| floor <= 0.0 || reach >= floor * (1.0 - 4.0 * TIE))
    };
    values
        .into_iter()
        .zip(points)
        .enumerate()
        .map(|(k, (value, &point))| {
            let beside = k.checked_sub(1).is_some_and(wanted) || wanted(k + 1);
            let value = || value.unwrap_or_else(|| f(point));
            if wanted(k) {
                Some(Valued::Wanted(value()))
            } else {
                beside.then(|| Valued::Beside(value()))
            }
        })
        .collect()
}

/// The maximum of `f` on `[low, high]` and its value there, to `tolerance` of the larger end,
/// relative, by Brent's method: a parabola through its best three points where it falls well
/// inside, golden section where not. A smooth peak takes some ten evaluations where golden section
/// alone takes thirty; at a kink it closes in as golden section does.
fn brent(f: &impl Fn(f64) -> f64, (low, high): (f64, f64), tolerance: f64) -> (f64, f64) {
    let first = low + GOLDEN * (high - low);
    let mut search = Brent {
        low,
        high,
        near: tolerance * high.abs().max(1.0) / 4.0,
        best: (first, f(first)),
        second: (first, f64::NAN),
        third: (first, f64::NAN),
        moved: 0.0,
        before: 0.0,
    };
    search.second.1 = search.best.1;
    search.third.1 = search.best.1;
    for _ in 0..100 {
        let middle = f64::midpoint(search.low, search.high);
        let best = search.best.0;
        if (best - middle).abs() <= 2.0 * search.near - (search.high - search.low) / 2.0 {
            break;
        }
        let step = search.step(middle);
        let next = best
            + if step.abs() >= search.near {
                step
            } else {
                search.near.copysign(step)
            };
        search.take((next, f(next)));
    }
    search.best
}

/// (3 − √5) / 2: golden section's step, of the larger part.
const GOLDEN: f64 = 0.381_966_011_250_105_1;

/// Brent's search for a maximum: its bracket, how near it seeks, its best three points with their
/// values, and its last two steps.
struct Brent {
    low: f64,
    high: f64,
    near: f64,
    best: (f64, f64),
    second: (f64, f64),
    third: (f64, f64),
    moved: f64,
    before: f64,
}

impl Brent {
    /// Its next step from the best point: to the vertex of the parabola through its three best
    /// points where that lies inside and the steps shrink, else golden section into the larger
    /// part of the bracket about `middle`.
    fn step(&mut self, middle: f64) -> f64 {
        let step = self.vertex(middle).unwrap_or_else(|| {
            self.moved = if self.best.0 >= middle {
                self.low - self.best.0
            } else {
                self.high - self.best.0
            };
            GOLDEN * self.moved
        });
        self.before = self.moved;
        self.moved = step;
        step
    }

    #[expect(
        clippy::many_single_char_names,
        reason = "Brent's parabola, as the literature names it"
    )]
    fn vertex(&self, middle: f64) -> Option<f64> {
        if self.before.abs() <= self.near {
            return None;
        }
        let ((x, at_x), (w, at_w), (v, at_v)) = (self.best, self.second, self.third);
        let r = (x - w) * (at_x - at_v);
        let q = (x - v) * (at_x - at_w);
        let p = (x - v) * q - (x - w) * r;
        let q = 2.0 * (q - r);
        // The vertex lies `p / q` from the best.
        let (p, q) = if q > 0.0 { (-p, q) } else { (p, -q) };
        let inside = p > q * (self.low - x) && p < q * (self.high - x);
        if p.abs() >= (q * self.before / 2.0).abs() || !inside {
            return None;
        }
        let to = x + p / q;
        let at_an_end = to - self.low < 2.0 * self.near || self.high - to < 2.0 * self.near;
        Some(if at_an_end {
            self.near.copysign(middle - x)
        } else {
            p / q
        })
    }

    /// Narrows its bracket by the point `next` and its value, and keeps its best three.
    fn take(&mut self, (next, at_next): (f64, f64)) {
        let (best, at_best) = self.best;
        let same = |a: f64, b: f64| a.to_bits() == b.to_bits();
        if at_next >= at_best {
            if next >= best {
                self.low = best;
            } else {
                self.high = best;
            }
            self.third = self.second;
            self.second = self.best;
            self.best = (next, at_next);
            return;
        }
        if next < best {
            self.low = next;
        } else {
            self.high = next;
        }
        if at_next >= self.second.1 || same(self.second.0, best) {
            self.third = self.second;
            self.second = (next, at_next);
        } else if at_next >= self.third.1
            || same(self.third.0, best)
            || same(self.third.0, self.second.0)
        {
            self.third = (next, at_next);
        }
    }
}
