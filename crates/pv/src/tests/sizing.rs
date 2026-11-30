//! What sizing reads of a string's voltages and an inverter's limits (ADR 20).

use super::fixtures::MODULE;
use crate::{
    COLD, InverterLimits, InverterType, MpptInput, MpptLimits, longest_string,
    open_circuit_voltage, peak_voltage,
};

/// An input tracking 160–650 V from 160 V at up to 36 A.
const WINDOW: MpptLimits = MpptLimits {
    max_current: 36.0,
    min_voltage: 160.0,
    max_voltage: 650.0,
    start_voltage: 160.0,
};

#[test]
fn the_longest_string_keeps_its_cold_voltages_under_the_inverters_and_the_windows() {
    let window = WINDOW;
    // 17 × 44.87 V = 762.9 V open under 800 V; 17 × 37.21 V = 632.6 V at its peak under 650 V.
    assert_eq!(
        longest_string(&MODULE, Some(800.0), Some(&window)),
        Some(17)
    );
    // 13 × 44.87 V = 583.4 V under a 600 V inverter.
    assert_eq!(
        longest_string(&MODULE, Some(600.0), Some(&window)),
        Some(13)
    );
    assert_eq!(longest_string(&MODULE, Some(600.0), None), Some(13));
    // 15 × 37.21 V = 558.2 V under a 560 V window.
    let narrow = MpptLimits {
        max_voltage: 560.0,
        ..window
    };
    assert_eq!(longest_string(&MODULE, None, Some(&narrow)), Some(15));
    assert_eq!(longest_string(&MODULE, None, None), None);
}

#[test]
fn a_strings_peak_voltage_scales_by_the_voltage_coefficient() {
    // 18 × 34 V × (1 + 0.27 % × 35 K) = 669.8 V at −10 °C; 16 × 34 V at 25 °C.
    assert!((peak_voltage(&MODULE, 18, COLD) - 669.834).abs() < 1e-9);
    assert!((peak_voltage(&MODULE, 16, 25.0) - 544.0).abs() < 1e-9);
}

#[test]
fn a_string_open_circuit_voltage_rises_in_the_cold() {
    // 16 × 41 V × (1 + 0.27 %/K × 35 K), worked by hand.
    assert!((open_circuit_voltage(&MODULE, 16, COLD) - 717.992).abs() < 1e-9);
    assert!((open_circuit_voltage(&MODULE, 16, 25.0) - 656.0).abs() < 1e-9);
}

#[test]
fn an_inverter_types_limits_are_its_maximum_and_its_inputs() {
    let input = MpptInput {
        max_current: 16.0,
        min_voltage: 90.0,
        max_voltage: 560.0,
        start_voltage: 120.0,
    };
    let kind = InverterType {
        maker: "Maker".into(),
        model: "Model".into(),
        maker_country: None,
        made_in: None,
        max_input_voltage: 600.0,
        ac_rating: 5000.0,
        efficiency: 97.0,
        inputs: vec![input],
    };
    let limits = InverterLimits::from(&kind);
    assert_eq!(limits.max_input_voltage, Some(600.0));
    assert_eq!(limits.inputs, Some(kind.limits()));
}
