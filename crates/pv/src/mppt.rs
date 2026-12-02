//! The MPPT input kind of the plan (ADR 34): strings in parallel on one input, tracked within
//! the input's limits.

use std::cell::RefCell;
use std::collections::HashMap;

use crate::module::{Open, Rays, Shade};
use crate::plan::Builder;
use crate::shade::Casters;
use crate::sizing::{HOT, peak_voltage};
use crate::string::{Curve, peak};
use crate::{
    COLD, Input, InputEstimate, ModuleType, MpptLimits, Occluder, Sky, Warning,
    open_circuit_voltage,
};

/// The input's operating point: the peak of its strings' summed currents at a shared voltage,
/// within its voltage window and current limit. Without limits (ADR 5) nothing is capped.
#[must_use]
pub fn input_output(input: &Input, sky: &Sky, occluders: &[Occluder]) -> InputEstimate {
    let mut plan = Builder::default();
    plan.input(input);
    let casters = Casters::under(sky.sun, occluders);
    let rays = Rays {
        shade: Shade::Traced(&casters),
        open: Open::SKY,
    };
    let step = plan.finish().step(sky, rays, None);
    let point = step.inputs.first().copied().unwrap_or_default();
    InputEstimate {
        current: point.current,
        voltage: point.voltage,
        power: point.power,
        strings: step.strings,
    }
}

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

impl Mppt {
    /// Its power upward: the operating point at the peak of its strings' summed `curves` within
    /// its limits, none where they cannot reach its window or its start voltage. With
    /// `tallying`, also the peak of the summed curve free of the limits.
    pub fn up(&self, curves: &[Curve], tallying: bool) -> (Option<Point>, Free) {
        if curves.iter().all(|c| c.top <= 0.0) {
            return (None, Free::default());
        }
        // A free peak searches again where the input's peak searched: each voltage is summed once.
        let summed = Summed {
            curves,
            memo: (tallying && self.limits.is_some()).then(RefCell::default),
        };
        let current = |v: f64| summed.at(v);
        let open_circuit = curves.iter().map(|c| c.voltage(0.0)).fold(0.0, f64::max);
        // Each curve's own samples place the candidates where its knees are.
        let mut candidates: Vec<f64> = curves.iter().flat_map(Curve::voltages).collect();
        let Some((low, high, cap)) = window(self.limits, open_circuit, &current) else {
            let free = tallying.then(|| free_peak(candidates, open_circuit, &current));
            return (None, free.unwrap_or_default());
        };
        let free = (tallying && self.limits.is_some()).then(|| candidates.clone());
        let power = |v: f64| v * current(v).min(cap);
        candidates.extend([low, high]);
        candidates.retain(|v| v.is_finite());
        candidates.sort_by(f64::total_cmp);
        let voltage = peak(&candidates, &power, |v| v >= low && v <= high);
        let total = current(voltage);
        let flowing = total.min(cap);
        // Without limits the input runs at its free peak.
        let free = free.map_or(
            Free {
                voltage,
                power: voltage * flowing,
            },
            |c| free_peak(c, open_circuit, &current),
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

/// The strings' currents summed at a voltage, remembered by voltage when `memo` is there.
struct Summed<'a> {
    curves: &'a [Curve],
    memo: Option<RefCell<HashMap<u64, f64>>>,
}

impl Summed<'_> {
    fn at(&self, voltage: f64) -> f64 {
        let summed = || self.curves.iter().map(|c| c.current(voltage)).sum::<f64>();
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

/// The peak of `current`'s curve at any voltage up to `open_circuit`, searched among
/// `candidates`.
fn free_peak(mut candidates: Vec<f64>, open_circuit: f64, current: &impl Fn(f64) -> f64) -> Free {
    candidates.push(open_circuit);
    candidates.retain(|v| v.is_finite());
    candidates.sort_by(f64::total_cmp);
    let power = |v: f64| v * current(v);
    let voltage = peak(&candidates, &power, |v| v >= 0.0);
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
