//! The AC-circuit kind of the plan (ADR 34): the sum of its micro-inverters' AC power, the AC
//! side's counterpart of a string. Its count is checked by the plant, which knows its types.

/// An AC circuit of a plan: its micro-inverters are the micro-inverter nodes just before it.
#[derive(Debug)]
pub struct AcCircuit {
    /// How many of the micro-inverters before it are its own.
    pub micro_inverters: usize,
}

impl AcCircuit {
    /// Its power upward: the sum of its micro-inverters' AC watts.
    pub fn up(micro_inverters: &[f64]) -> f64 {
        micro_inverters.iter().sum()
    }
}
