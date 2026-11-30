//! What sizing reads (ADR 20): a string's voltages at −10 °C and at a 70 °C cell against an
//! inverter's limits, which the plan's checks warn by and auto-stringing cuts by.

use crate::{COLD, InverterType, ModuleType, MpptLimits, open_circuit_voltage};

/// The cell temperature in °C a string's lowest maximum-power voltage is reckoned at.
pub const HOT: f64 = 70.0;

/// What sizing reads of one inverter: its maximum DC input voltage and its MPPT inputs' limits, in
/// the inputs' order, each where it is known.
#[derive(Debug, Clone, PartialEq)]
pub struct InverterLimits {
    pub max_input_voltage: Option<f64>,
    pub inputs: Option<Vec<MpptLimits>>,
}

impl From<&InverterType> for InverterLimits {
    fn from(kind: &InverterType) -> Self {
        Self {
            max_input_voltage: Some(kind.max_input_voltage),
            inputs: Some(kind.limits()),
        }
    }
}

/// A string's maximum-power voltage at a cell temperature in °C, by the datasheet's voltage
/// coefficient, as its open-circuit voltage scales.
#[must_use]
pub fn peak_voltage(module: &ModuleType, modules: u16, temperature: f64) -> f64 {
    let per_module =
        module.vmp * (module.voltage_coefficient / 100.0).mul_add(temperature - 25.0, 1.0);
    per_module * f64::from(modules)
}

/// The most modules of `module` in series that auto-stringing wires (ADR 20).
///
/// Its open-circuit voltage at −10 °C stays within the inverter's maximum DC input voltage and its
/// maximum-power voltage there within the input's window. None without either limit.
#[must_use]
pub fn longest_string(
    module: &ModuleType,
    max_input_voltage: Option<f64>,
    limits: Option<&MpptLimits>,
) -> Option<u16> {
    let open = max_input_voltage.map(|limit| limit / open_circuit_voltage(module, 1, COLD));
    let peak = limits.map(|limits| limits.max_voltage / peak_voltage(module, 1, COLD));
    let most = match (open, peak) {
        (Some(open), Some(peak)) => open.min(peak),
        (one, other) => one.or(other)?,
    };
    // The same rounding the warnings compare with: a string at the limit is not over it.
    let whole = most.floor().clamp(0.0, f64::from(u16::MAX));
    #[expect(
        clippy::cast_possible_truncation,
        clippy::cast_sign_loss,
        reason = "clamped to u16's range just above"
    )]
    Some(whole as u16)
}
