//! The MPPT input kind of the plan (ADR 34): strings in parallel on one input, tracked within
//! the input's limits.

use std::cell::RefCell;
use std::collections::HashMap;

use crate::sizing::{HOT, peak_voltage};
use crate::string::{Curve, TIE, climb, peak_within};
use crate::{COLD, ModuleType, MpptLimits, Warning, open_circuit_voltage};

/// The most steps that find where strings in parallel meet their input's current limit: Newton's
/// method takes a few, halving the rest.
const CROSSING: usize = 60;
/// How near an input's peak voltage is sought, relative (ADR 17, amended for #998): a smooth
/// peak's power is then off by about 1e-16 and a kink's by about 1e-8, both inside the pvlib
/// proof's bounds, at 16 % less of a year's run than 1e-13.
const NEAR: f64 = 1e-8;

/// An MPPT input of a plan: its strings are the string nodes just before it.
#[derive(Debug)]
pub struct Mppt {
    /// From the inverter's type or profile; without them nothing is capped (ADR 5).
    pub limits: Option<MpptLimits>,
    /// How many of the strings before it are in parallel on it.
    pub strings: usize,
}

/// The peak of an input's strings' summed curve free of its limits: its volts and watts.
#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Free {
    pub voltage: f64,
    pub power: f64,
}

/// Where an input runs, which it hands down to its strings: its voltage, its strings' summed
/// amperes there, and what of them its current limit lets flow.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub voltage: f64,
    pub total: f64,
    pub flowing: f64,
}

/// Where an input runs and its peak free of its limits, with each of its strings' amperes after
/// its loss at both: what it hands down to them.
#[derive(Debug, Default, Clone, PartialEq)]
pub struct Operating {
    pub point: Option<Point>,
    pub free: Free,
    /// Each string's amperes where it runs; none without a point.
    pub currents: Vec<f64>,
    /// Each string's amperes at the free peak; none unless tallied.
    pub free_currents: Vec<f64>,
}

impl Operating {
    /// Its strings running at `voltage` with `currents`, held to `cap` amperes, beside its free
    /// peak.
    fn at(voltage: f64, currents: Vec<f64>, cap: f64, (free, free_currents): Freed) -> Self {
        let total: f64 = currents.iter().sum();
        Self {
            point: Some(Point {
                voltage,
                total,
                flowing: total.min(cap),
            }),
            free,
            currents,
            free_currents,
        }
    }

    /// Its strings not running, beside its free peak.
    fn none((free, free_currents): Freed) -> Self {
        Self {
            free,
            free_currents,
            ..Self::default()
        }
    }
}

/// An input's peak free of its limits and each string's amperes there, if tallied.
type Freed = (Free, Vec<f64>);

/// The free peak at a voltage with each string's amperes there, if it was sought; its strings'
/// amperes kept where `tallying`.
fn freed(at: Option<(f64, Vec<f64>)>, tallying: bool) -> Freed {
    let Some((voltage, currents)) = at else {
        return Freed::default();
    };
    let free = Free {
        voltage,
        power: (voltage * currents.iter().sum::<f64>()).max(0.0),
    };
    (free, if tallying { currents } else { Vec::new() })
}

/// The currents before its loss `curve` may run at within `limits`: from where it reaches the
/// window's top to where it reaches its bottom or the current limit, exact; none where it
/// cannot reach the window or its start voltage.
fn within(curve: &Curve, limits: MpptLimits) -> Option<(f64, f64)> {
    let open = curve.voltage(0.0);
    if open < limits.min_voltage.max(limits.start_voltage) {
        return None;
    }
    let lowest = if limits.max_voltage < open {
        curve.current_before(limits.max_voltage)
    } else {
        0.0
    };
    let capped = (limits.max_current / curve.keep()).min(curve.top);
    // Short of the window's low end the current limit binds first where it is reached.
    let highest = if curve.voltage(capped) < limits.min_voltage {
        curve.current_before(limits.min_voltage)
    } else {
        capped
    };
    Some((lowest, highest))
}

impl Mppt {
    /// Its power upward: the operating point at the peak of its strings' summed `curves` within
    /// its limits, none where they cannot reach its window or its start voltage. With
    /// `tallying`, also the peak of the summed curve free of the limits. The peaks are read off
    /// each curve's solved points, linear between them (ADR 17, amended for #1008); strings in
    /// parallel with an optimizer among them are searched on their exact curves.
    pub fn up(&self, curves: &[Curve], tallying: bool) -> Operating {
        if curves.iter().all(|c| c.top <= 0.0) {
            return Operating::default();
        }
        match curves {
            [curve] => self.alone(curve, tallying),
            _ if curves.iter().any(Curve::optimized) => self.searched(curves, tallying),
            _ => self.merged(curves, tallying),
        }
    }

