//! Each module's year (ADR 37, #996): the losses that arise in it are its own, as its tally holds
//! them; mismatch is its own peak less what it delivers at its input's operating point free of
//! limits; each loss after that is shared by what each module carries into it, step by step,
//! within the string, input, inverter or micro-inverter it arises in. So a module's losses sum
//! to its whole loss, and the modules' to their inverters' chains, loss by loss.

use std::ops::Range;

use crate::chain::{Chain, Loss};
use crate::string::ModuleTally;
use crate::unit_year::UnitYear;

/// The watts an inverter or micro-inverter carries past its DC sum in one step.
#[derive(Debug, Clone, Copy, Default)]
pub struct Past {
    /// Its DC sum, past the strings' cables.
    pub dc: f64,
    /// Past its efficiency curve, before its AC rating.
    pub curve: f64,
    pub ac: f64,
    /// Past its AC cable.
    pub grid: f64,
}

impl Past {
    /// What it leaves of a module's `dc` watts at `loss`'s stage past the DC sum.
    fn of(&self, loss: Loss, dc: f64) -> Option<f64> {
        let left = match loss {
            Loss::Inverter => self.curve,
            Loss::Clipping => self.ac,
            Loss::AcCable => self.grid,
            Loss::Horizon
            | Loss::BeamShading
            | Loss::DiffuseShading
            | Loss::Incidence
            | Loss::Soiling
            | Loss::IrradianceLevel
            | Loss::Temperature
            | Loss::String
            | Loss::Mismatch
            | Loss::MpptLimits
            | Loss::DcCable => return None,
        };
        Some(if self.dc > 0.0 {
            dc * left / self.dc
        } else {
            0.0
        })
    }
}

/// A string's watts in one step before and after its DC cable.
#[derive(Debug, Clone, Copy)]
pub struct Cabled {
    pub before: f64,
    pub after: f64,
}

/// Each module's chain as it adds up, in plan order, and where each string's and
/// micro-inverter's modules stand among them.
pub struct Modules {
    /// Each string's modules and what its own loss leaves of its current.
    strings: Vec<(Range<usize>, f64)>,
    micro_inverters: Vec<Range<usize>>,
    pub chains: Vec<Chain>,
}

impl Modules {
    /// Nothing yet: each string's modules, `strings`, with its chain's `kept` share and its
    /// inverter's chain, `chain_of_string`; each micro-inverter's, `micro_inverters`, with its own.
    pub fn of(
        strings: Vec<(Range<usize>, f64)>,
        micro_inverters: Vec<Range<usize>>,
        chains: (&dyn Fn(usize) -> Chain, &dyn Fn(usize) -> Chain),
    ) -> Self {
        let count = strings
            .iter()
            .map(|(range, _)| range.end)
            .chain(micro_inverters.iter().map(|range| range.end))
            .max()
            .unwrap_or(0);
        let mut of = vec![Chain::default(); count];
        let (of_string, of_micro) = chains;
        for (s, (range, _)) in strings.iter().enumerate() {
            for chain in of.get_mut(range.clone()).unwrap_or_default() {
                *chain = of_string(s);
            }
        }
        for (m, range) in micro_inverters.iter().enumerate() {
            for chain in of.get_mut(range.clone()).unwrap_or_default() {
                *chain = of_micro(m);
            }
        }
        Self {
            strings,
            micro_inverters,
            chains: of,
        }
    }

    /// Adds string `string`'s modules' watts past the DC sum in one step, held for `hours` in
    /// `month`: each its watts at the operating point, `actual`, its string's cable's watts and its
    /// inverter's past its DC sum.
    pub fn add_string(
        &mut self,
        string: usize,
        actual: &[f64],
        (cabled, past): (Cabled, Past),
        (month, hours): (usize, f64),
    ) {
        let Some((range, _)) = self.strings.get(string).cloned() else {
            return;
        };
        let carried = if cabled.before > 0.0 {
            cabled.after / cabled.before
        } else {
            0.0
        };
        let chains = self.chains.get_mut(range).unwrap_or_default();
        for (chain, &watts) in chains.iter_mut().zip(actual) {
            add_past(chain, (watts * carried, past), (month, hours));
        }
    }

