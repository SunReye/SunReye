//! The optimizer kind of the plan (ADR 34): one, two or four modules' light in, their own
//! maximum power out at its type's efficiency, as a constant-power term of its string's curve,
//! bounded by its output voltage and current. One that only bucks never raises its modules'
//! voltage.

use crate::module::{Dc, Kind, Lit};
use crate::string::{Curve, Shared, circuits};
use crate::{COLD, ModuleType, OptimizerInputs, OptimizerType, Warning, open_circuit_voltage};

/// What a plan holds of an optimizer type: how it converts.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Converter {
    /// What it passes on of its input's power, of 1.
    pub efficiency: f64,
    /// Volts and amperes it delivers at most.
    pub max_voltage: f64,
    pub max_current: f64,
    /// It only lowers voltage.
    pub buck: bool,
    /// Its modules run in series into one tracker; otherwise each has its own.
    pub series: bool,
}

impl Converter {
    /// ADR 17's optimizer: 99 %, no limits, each module tracked. A string without placed
    /// modules reckons its stored optimized count with it (ADR 34).
    pub const ASSUMED: Self = Self {
        efficiency: 0.99,
        max_voltage: f64::INFINITY,
        max_current: f64::INFINITY,
        buck: false,
        series: false,
    };

    #[must_use]
    pub fn of(datasheet: &OptimizerType) -> Self {
        Self {
            efficiency: datasheet.efficiency / 100.0,
            max_voltage: datasheet.max_output_voltage,
            max_current: datasheet.max_output_current,
            buck: datasheet.conversion == crate::Conversion::Buck,
            series: datasheet.inputs == OptimizerInputs::Series,
        }
    }

    /// Nothing bounds what it delivers: its watts add up with others' of the kind.
    pub const fn unbounded(&self) -> bool {
        !self.buck && self.max_voltage == f64::INFINITY && self.max_current == f64::INFINITY
    }
}

/// An optimizer of a plan: its modules are the module nodes just before it.
#[derive(Debug)]
pub struct Optimizer {
    /// Its modules' type, among the plan's.
    pub kind: usize,
    pub converter: Converter,
    /// How many of the modules before it are its own.
    pub modules: usize,
}

/// Modules at their own maximum power point, behind their optimizer.
pub struct Own {
    /// Their substrings by the circuits they share.
    pub shared: Vec<Shared>,
    /// Amperes, volts and watts at its input's peak.
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
    pub converter: Converter,
}

impl Own {
    /// Adds one tracker's substrings, by the circuits they share, at their peak.
    fn track(&mut self, shared: Vec<Shared>) {
        let (current, power) = Curve::peak_of(&shared);
        self.current = self.current.max(current);
        self.power += power;
        if current > 0.0 {
            self.voltage += power / current;
        }
        self.shared.extend(shared);
    }
}

impl Optimizer {
    /// Its own checks: how `modules` of `module` under the plant's `at`th optimizer, of
    /// `datasheet`, leave its input limits. With its inputs in series one input takes them all;
    /// tracked, each takes one.
    pub fn check(
        at: usize,
        (module, modules): (&ModuleType, u16),
        datasheet: &OptimizerType,
    ) -> Vec<Warning> {
        let on_one = match datasheet.inputs {
            OptimizerInputs::Series => modules,
            OptimizerInputs::Tracked => modules.min(1),
        };
        let volts = open_circuit_voltage(module, on_one, COLD);
        let voltage = (volts > datasheet.max_input_voltage).then_some(Warning::OptimizerVoltage {
            optimizer: at,
            volts,
            limit: datasheet.max_input_voltage,
        });
        let current =
            (module.isc > datasheet.max_input_current).then_some(Warning::OptimizerCurrent {
                optimizer: at,
                amperes: module.isc,
                limit: datasheet.max_input_current,
            });
        let watts = module.vmp * module.imp * f64::from(modules);
        let power = (watts > datasheet.max_input_power).then_some(Warning::OptimizerPower {
            optimizer: at,
            watts,
            limit: datasheet.max_input_power,
        });
        [voltage, current, power].into_iter().flatten().collect()
    }

    /// Its power upward: its modules' light, `below`, with their peak, tracked as its type
    /// says, as one unit of its string. Its own operating point is its modules' peak, so
    /// nothing comes down to it.
    pub fn up(&self, kind: &Kind, below: Vec<Dc>) -> Dc {
        let like = below.first().map_or(1, |dc| dc.like);
        let lits: Vec<Lit> = below.into_iter().map(|dc| dc.lit).collect();
        let own = kind.reference.as_ref().map(|reference| {
            let module = &kind.datasheet;
            let tracked: Vec<Vec<(f64, f64)>> = if self.converter.series {
                vec![lits.iter().flat_map(Lit::lights).collect()]
            } else {
                lits.iter().map(|lit| lit.lights().collect()).collect()
            };
            let mut own = Own {
                shared: Vec::new(),
                current: 0.0,
                voltage: 0.0,
                power: 0.0,
                converter: self.converter,
            };
            for lights in tracked {
                own.track(circuits(reference, module, lights));
            }
            own
        });
        Dc {
            lit: Lit::joined(lits),
            own,
            like,
        }
    }
}