    /// One string's operating point: its peak in the current, within the currents its limits
    /// leave it.
    fn alone(&self, curve: &Curve, tallying: bool) -> Operating {
        let keep = curve.keep();
        let peak = |span: (f64, f64)| {
            let (current, ..) = curve.peak_alone(span);
            curve.refined(current, span)
        };
        let free_at = (tallying || self.limits.is_none()).then(|| peak((0.0, curve.top)));
        let free = freed(
            free_at.map(|(current, voltage)| (voltage, vec![current * keep])),
            tallying,
        );
        let Some(limits) = self.limits else {
            let (current, voltage) = free_at.unwrap_or_default();
            return Operating::at(voltage, vec![current * keep], f64::INFINITY, free);
        };
        let Some((lowest, highest)) = within(curve, limits) else {
            return Operating::none(free);
        };
        let (current, voltage) = if highest <= lowest {
            // Above its current limit even at the window's top: it runs there, held.
            (lowest, curve.voltage(lowest))
        } else {
            match free_at {
                Some(at) if (lowest..=highest).contains(&at.0) => at,
                _ => peak((lowest, highest)),
            }
        };
        Operating::at(voltage, vec![current * keep], limits.max_current, free)
    }

    /// Plain strings in parallel: their summed current linear in the voltage between every
    /// string's solved points, its watts a quadratic peaking in closed form on each segment.
    fn merged(&self, curves: &[Curve], tallying: bool) -> Operating {
        let mut voltages: Vec<f64> = curves.iter().flat_map(Curve::solved_voltages).collect();
        voltages.retain(|v| v.is_finite() && *v >= 0.0);
        voltages.push(0.0);
        voltages.sort_by(f64::total_cmp);
        voltages.dedup();
        let open = voltages.last().copied().unwrap_or(0.0);
        let current = |v: f64| curves.iter().map(|c| c.interpolated(v)).sum::<f64>();
        let summed: Vec<(f64, f64)> = voltages.iter().map(|&v| (v, current(v))).collect();
        let peak = |span: (f64, f64), cap: f64| {
            let voltage = linear_peak(&summed, span, cap);
            refined(curves, (&summed, voltage), (span.0, span.1, cap))
        };
        let free_at = (tallying || self.limits.is_none()).then(|| peak((0.0, open), f64::INFINITY));
        let free = freed(free_at.clone(), tallying);
        let window = match self.limits {
            None => Some((0.0, open, f64::INFINITY)),
            Some(limits) if open < limits.min_voltage.max(limits.start_voltage) => None,
            Some(limits) => {
                let high = limits.max_voltage.min(open);
                let low = if current(limits.min_voltage) > limits.max_current {
                    let guess = meets(&summed, limits.max_current).max(limits.min_voltage);
                    let span = (limits.min_voltage, high);
                    crossing(curves, guess, limits.max_current, span)
                } else {
                    limits.min_voltage
                };
                Some((low.min(high), high, limits.max_current))
            }
        };
        let Some((low, high, cap)) = window else {
            return Operating::none(free);
        };
        let inside = match free_at {
            Some((v, currents)) if v >= low && v <= high && currents.iter().sum::<f64>() <= cap => {
                (v, currents)
            }
            _ => peak((low, high), cap),
        };
        let (voltage, currents) = if self.limits.is_some() {
            ended(curves, inside, (low, high, cap), open)
        } else {
            inside
        };
        Operating::at(voltage, currents, cap, free)
    }

    /// Strings in parallel with an optimizer among them: the peak of their exact summed curve,
    /// searched.
    fn searched(&self, curves: &[Curve], tallying: bool) -> Operating {
        let (point, free) = self.search(curves, tallying);
        let each = |v: f64| curves.iter().map(|c| c.current(v)).collect::<Vec<f64>>();
        Operating {
            currents: point.map(|p| each(p.voltage)).unwrap_or_default(),
            free_currents: if tallying {
                each(free.voltage)
            } else {
                Vec::new()
            },
            point,
            free,
        }
    }

