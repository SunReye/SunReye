//! The inverter kind of the plan (ADR 34): the sum of its MPPT inputs on the DC side, and its AC
//! side's output for it.

use crate::AcSide;

/// An inverter of a plan: its inputs are the input nodes just before it.
#[derive(Debug)]
pub struct Inverter {
    /// From its inverter type; without one it has no AC side (ADR 27).
    pub ac: Option<AcSide>,
    /// How many of the inputs before it are its own.
    pub inputs: usize,
}

impl Inverter {
    /// Its power upward on the DC side: the sum of its `inputs`' watts. Its inputs track for
    /// themselves, so nothing comes down to it, and its maximum DC voltage is its strings' check.
    pub fn up(inputs: &[f64]) -> f64 {
        inputs.iter().sum()
    }
}

impl AcSide {
    /// AC watts and the watts the rating clips, for `dc` watts: pvlib's `inverter.pvwatts`, its
    /// nominal efficiency the European weighted one and its DC rating the AC rating over that.
    pub(crate) fn output(self, dc: f64) -> (f64, f64) {
        if dc <= 0.0 {
            return (0.0, 0.0);
        }
        let nominal = self.efficiency / 100.0;
        let load = dc * nominal / self.rating;
        let efficiency = nominal / 0.9637 * (-0.0059 / load + (-0.0162f64).mul_add(load, 0.9858));
        let curve = (efficiency * dc).max(0.0);
        let ac = curve.min(self.rating);
        (ac, curve - ac)
    }
}
