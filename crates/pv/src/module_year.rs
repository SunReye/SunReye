//! Each module's year (ADR 37, #996): the losses that arise in it are its own, as its tally holds
//! them; mismatch is its own peak less what it delivers at its input's operating point free of
//! limits; each loss after that is shared by what each module carries into it, step by step,
//! within the string, input, inverter or micro-inverter it arises in. So a module's losses sum
//! to its whole loss, and the modules' to their inverters' chains, loss by loss.

use std::ops::Range;

use crate::chain::{Chain, Loss};
use crate::string::ModuleTally;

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

    /// Adds string `string`'s modules' watts in one step, held for `hours` in `month`: `own`,
    /// the step's module tallies, its cable's watts and its inverter's past its DC sum.
    pub fn add_string(
        &mut self,
        string: usize,
        own: &[ModuleTally],
        (cabled, past): (Cabled, Past),
        (month, hours): (usize, f64),
    ) {
        let Some((range, keep)) = self.strings.get(string).cloned() else {
            return;
        };
        let carried = if cabled.before > 0.0 {
            cabled.after / cabled.before
        } else {
            0.0
        };
        for (chain, module) in self
            .chains
            .get_mut(range.clone())
            .unwrap_or_default()
            .iter_mut()
            .zip(own.get(range).unwrap_or_default())
        {
            let dc = module.actual * carried;
            add(chain, module, (keep, dc, past), (month, hours));
        }
    }

    /// The same for micro-inverter `micro`'s modules: no string loss and no cable.
    pub fn add_micro(
        &mut self,
        micro: usize,
        own: &[ModuleTally],
        past: Past,
        (month, hours): (usize, f64),
    ) {
        let Some(range) = self.micro_inverters.get(micro).cloned() else {
            return;
        };
        for (chain, module) in self
            .chains
            .get_mut(range.clone())
            .unwrap_or_default()
            .iter_mut()
            .zip(own.get(range).unwrap_or_default())
        {
            add(chain, module, (1.0, module.actual, past), (month, hours));
        }
    }

    /// Its chains totalled, each its months added in calendar order.
    pub fn totalled(self) -> Self {
        Self {
            chains: self.chains.into_iter().map(Chain::totalled).collect(),
            ..self
        }
    }
}

/// Adds one module's watts in one step to `chain`, held for `hours` in `month`: its tally, what
/// its string's loss leaves, its watts past its string's cable, and its inverter's past the DC
/// sum.
fn add(
    chain: &mut Chain,
    module: &ModuleTally,
    (keep, dc, past): (f64, f64, Past),
    (month, hours): (usize, f64),
) {
    chain
        .planes
        .add(month, module.light.first().copied().unwrap_or(0.0) * hours);
    for step in &mut chain.steps {
        let watts = match step.loss {
            Loss::Horizon => module.light.get(1),
            Loss::BeamShading => module.light.get(2),
            Loss::DiffuseShading => module.light.get(3),
            Loss::Incidence => module.light.get(4),
            Loss::Soiling => module.light.get(5),
            Loss::IrradianceLevel => Some(&module.cool),
            Loss::Temperature => Some(&module.warm),
            Loss::Mismatch => Some(&module.free),
            Loss::MpptLimits => Some(&module.actual),
            Loss::DcCable => Some(&dc),
            Loss::String | Loss::Inverter | Loss::Clipping | Loss::AcCable => None,
        };
        let watts = match (watts, step.loss) {
            (Some(&watts), _) => watts,
            (None, Loss::String) => keep * module.warm,
            (None, loss) => past.of(loss, dc).unwrap_or(0.0),
        };
        step.after.add(month, watts * hours);
    }
}