    fn search(&self, curves: &[Curve], tallying: bool) -> (Option<Point>, Free) {
        // A free peak searches again where the input's peak searched: each voltage is summed once.
        let summed = Summed {
            curves,
            twins: twins(curves),
            memo: (tallying && self.limits.is_some()).then(RefCell::default),
        };
        let current = |v: f64| summed.at(v);
        let open_circuit = curves.iter().map(|c| c.voltage(0.0)).fold(0.0, f64::max);
        // Each curve's own samples place the candidates where its knees are.
        let mut candidates: Vec<f64> = curves.iter().flat_map(Curve::voltages).collect();
        let Some((low, high, cap)) = window(self.limits, open_circuit, &current) else {
            let free = tallying.then(|| free_peak(candidates, (curves, open_circuit), &current));
            return (None, free.unwrap_or_default());
        };
        let free = (tallying && self.limits.is_some()).then(|| candidates.clone());
        let power = |v: f64| v * current(v).min(cap);
        candidates.extend([low, high]);
        candidates.retain(|v| v.is_finite());
        candidates.sort_by(f64::total_cmp);
        let admit = |v: f64| v >= low && v <= high;
        let voltage = peak_within(&candidates, &power, admit, NEAR, bound(curves, cap));
        let total = current(voltage);
        let flowing = total.min(cap);
        // Without limits the input runs at its free peak.
        let free = free.map_or(
            Free {
                voltage,
                power: voltage * flowing,
            },
            |c| free_peak(c, (curves, open_circuit), &current),
        );
        let point = Point {
            voltage,
            total,
            flowing,
        };
        (Some(point), free)
    }

    /// Its own checks of one string: how `modules` of `module` in series, the plant's `string`th
    /// string, leave its window.
    pub fn check(
        string: usize,
        (module, modules): (&ModuleType, u16),
        limits: &MpptLimits,
    ) -> Vec<Warning> {
        let open = open_circuit_voltage(module, modules, COLD);
        let start = (open < limits.start_voltage).then_some(Warning::Start {
            string,
            volts: open,
            limit: limits.start_voltage,
        });
        let hot = peak_voltage(module, modules, HOT);
        let low = (hot < limits.min_voltage).then_some(Warning::Low {
            string,
            volts: hot,
            limit: limits.min_voltage,
        });
        let cold = peak_voltage(module, modules, COLD);
        let high = (cold > limits.max_voltage).then_some(Warning::High {
            string,
            volts: cold,
            limit: limits.max_voltage,
        });
        [start, low, high].into_iter().flatten().collect()
    }

    /// Its own checks of the strings in parallel on it, input `input` of inverter `device`: each
    /// its module type and its count of modules.
    pub fn check_shared(
        (device, input): (u32, u32),
        strings: &[(&ModuleType, u16)],
        limits: &MpptLimits,
    ) -> Vec<Warning> {
        let amperes: f64 = strings.iter().map(|(module, _)| module.isc).sum();
        let current = (amperes > limits.max_current).then_some(Warning::Current {
            device,
            input,
            amperes,
            limit: limits.max_current,
        });
        let uneven = strings
            .windows(2)
            .any(|pair| matches!(pair, [(_, a), (_, b)] if a != b))
            .then_some(Warning::Uneven { device, input });
        [current, uneven].into_iter().flatten().collect()
    }
}

/// The strings' currents summed at a voltage, each alike an earlier one's taken from it, and
/// remembered by voltage when `memo` is there.
struct Summed<'a> {
    curves: &'a [Curve],
    /// Each curve's earlier twin, if any.
    twins: Vec<Option<usize>>,
    memo: Option<RefCell<HashMap<u64, f64>>>,
}

/// Each of `curves`' first earlier twin, if any.
fn twins(curves: &[Curve]) -> Vec<Option<usize>> {
    curves
        .iter()
        .enumerate()
        .map(|(k, curve)| {
            let earlier = curves.get(..k).unwrap_or_default();
            earlier.iter().position(|other| other.twin(curve))
        })
        .collect()
}

impl Summed<'_> {
    fn at(&self, voltage: f64) -> f64 {
        let summed = || {
            let mut currents: Vec<f64> = Vec::with_capacity(self.curves.len());
            for (curve, twin) in self.curves.iter().zip(&self.twins) {
                let known = twin.and_then(|k| currents.get(k).copied());
                currents.push(known.unwrap_or_else(|| curve.current(voltage)));
            }
            currents.iter().sum::<f64>()
        };
        let Some(memo) = &self.memo else {
            return summed();
        };
        if let Some(&known) = memo.borrow().get(&voltage.to_bits()) {
            return known;
        }
        let amperes = summed();
        memo.borrow_mut().insert(voltage.to_bits(), amperes);
        amperes
    }
}

/// What the strings' `curves` deliver at most between two voltages, at most `cap` amperes: their
/// summed currents fall as the voltage rises.
fn bound(curves: &[Curve], cap: f64) -> impl Fn(f64, f64) -> f64 {
    move |low, high| {
        let most: f64 = curves.iter().map(|curve| curve.current_from(low)).sum();
        high.max(0.0) * most.min(cap)
    }
}

