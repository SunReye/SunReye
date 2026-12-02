//! A unit's year (ADR 37, #998): an MPPT input's or a micro-inverter's watts over a run, as later
//! runs keep them. What passes DC is kept per lit sample, for the arithmetic after DC; what adds
//! up linearly is kept by month alone.

use crate::bytes::{Reader, Writer};
use crate::module::{Open, Rays};
use crate::plan::{Step, Tallies, Unit, UnitKind};
use crate::string::{ModuleTally, Tally};
use crate::year::Shaded;
use crate::{Horizon, Sky};

/// A sample of a run's weather with light: its sky and the UTC month it counts in.
pub struct Lit {
    pub sky: Sky,
    pub month: usize,
}

/// What a run gives every unit beside the plan: the horizon, what soiling leaves of the light,
/// and the hours each sample is held for.
#[derive(Clone, Copy)]
pub struct Given<'a> {
    pub horizon: Option<&'a Horizon>,
    pub clean: f64,
    pub hours: f64,
}

/// A unit's year: per lit sample, its volts (none for a micro-inverter), its watts before the
/// DC cables and at its peak free of limits, each string's watts and each module's at the
/// operating point; by month, what adds up linearly, the unit's strings' stages (or the
/// micro-inverter's) and each module's own.
#[derive(Debug, Clone, PartialEq)]
pub struct UnitYear {
    strings: usize,
    modules: usize,
    pub voltage: Vec<f64>,
    pub power: Vec<f64>,
    pub free: Vec<f64>,
    string_watts: Vec<f64>,
    actual: Vec<f64>,
    pub months: [Tally; 12],
    /// Each module's own stages by month, then the next module's.
    module_months: Vec<ModuleTally>,
}

impl UnitYear {
    /// The year of `unit` of `shaded`'s plan over `lit`, under what the run gives.
    pub fn of(shaded: &Shaded, unit: &Unit, lit: &[Lit], given: Given) -> Self {
        let mut year = Self {
            strings: unit.strings.len(),
            modules: unit.modules.len(),
            voltage: Vec::with_capacity(lit.len()),
            power: Vec::with_capacity(lit.len()),
            free: Vec::with_capacity(lit.len()),
            string_watts: Vec::with_capacity(lit.len() * unit.strings.len()),
            actual: Vec::with_capacity(lit.len() * unit.modules.len()),
            months: [Tally::default(); 12],
            module_months: vec![ModuleTally::default(); 12 * unit.modules.len()],
        };
        let mut tallies = Tallies::default();
        for sample in lit {
            let step = walked(shaded, unit, sample, given, &mut tallies);
            let (power, voltage, (stages, free)) = match unit.kind {
                UnitKind::Input(_) => {
                    let tracked = step.inputs.first().copied().unwrap_or_default();
                    let free = tallies.free.first().copied().unwrap_or(0.0);
                    self_strings(&mut year.string_watts, &step.strings, year.strings);
                    (
                        tracked.power,
                        tracked.voltage,
                        (Tally::sum(&tallies.strings), free),
                    )
                }
                UnitKind::MicroInverter(_) => {
                    let dc = step.micro_inverters.first().map_or(0.0, |&(dc, _)| dc);
                    let tally = tallies.micro_inverters.first().copied().unwrap_or_default();
                    (dc, 0.0, (tally.stages, tally.free))
                }
            };
            year.power.push(power);
            year.voltage.push(voltage);
            year.free.push(free);
            year.add(sample.month, &stages, &tallies.modules, given.hours);
        }
        year
    }

    /// Adds one sample's linear watts, held for `hours` in `month`, and keeps its modules'
    /// watts at the operating point.
    fn add(&mut self, month: usize, stages: &Tally, modules: &[ModuleTally], hours: f64) {
        if let Some(sum) = self.months.get_mut(month) {
            sum.add(stages, hours);
        }
        for k in 0..self.modules {
            let module = modules.get(k).copied().unwrap_or_default();
            self.actual.push(module.actual);
            if let Some(sum) = self.module_months.get_mut(k * 12 + month) {
                sum.add(&module, hours);
            }
        }
    }