    /// The same for micro-inverter `micro`'s modules: no cable.
    pub fn add_micro(
        &mut self,
        micro: usize,
        actual: &[f64],
        past: Past,
        (month, hours): (usize, f64),
    ) {
        let Some(range) = self.micro_inverters.get(micro).cloned() else {
            return;
        };
        let chains = self.chains.get_mut(range).unwrap_or_default();
        for (chain, &watts) in chains.iter_mut().zip(actual) {
            add_past(chain, (watts, past), (month, hours));
        }
    }

    /// Adds the stages that arise in string `string`'s modules up to the operating point, by
    /// month: each module's own as its unit's `year` holds them, the string's first module its
    /// `first`th.
    pub fn add_string_months(&mut self, string: usize, (year, first): (&UnitYear, usize)) {
        let Some((range, keep)) = self.strings.get(string).cloned() else {
            return;
        };
        let chains = self.chains.get_mut(range).unwrap_or_default();
        for (k, chain) in chains.iter_mut().enumerate() {
            add_own(chain, year.module_months(first + k), keep);
        }
    }

    /// The same for micro-inverter `micro`'s modules, which no string loss takes.
    pub fn add_micro_months(&mut self, micro: usize, year: &UnitYear) {
        let Some(range) = self.micro_inverters.get(micro).cloned() else {
            return;
        };
        let chains = self.chains.get_mut(range).unwrap_or_default();
        for (k, chain) in chains.iter_mut().enumerate() {
            add_own(chain, year.module_months(k), 1.0);
        }
    }

    /// How many modules string `string` has.
    pub fn string_modules(&self, string: usize) -> usize {
        self.strings.get(string).map_or(0, |(range, _)| range.len())
    }

    /// Its chains totalled, each its months added in calendar order.
    pub fn totalled(self) -> Self {
        Self {
            chains: self.chains.into_iter().map(Chain::totalled).collect(),
            ..self
        }
    }
}

/// Adds a module's watts past its string's cable, `dc`, held for `hours` in `month`, to `chain`'s
/// stages past the DC sum, as its inverter's past its own, `past`, share them.
fn add_past(chain: &mut Chain, (dc, past): (f64, Past), (month, hours): (usize, f64)) {
    for step in &mut chain.steps {
        let watts = match step.loss {
            Loss::DcCable => dc,
            Loss::Inverter | Loss::Clipping | Loss::AcCable => {
                past.of(step.loss, dc).unwrap_or(0.0)
            }
            Loss::Horizon
            | Loss::BeamShading
            | Loss::DiffuseShading
            | Loss::Incidence
            | Loss::Soiling
            | Loss::IrradianceLevel
            | Loss::Temperature
            | Loss::String
            | Loss::Mismatch
            | Loss::MpptLimits => continue,
        };
        step.after.add(month, watts * hours);
    }
}

/// Adds a module's own stages by month, `months`, to `chain`: what arises in it, what its string's
/// loss leaves of it by `keep`, and what it delivers free of limits and where it runs.
fn add_own(chain: &mut Chain, months: &[ModuleTally], keep: f64) {
    for (month, module) in months.iter().enumerate() {
        chain
            .planes
            .add(month, module.light.first().copied().unwrap_or(0.0));
        for step in &mut chain.steps {
            let watts = match step.loss {
                Loss::Horizon => module.light.get(1).copied(),
                Loss::BeamShading => module.light.get(2).copied(),
                Loss::DiffuseShading => module.light.get(3).copied(),
                Loss::Incidence => module.light.get(4).copied(),
                Loss::Soiling => module.light.get(5).copied(),
                Loss::IrradianceLevel => Some(module.cool),
                Loss::Temperature => Some(module.warm),
                Loss::String => Some(keep * module.warm),
                Loss::Mismatch => Some(module.free),
                Loss::MpptLimits => Some(module.actual),
                Loss::DcCable | Loss::Inverter | Loss::Clipping | Loss::AcCable => None,
            };
            if let Some(watts) = watts {
                step.after.add(month, watts);
            }
        }
    }
}