/// The peak of `current`, the summed curve of `curves`, at any voltage up to `open_circuit`,
/// searched among `candidates`.
fn free_peak(
    mut candidates: Vec<f64>,
    (curves, open_circuit): (&[Curve], f64),
    current: &impl Fn(f64) -> f64,
) -> Free {
    candidates.push(open_circuit);
    candidates.retain(|v| v.is_finite());
    candidates.sort_by(f64::total_cmp);
    let power = |v: f64| v * current(v);
    let bound = bound(curves, f64::INFINITY);
    let voltage = peak_within(&candidates, &power, |v| v >= 0.0, NEAR, bound);
    Free {
        voltage,
        power: power(voltage).max(0.0),
    }
}

/// The voltages the input may run at and its current limit; `None` when its strings cannot
/// reach its window or its start voltage.
fn window(
    limits: Option<MpptLimits>,
    open_circuit: f64,
    current: &impl Fn(f64) -> f64,
) -> Option<(f64, f64, f64)> {
    let Some(limits) = limits else {
        return Some((0.0, open_circuit, f64::INFINITY));
    };
    if open_circuit < limits.min_voltage.max(limits.start_voltage) {
        return None;
    }
    let high = limits.max_voltage.min(open_circuit);
    let low = if current(limits.min_voltage) > limits.max_current {
        voltage_at(current, limits.max_current, limits.min_voltage, high)
    } else {
        limits.min_voltage
    };
    Some((low.min(high), high, limits.max_current))
}

/// The peak of `voltage · min(current, cap)` within `[low, high]`, `summed` holding the current
/// at each voltage, linear between them: on each segment a quadratic, peaking in closed form.
/// Ties go to the lowest voltage.
fn linear_peak(summed: &[(f64, f64)], (low, high): (f64, f64), cap: f64) -> f64 {
    let at = |v: f64| linear(summed, v);
    let mut best = (low, low * at(low).min(cap));
    let mut consider = |v: f64| {
        let power = v * at(v).min(cap);
        if power > best.1 * (1.0 + TIE) {
            best = (v, power);
        }
    };
    let inside = summed.iter().filter(|(v, _)| *v > low && *v < high);
    let mut ends: Vec<f64> = inside.map(|(v, _)| *v).collect();
    ends.insert(0, low);
    ends.push(high);
    for pair in ends.windows(2) {
        let &[a, b] = pair else {
            continue;
        };
        let (at_a, at_b) = (at(a), at(b));
        let slope = (at_b - at_a) / (b - a);
        if slope < 0.0 {
            let vertex = (slope * a - at_a) / (2.0 * slope);
            if vertex > a && vertex < b {
                consider(vertex);
            }
        }
        consider(b);
    }
    best.0
}

/// The peak of parallel `curves` near `voltage` within `low` and `high`, read off `summed`,
/// climbed on their exact curves, their watts held to the current limit `cap` (ADR 17, amended
/// for #1008). The voltage and each string's amperes there after its loss, solved exactly.
fn refined(
    curves: &[Curve],
    (summed, voltage): (&[(f64, f64)], f64),
    (low, high, cap): (f64, f64, f64),
) -> (f64, Vec<f64>) {
    let voltages: Vec<f64> = summed.iter().map(|(v, _)| *v).collect();
    let (at, local) = climb(&voltages, voltage, (low, high), |v| {
        let local: Vec<Local> = curves.iter().map(|c| Local::about(c, v)).collect();
        let (current, rising, curving) = summed_at(&local, v);
        let slope = v.mul_add(rising, current);
        let falling = 2.0f64.mul_add(rising, v * curving);
        (v * current.min(cap), slope, falling, local)
    });
    let currents = local.iter().map(|l| l.at(at).0).collect();
    (at, currents)
}

/// The better of `climbed` and the window's ends `low` and `high` short of the `open` circuit,
/// weighed on parallel `curves`' exact currents held to `cap`: a knee at an end, where the
/// solved points read it low, may peak above the peak climbed inside.
fn ended(
    curves: &[Curve],
    climbed: (f64, Vec<f64>),
    (low, high, cap): (f64, f64, f64),
    open: f64,
) -> (f64, Vec<f64>) {
    let power = |(v, currents): &(f64, Vec<f64>)| v * currents.iter().sum::<f64>().min(cap);
    let each = |v: f64| (v, curves.iter().map(|c| c.current(v)).collect::<Vec<f64>>());
    let mut best = climbed;
    // At the open circuit nothing flows.
    let ends = if high < open {
        vec![low, high]
    } else {
        vec![low]
    };
    for end in ends.into_iter().map(each) {
        if power(&end) > power(&best) * (1.0 + TIE) {
            best = end;
        }
    }
    best
}

