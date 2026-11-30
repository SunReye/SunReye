//! A plan's warnings (ADR 34): each kind's checks over a plant, at −10 °C and at a 70 °C cell.
//!
//! The module's datasheet: Voc 41 V, Vmp 34 V, Isc 12.5 A, −0.27 %/K. At −10 °C its voltages
//! grow by 1.0945, at 70 °C they shrink by 0.8785.

use super::fixtures::MODULE;
use crate::{
    InverterLimits, MpptLimits, Plan, Plane, Plant, PlantInverter, PlantModule, PlantString,
    Warning, Wiring,
};

/// Inverter 1 taking 1000 V, with two inputs, each tracking 160–650 V from 160 V at up to 36 A.
fn inverter() -> PlantInverter {
    let input = MpptLimits {
        max_current: 36.0,
        min_voltage: 160.0,
        max_voltage: 650.0,
        start_voltage: 160.0,
    };
    PlantInverter {
        device: 1,
        limits: InverterLimits {
            max_input_voltage: Some(1000.0),
            inputs: Some(vec![input, input]),
        },
        ac: None,
    }
}

/// The inverter above, taking at most `volts` on its DC side.
fn taking(volts: f64) -> PlantInverter {
    let mut inverter = inverter();
    inverter.limits.max_input_voltage = Some(volts);
    inverter
}

/// `modules` in series on input `input` of inverter 1, without places.
fn string(input: u32, modules: u16) -> PlantString {
    PlantString {
        wiring: Wiring::Typed {
            module: Some(MODULE),
            count: modules,
            plane: None,
        },
        loss: 0.0,
        device: Some(1),
        input: Some(input),
    }
}

