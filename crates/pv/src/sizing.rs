//! MPPT window warnings (ADR 20): where a layout leaves an MPPT input's limits at −10 °C or at a
//! 70 °C cell. They warn and never refuse: the plant may already exist.

use std::collections::BTreeMap;

use crate::{COLD, InverterType, ModuleType, MpptLimits, open_circuit_voltage};

/// The cell temperature in °C a string's lowest maximum-power voltage is reckoned at.
pub const HOT: f64 = 70.0;

/// A string as sizing reads it: its inverter by device, its MPPT input from 1, and its modules.
/// A string without a device or an input is on no input; one without a module type has no
/// voltage to judge.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Wired {
    pub device: Option<u32>,
    pub input: Option<u32>,
    pub module: Option<ModuleType>,
    pub modules: u16,
}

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

/// Where a layout leaves an MPPT input's limits; a string by its position in the layout.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Sizing {
    /// Its open-circuit voltage at −10 °C stays below the input's start voltage.
    Start {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its maximum-power voltage at a 70 °C cell lies below the input's window.
    Low {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its maximum-power voltage at −10 °C lies above the input's window.
    High {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// Its open-circuit voltage at −10 °C exceeds the inverter's maximum DC input voltage.
    Open {
        string: usize,
        volts: f64,
        limit: f64,
    },
    /// The input's parallel strings' short-circuit currents sum over its maximum input current.
    Current {
        device: u32,
        input: u32,
        amperes: f64,
        limit: f64,
    },
    /// The input's parallel strings differ in module count (ADR 17).
    Uneven { device: u32, input: u32 },
    /// The string names an input its inverter does not have.
    NoInput { string: usize },
    /// The string is on no input: it names no inverter or no input of one.
    OnNoInput { string: usize },
}

/// A string's maximum-power voltage at a cell temperature in °C, by the datasheet's voltage
/// coefficient, as its open-circuit voltage scales.
#[must_use]
pub fn peak_voltage(module: &ModuleType, modules: u16, temperature: f64) -> f64 {
    let per_module =
        module.vmp * (module.voltage_coefficient / 100.0).mul_add(temperature - 25.0, 1.0);
    per_module * f64::from(modules)
}

/// How string `string` leaves the window of its input.
fn window(
    string: usize,
    (module, modules): (&ModuleType, u16),
    limits: &MpptLimits,
) -> Vec<Sizing> {
    let open = open_circuit_voltage(module, modules, COLD);
    let start = (open < limits.start_voltage).then_some(Sizing::Start {
        string,
        volts: open,
        limit: limits.start_voltage,
    });
    let hot = peak_voltage(module, modules, HOT);
    let low = (hot < limits.min_voltage).then_some(Sizing::Low {
        string,
        volts: hot,
        limit: limits.min_voltage,
    });
    let cold = peak_voltage(module, modules, COLD);
    let high = (cold > limits.max_voltage).then_some(Sizing::High {
        string,
        volts: cold,
        limit: limits.max_voltage,
    });
    [start, low, high].into_iter().flatten().collect()
}

/// What the strings in parallel on one input do to it together.
fn shared(
    device: u32,
    input: u32,
    strings: &[(&Wired, &ModuleType)],
    limits: &MpptLimits,
) -> Vec<Sizing> {
    let amperes: f64 = strings.iter().map(|(_, module)| module.isc).sum();
    let current = (amperes > limits.max_current).then_some(Sizing::Current {
        device,
        input,
        amperes,
        limit: limits.max_current,
    });
    let uneven = strings
        .windows(2)
        .any(|pair| matches!(pair, [(a, _), (b, _)] if a.modules != b.modules))
        .then_some(Sizing::Uneven { device, input });
    [current, uneven].into_iter().flatten().collect()
}

/// Whether string `string`'s open-circuit voltage at −10 °C exceeds `limit`, the inverter's
/// maximum DC input voltage.
fn open(string: usize, (module, modules): (&ModuleType, u16), limit: f64) -> Option<Sizing> {
    let volts = open_circuit_voltage(module, modules, COLD);
    (volts > limit).then_some(Sizing::Open {
        string,
        volts,
        limit,
    })
}

/// Every MPPT window warning of `strings`.
///
/// Each string's own come first in the layout's order, then each input's by device and input.
/// `inverters` holds what is known of each inverter's limits; a string on an inverter without
/// them, or with no module yet, warns nothing.
#[must_use]
pub fn window_warnings(
    strings: &[Wired],
    inverters: &BTreeMap<u32, InverterLimits>,
) -> Vec<Sizing> {
    // None without the inverter's inputs; else the input's, none where it has no such input.
    let limits = |device: u32, input: u32| {
        let inputs = inverters.get(&device)?.inputs.as_ref()?;
        // Inputs count from 1: input 0 is none of them.
        let at = usize::try_from(input).ok().and_then(|at| at.checked_sub(1));
        Some(at.and_then(|at| inputs.get(at)))
    };
    let own = strings.iter().enumerate().flat_map(|(string, wired)| {
        let (Some(device), Some(input)) = (wired.device, wired.input) else {
            return vec![Sizing::OnNoInput { string }];
        };
        let Some(module) = wired.module.as_ref() else {
            return Vec::new();
        };
        let of = (module, wired.modules);
        let mut found = match limits(device, input) {
            None => Vec::new(),
            Some(None) => vec![Sizing::NoInput { string }],
            Some(Some(_)) if wired.modules == 0 => Vec::new(),
            Some(Some(found)) => window(string, of, found),
        };
        let maximum = inverters
            .get(&device)
            .and_then(|inverter| inverter.max_input_voltage);
        found.extend(maximum.and_then(|limit| open(string, of, limit)));
        found
    });
    let mut inputs: BTreeMap<(u32, u32), Vec<(&Wired, &ModuleType)>> = BTreeMap::new();
    for wired in strings.iter().filter(|wired| wired.modules > 0) {
        if let (Some(device), Some(input), Some(module)) =
            (wired.device, wired.input, wired.module.as_ref())
        {
            inputs
                .entry((device, input))
                .or_default()
                .push((wired, module));
        }
    }
    let together = inputs.iter().flat_map(|((device, input), on)| {
        limits(*device, *input)
            .flatten()
            .map_or_else(Vec::new, |found| shared(*device, *input, on, found))
    });
    own.chain(together).collect()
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