/// Where parallel `curves`' summed current falls to `cap` between `low`, where it is above it,
/// and `high`, from `guess`: Newton's method on their exact currents, halving the span where its
/// step leaves it.
fn crossing(curves: &[Curve], guess: f64, cap: f64, (mut low, mut high): (f64, f64)) -> f64 {
    let mut at = guess.clamp(low, high);
    for _ in 0..CROSSING {
        let local: Vec<Local> = curves.iter().map(|c| Local::about(c, at)).collect();
        let (current, rising, _) = summed_at(&local, at);
        if current > cap {
            low = at;
        } else {
            high = at;
        }
        let newton = at + (cap - current) / rising;
        let to = if newton > low && newton < high {
            newton
        } else {
            f64::midpoint(low, high)
        };
        if (to - at).abs() <= 1e-12 * at || high - low <= 1e-12 * high {
            return to;
        }
        at = to;
    }
    at
}

/// Strings' `local` currents summed at `voltage`, with their first two derivatives.
fn summed_at(local: &[Local], voltage: f64) -> (f64, f64, f64) {
    local
        .iter()
        .map(|l| l.at(voltage))
        .fold((0.0, 0.0, 0.0), |sum, at| {
            (sum.0 + at.0, sum.1 + at.1, sum.2 + at.2)
        })
}

/// A plain string's current about a voltage to second order, exact where it was taken.
struct Local {
    keep: f64,
    top: f64,
    /// Its current before the loss and its exact volts there.
    current: f64,
    volts: f64,
    /// Its volts' first two derivatives by the current there; none where they are flat.
    bends: Option<(f64, f64)>,
}

impl Local {
    /// `curve` about its exact current at `voltage`.
    fn about(curve: &Curve, voltage: f64) -> Self {
        let keep = curve.keep();
        let current = curve.current_before(voltage);
        let flat = Self {
            keep,
            top: curve.top,
            current,
            volts: voltage,
            bends: None,
        };
        if current <= 0.0 || current >= curve.top {
            return flat;
        }
        let (volts, slope, bend) = curve.plain_bends(current);
        if slope >= 0.0 {
            return flat;
        }
        Self {
            volts,
            bends: Some((slope, bend)),
            ..flat
        }
    }

    /// Its amperes at `voltage` after the loss and their first two derivatives by the voltage.
    fn at(&self, voltage: f64) -> (f64, f64, f64) {
        let Some((slope, bend)) = self.bends else {
            return (self.current * self.keep, 0.0, 0.0);
        };
        let step = voltage - self.volts;
        let curving = -bend / (slope * slope * slope);
        let current = self.current + step / slope + 0.5 * curving * step * step;
        let rising = 1.0 / slope + curving * step;
        (
            current.clamp(0.0, self.top) * self.keep,
            rising * self.keep,
            curving * self.keep,
        )
    }
}

/// The current at `voltage`, `summed` holding it at each voltage, linear between them.
fn linear(summed: &[(f64, f64)], voltage: f64) -> f64 {
    let after = summed.partition_point(|(v, _)| *v < voltage);
    match (
        after.checked_sub(1).and_then(|k| summed.get(k)),
        summed.get(after),
    ) {
        (Some(&(v0, i0)), Some(&(v1, i1))) if v1 > v0 => {
            i0 + (i1 - i0) * (voltage - v0) / (v1 - v0)
        }
        (_, Some(&(_, i1))) => i1,
        (Some(_) | None, None) => 0.0,
    }
}

/// The voltage where the falling current `summed` holds meets `target`, linear between its
/// points.
fn meets(summed: &[(f64, f64)], target: f64) -> f64 {
    let after = summed.partition_point(|(_, i)| *i > target);
    match (
        after.checked_sub(1).and_then(|k| summed.get(k)),
        summed.get(after),
    ) {
        (Some(&(v0, i0)), Some(&(v1, i1))) if i0 > i1 => v0 + (v1 - v0) * (i0 - target) / (i0 - i1),
        (Some(&(v0, _)), _) => v0,
        (None, _) => 0.0,
    }
}

/// The voltage in `[low, high]` where the falling `current` meets `target`.
fn voltage_at(current: &impl Fn(f64) -> f64, target: f64, mut low: f64, mut high: f64) -> f64 {
    for _ in 0..100 {
        let middle = f64::midpoint(low, high);
        if current(middle) > target {
            low = middle;
        } else {
            high = middle;
        }
    }
    f64::midpoint(low, high)
}