fn plant(strings: &[PlantString], inverter: PlantInverter) -> Plant {
    Plant {
        occluders: Vec::new(),
        optimizers: Vec::new(),
        modules: Vec::new(),
        strings: strings.to_vec(),
        inverters: vec![inverter],
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

/// What the plan of `strings` on `inverter` warns of.
fn on(strings: &[PlantString], inverter: PlantInverter) -> Vec<Warning> {
    Plan::compile(&plant(strings, inverter)).warnings().to_vec()
}

fn warnings(strings: &[PlantString]) -> Vec<Warning> {
    on(strings, inverter())
}

#[test]
fn a_string_inside_its_inputs_window_passes() {
    assert_eq!(warnings(&[string(1, 10), string(2, 10)]), vec![]);
}

#[test]
fn a_string_too_short_to_start_in_the_cold_never_starts_and_runs_low_too() {
    // 3 × 41 V × (1 + 0.27 % × 35 K) = 134.6 V under the 160 V start; each limit left is told.
    let [
        Warning::Start {
            string: 0,
            volts,
            limit,
        },
        Warning::Low {
            string: 0,
            volts: hot,
            ..
        },
    ] = warnings(&[string(1, 3)])[..]
    else {
        panic!("{:?}", warnings(&[string(1, 3)]));
    };
    assert!((volts - 134.6235).abs() < 1e-9);
    assert!((limit - 160.0).abs() < 1e-9);
    // 3 × 34 V × (1 − 0.27 % × 45 K) = 89.6 V under the window's 160 V.
    assert!((hot - 89.607).abs() < 1e-9);
}

#[test]
fn a_string_whose_hot_peak_lies_under_the_window_is_held_off_it() {
    // 5 × 34 V × (1 − 0.27 % × 45 K) = 149.3 V under the window's 160 V; it starts at 224 V.
    let [
        Warning::Low {
            string: 0,
            volts,
            limit,
        },
    ] = warnings(&[string(1, 5)])[..]
    else {
        panic!("{:?}", warnings(&[string(1, 5)]));
    };
    assert!((volts - 149.345).abs() < 1e-9);
    assert!((limit - 160.0).abs() < 1e-9);
    // 6 × 29.869 V = 179.2 V are in.
    assert_eq!(warnings(&[string(1, 6)]), vec![]);
}

#[test]
fn a_string_whose_cold_peak_lies_over_the_window_is_clipped() {
    // 18 × 34 V × 1.0945 = 669.8 V over the window's 650 V; 17, 632.6 V, are in.
    let [
        Warning::High {
            string: 0,
            volts,
            limit,
        },
    ] = warnings(&[string(1, 18)])[..]
    else {
        panic!("{:?}", warnings(&[string(1, 18)]));
    };
    assert!((volts - 669.834).abs() < 1e-9);
    assert!((limit - 650.0).abs() < 1e-9);
    assert_eq!(warnings(&[string(1, 17)]), vec![]);
}

#[test]
fn parallel_strings_over_the_inputs_current_warn() {
    // 3 × 12.5 A = 37.5 A over 36 A; two, 25 A, stay under.
    let found = warnings(&[string(2, 10), string(2, 10), string(2, 10)]);
    assert_eq!(
        found,
        vec![Warning::Current {
            device: 1,
            input: 2,
            amperes: 37.5,
            limit: 36.0
        }]
    );
    assert_eq!(warnings(&[string(2, 10), string(2, 10)]), vec![]);
}

#[test]
fn parallel_strings_of_different_lengths_warn() {
    assert_eq!(
        warnings(&[string(1, 10), string(1, 12), string(2, 10)]),
        vec![Warning::Uneven {
            device: 1,
            input: 1
        }]
    );
}

#[test]
fn a_string_on_an_input_the_inverter_lacks_warns() {
    assert_eq!(
        warnings(&[string(3, 10)]),
        vec![Warning::NoInput { string: 0 }]
    );
    // Inputs count from 1.
    assert_eq!(
        warnings(&[string(0, 10)]),
        vec![Warning::NoInput { string: 0 }]
    );
}

#[test]
fn a_string_on_no_input_warns_whatever_it_holds_and_the_others_are_judged_without_it() {
    let on_no_input = |device, input, module| PlantString {
        wiring: Wiring::Typed {
            module,
            count: 3,
            plane: None,
        },
        device,
        input,
        ..string(1, 3)
    };
    let found = warnings(&[
        on_no_input(None, None, Some(MODULE)),
        on_no_input(Some(1), None, Some(MODULE)),
        on_no_input(None, Some(1), None),
        string(1, 10),
    ]);

    assert_eq!(
        found,
        vec![
            Warning::OnNoInput { string: 0 },
            Warning::OnNoInput { string: 1 },
            Warning::OnNoInput { string: 2 },
        ]
    );
}

#[test]
fn an_empty_string_and_an_inverter_the_plant_lacks_warn_nothing() {
    assert_eq!(warnings(&[string(1, 0)]), vec![]);
    let unknown = PlantString {
        device: Some(9),
        ..string(5, 3)
    };
    assert_eq!(warnings(&[unknown]), vec![]);
}

#[test]
fn a_string_without_a_module_type_has_no_voltage_to_judge() {
    let untyped = PlantString {
        wiring: Wiring::Typed {
            module: None,
            count: 30,
            plane: None,
        },
        ..string(3, 0)
    };

    assert_eq!(on(&[untyped], taking(600.0)), vec![]);
}

#[test]
fn a_string_whose_cold_open_circuit_voltage_exceeds_the_inverters_maximum_warns() {
    // 14 × 41 V × (1 + 0.27 % × 35 K) = 628.2 V over 600 V; 13 modules, 583.4 V, stay under.
    let found = on(&[string(1, 14), string(2, 13)], taking(600.0));
    let [
        Warning::Open {
            string: 0,
            volts,
            limit,
        },
    ] = found[..]
    else {
        panic!("{found:?}");
    };
    assert!((volts - 628.243).abs() < 1e-9);
    assert!((limit - 600.0).abs() < 1e-9);
}

#[test]
fn an_inverter_without_listed_inputs_still_has_its_maximum_checked() {
    let only = PlantInverter {
        limits: InverterLimits {
            max_input_voltage: Some(600.0),
            inputs: None,
        },
        ..inverter()
    };
    assert!(matches!(
        on(&[string(4, 14)], only.clone())[..],
        [Warning::Open { string: 0, .. }]
    ));
    assert_eq!(on(&[string(4, 13)], only), vec![]);
}

#[test]
fn a_string_of_placed_modules_is_judged_by_their_count_and_their_type() {
    let module = PlantModule {
        kind: MODULE,
        plane: Plane {
            tilt: 35.0,
            azimuth: 0.0,
        },
        place: None,
    };
    let placed = |count: usize| Plant {
        modules: vec![module; count],
        strings: vec![PlantString {
            wiring: Wiring::Placed((0..count).collect()),
            ..string(1, 0)
        }],
        ..plant(&[], taking(600.0))
    };

    // As 14 and 13 modules typed: 628.2 V over 600 V, 583.4 V under.
    let found = Plan::compile(&placed(14)).warnings().to_vec();
    assert!(
        matches!(found[..], [Warning::Open { string: 0, volts, .. }] if (volts - 628.243).abs() < 1e-9),
        "{found:?}"
    );
    assert_eq!(Plan::compile(&placed(13)).warnings(), []);
}

#[test]
fn a_module_the_plant_lacks_counts_among_its_strings_and_gives_it_no_type_when_it_is_the_first() {
    let module = PlantModule {
        kind: MODULE,
        plane: Plane {
            tilt: 35.0,
            azimuth: 0.0,
        },
        place: None,
    };
    let lost = usize::MAX;
    let wired = |places: Vec<usize>| Plant {
        modules: vec![module; 13],
        strings: vec![PlantString {
            wiring: Wiring::Placed(places),
            ..string(1, 0)
        }],
        ..plant(&[], taking(600.0))
    };
    let mut last_lost: Vec<usize> = (0..13).collect();
    last_lost.push(lost);
    let mut first_lost = vec![lost];
    first_lost.extend(0..13);

    // 13 modules stay under 600 V open in the cold, 583.4 V; the lost one makes 14, 628.2 V.
    let found = Plan::compile(&wired(last_lost)).warnings().to_vec();
    assert!(
        matches!(found[..], [Warning::Open { string: 0, volts, .. }] if (volts - 628.243).abs() < 1e-9),
        "{found:?}"
    );
    // Without its first module's type the string has no voltage to judge.
    assert_eq!(Plan::compile(&wired(first_lost)).warnings(), []);
}

#[test]
fn each_strings_own_warnings_come_first_in_the_plants_order_then_each_inputs() {
    // Input 2: three strings over its current, the last too long for the inverter in the cold.
    // Input 1: one string too short to stay in the window when hot.
    let found = on(
        &[string(2, 14), string(1, 5), string(2, 14), string(2, 16)],
        taking(700.0),
    );

    let told: Vec<_> = found
        .iter()
        .map(|warning| match *warning {
            Warning::Low { string, .. } => ("low", string),
            Warning::Open { string, .. } => ("open", string),
            Warning::Current { input, .. } => ("current", input as usize),
            Warning::Uneven { input, .. } => ("uneven", input as usize),
            Warning::Start { string, .. }
            | Warning::High { string, .. }
            | Warning::NoInput { string }
            | Warning::OnNoInput { string } => ("other", string),
            Warning::OptimizerVoltage { optimizer, .. }
            | Warning::OptimizerCurrent { optimizer, .. }
            | Warning::OptimizerPower { optimizer, .. } => ("optimizer", optimizer),
            Warning::MicroInverterVoltage { micro_inverter, .. }
            | Warning::MicroInverterCurrent { micro_inverter, .. }
            | Warning::MicroInverterStart { micro_inverter, .. }
            | Warning::MicroInverterLow { micro_inverter, .. }
            | Warning::MicroInverterHigh { micro_inverter, .. }
            | Warning::MicroInverterOnNoCircuit { micro_inverter } => {
                ("micro_inverter", micro_inverter)
            }
            Warning::CircuitCount { circuit, .. } => ("circuit", circuit),
        })
        .collect();
    // 16 × 44.87 V = 718 V open over 700 V, and 16 × 37.21 V = 595 V at its peak, in the window.
    assert_eq!(
        told,
        vec![("low", 1), ("open", 3), ("current", 2), ("uneven", 2)]
    );
}
