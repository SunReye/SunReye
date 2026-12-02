//! The micro-inverter kind of the plan (ADR 34): one, two or four modules' light in, each
//! tracked on its own input or all in series on one, within the input's window, and AC power
//! out: pvlib's `pvwatts` curve at its efficiency, capped at its AC rating.

use crate::module::{Dc, Kind};
use crate::mppt::Mppt;
use crate::plan::Tracked;
use crate::sizing::{HOT, peak_voltage};
use crate::string::{Str, Tally};
use crate::{
    AcSide, COLD, MicroInverterInput, MicroInverterType, ModuleType, MpptLimits, Tracking, Warning,
    open_circuit_voltage,
};

/// A micro-inverter of a plan: its modules are the module nodes just before it.
#[derive(Debug)]
pub struct MicroInverter {
    /// Its modules' type, among the plan's.
    pub kind: usize,
    /// Each input's window and current limit, in its modules' order; in series the first's
    /// alone.
    pub inputs: Vec<MpptLimits>,
    pub series: bool,
    pub ac: AcSide,
    /// How many of the modules before it are its own.
    pub modules: usize,
}

impl MicroInverter {
    /// The node of `datasheet` over the `modules` module nodes before it, of type `kind`.
    pub fn of(kind: usize, datasheet: &MicroInverterType, modules: usize) -> Self {
        Self {
            kind,
            inputs: datasheet.inputs.iter().map(MpptLimits::from).collect(),
            series: datasheet.tracking == Tracking::Series,
            ac: AcSide {
                rating: datasheet.ac_rating,
                efficiency: datasheet.efficiency,
            },
            modules,
        }
    }

    /// Its power upward: its inputs' DC watts at their operating points and its AC watts for
    /// them, adding its modules' stages of the loss chain and its inputs' watts free of their
    /// limits to `tally`, if any. Each input tracks for itself, so nothing comes down to it.
    pub fn up(&self, kind: &Kind, below: &[Dc], mut tally: Option<&mut Tallied>) -> (f64, f64) {
        let dc = if self.series {
            self.inputs
                .first()
                .map_or(0.0, |limits| track(kind, below, *limits, tally))
        } else {
            below
                .iter()
                .zip(&self.inputs)
                .map(|(module, limits)| {
                    track(
                        kind,
                        std::slice::from_ref(module),
                        *limits,
                        tally.as_deref_mut(),
                    )
                })
                .sum()
        };
        (dc, self.ac.output(dc).0)
    }

    /// Its own checks: how `modules` of `module` under the plant's `at`th micro-inverter, of
    /// `datasheet`, leave its inputs' limits. Tracked, each input takes one module and is judged
    /// by the tightest of its inputs' limits; in series its first input takes them all.
    pub fn check(
        at: usize,
        (module, modules): (&ModuleType, u16),
        datasheet: &MicroInverterType,
    ) -> Vec<Warning> {
        let (on_one, input) = match datasheet.tracking {
            Tracking::Series => (modules, datasheet.inputs.first().copied()),
            Tracking::Tracked => (modules.min(1), tightest(&datasheet.inputs)),
        };
        let Some(input) = input.filter(|_| on_one > 0) else {
            return Vec::new();
        };
        let open = open_circuit_voltage(module, on_one, COLD);
        let hot = peak_voltage(module, on_one, HOT);
        let cold = peak_voltage(module, on_one, COLD);
        let over = |figure: f64, limit: f64| figure > limit;
        [
            over(open, input.max_voltage).then_some(Warning::MicroInverterVoltage {
                micro_inverter: at,
                volts: open,
                limit: input.max_voltage,
            }),
            over(module.isc, input.max_current).then_some(Warning::MicroInverterCurrent {
                micro_inverter: at,
                amperes: module.isc,
                limit: input.max_current,
            }),
            over(input.start_voltage, open).then_some(Warning::MicroInverterStart {
                micro_inverter: at,
                volts: open,
                limit: input.start_voltage,
            }),
            over(input.mppt_min_voltage, hot).then_some(Warning::MicroInverterLow {
                micro_inverter: at,
                volts: hot,
                limit: input.mppt_min_voltage,
            }),
            over(cold, input.mppt_max_voltage).then_some(Warning::MicroInverterHigh {
                micro_inverter: at,
                volts: cold,
                limit: input.mppt_max_voltage,
            }),
        ]
        .into_iter()
        .flatten()
        .collect()
    }
}

/// A micro-inverter's modules' stages of the loss chain, and its inputs' watts free of their
/// limits: what a year's run adds up besides its power.
#[derive(Debug, Default, Clone, Copy)]
pub struct Tallied {
    pub stages: Tally,
    pub free: f64,
}

/// The watts `below`'s modules in series give on one input of `limits`, where it tracks them,
/// tallied into `tally`, if any.
fn track(kind: &Kind, below: &[Dc], limits: MpptLimits, tally: Option<&mut Tallied>) -> f64 {
    let alone = Str {
        kind: None,
        loss: 0.0,
        modules: below.len(),
    };
    let input = Mppt {
        limits: Some(limits),
        strings: 1,
    };
    let Some(tally) = tally else {
        let curve = alone.up(Some(kind), below, None);
        let (point, _) = input.up(std::slice::from_ref(&curve), false);
        return Tracked::from(point).power;
    };
    let curve = alone.up(Some(kind), below, Some(&mut tally.stages));
    let (point, free) = input.up(std::slice::from_ref(&curve), true);
    tally.free += free;
    Tracked::from(point).power
}

/// The limits every one of `inputs` keeps: the lowest maxima, the highest minima.
fn tightest(inputs: &[MicroInverterInput]) -> Option<MicroInverterInput> {
    inputs.iter().copied().reduce(|a, b| MicroInverterInput {
        mppt_min_voltage: a.mppt_min_voltage.max(b.mppt_min_voltage),
        mppt_max_voltage: a.mppt_max_voltage.min(b.mppt_max_voltage),
        start_voltage: a.start_voltage.max(b.start_voltage),
        max_voltage: a.max_voltage.min(b.max_voltage),
        max_current: a.max_current.min(b.max_current),
    })
}