    /// Each string's watts at lit sample `t`, before the DC cables.
    pub fn strings_at(&self, t: usize) -> &[f64] {
        self.string_watts
            .get(t * self.strings..(t + 1) * self.strings)
            .unwrap_or_default()
    }

    /// Each module's watts at the operating point at lit sample `t`.
    pub fn actual_at(&self, t: usize) -> &[f64] {
        self.actual
            .get(t * self.modules..(t + 1) * self.modules)
            .unwrap_or_default()
    }

    /// Module `k`'s own stages by month.
    pub fn module_months(&self, k: usize) -> &[ModuleTally] {
        self.module_months
            .get(k * 12..(k + 1) * 12)
            .unwrap_or_default()
    }
}

/// `unit`'s step under `sample`'s sky, its shade looked up and traced for its modules alone,
/// tallied into `tallies`.
fn walked(shaded: &Shaded, unit: &Unit, sample: &Lit, given: Given, tallies: &mut Tallies) -> Step {
    let sun = sample.sky.sun;
    let looked = shaded
        .table
        .shade_of(shaded.plan, shaded.occluders, sun, unit.modules.clone());
    let rays = Rays {
        shade: looked.shade(),
        open: Open {
            clean: given.clean,
            ..shaded.views.open(given.horizon, sun)
        },
    };
    shaded
        .plan
        .walk(unit.nodes.clone(), &sample.sky, rays, Some(tallies))
}

/// Keeps one sample's string watts, `count` of them.
fn self_strings(kept: &mut Vec<f64>, watts: &[f64], count: usize) {
    kept.extend((0..count).map(|k| watts.get(k).copied().unwrap_or(0.0)));
}

impl Tally {
    /// Adds `other`'s stages, each times `by`.
    pub fn add(&mut self, other: &Self, by: f64) {
        for (sum, light) in self.light.iter_mut().zip(other.light) {
            *sum += light * by;
        }
        self.cool += other.cool * by;
        self.warm += other.warm * by;
        self.kept += other.kept * by;
    }
}

impl ModuleTally {
    /// Adds `other`'s stages, each times `by`.
    pub fn add(&mut self, other: &Self, by: f64) {
        for (sum, light) in self.light.iter_mut().zip(other.light) {
            *sum += light * by;
        }
        self.cool += other.cool * by;
        self.warm += other.warm * by;
        self.free += other.free * by;
        self.actual += other.actual * by;
    }
}

impl UnitYear {
    /// The year as the browser keeps it between sessions (#999).
    pub fn write(&self, out: &mut Writer) {
        out.count(self.strings)
            .count(self.modules)
            .floats(&self.voltage)
            .floats(&self.power)
            .floats(&self.free)
            .floats(&self.string_watts)
            .floats(&self.actual);
        for tally in &self.months {
            out.floats(&tally.light)
                .floats(&[tally.cool, tally.warm, tally.kept]);
        }
        out.count(self.module_months.len());
        for tally in &self.module_months {
            out.floats(&tally.light)
                .floats(&[tally.cool, tally.warm, tally.free, tally.actual]);
        }
    }

    /// A year [`Self::write`] wrote; none where the bytes are not one.
    pub fn read(bytes: &mut Reader) -> Option<Self> {
        let (strings, modules) = (bytes.count()?, bytes.count()?);
        let (voltage, power, free) = (bytes.floats()?, bytes.floats()?, bytes.floats()?);
        let (string_watts, actual) = (bytes.floats()?, bytes.floats()?);
        let mut months = [Tally::default(); 12];
        for month in &mut months {
            let light = bytes.array()?;
            let [cool, warm, kept] = bytes.array()?;
            *month = Tally {
                light,
                cool,
                warm,
                kept,
            };
        }
        let module_months = (0..bytes.count()?)
            .map(|_| {
                let light = bytes.array()?;
                let [cool, warm, free, actual] = bytes.array()?;
                Some(ModuleTally {
                    light,
                    cool,
                    warm,
                    free,
                    actual,
                })
            })
            .collect::<Option<_>>()?;
        Some(Self {
            strings,
            modules,
            voltage,
            power,
            free,
            string_watts,
            actual,
            months,
            module_months,
        })
    }
}
