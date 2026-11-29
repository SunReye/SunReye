//! Plain-data string cutting (ADR 34). The fixture module's cold peak is 37.21 V, its cold
//! open-circuit voltage 44.87 V and its short-circuit current 12.5 A, so a window of 230 V takes 6
//! in series, 270 V 7 and 380 V 10, and 30 A carries two strings in parallel, 15 A one.

use super::fixtures::MODULE;
use crate::{Cut, CutString, InverterLimits, ModuleType, MpptLimits, Unwired, cut_strings};

/// An input whose window takes up to `volts` and whose current carries `amperes`.
const fn input(volts: f64, amperes: f64) -> MpptLimits {
    MpptLimits {
        max_current: amperes,
        min_voltage: 0.0,
        max_voltage: volts,
        start_voltage: 0.0,
    }
}

fn inverter(inputs: Vec<MpptLimits>) -> InverterLimits {
    InverterLimits {
        max_input_voltage: None,
        inputs: Some(inputs),
    }
}

const fn group(count: usize) -> Unwired {
    Unwired {
        count,
        module: Some(MODULE),
    }
}

const fn made(input: u32, modules: usize) -> CutString {
    CutString { input, modules }
}

fn cut_one(count: usize, inverter: &InverterLimits) -> Cut {
    cut_strings(&[group(count)], inverter, &[1])
        .into_iter()
        .next()
        .unwrap()
}

#[test]
fn with_an_input_free_for_each_a_group_cuts_into_as_few_even_strings() {
    // 16 modules at most 6 long: three strings of 6, 5 and 5, each alone on its input.
    let result = cut_one(16, &inverter(vec![input(230.0, 30.0); 4]));
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 6), made(3, 5), made(4, 5)],
            left: 0,
        }
    );
}

#[test]
fn strings_that_share_an_input_are_all_one_length_the_fewest_that_leave_no_module_over() {
    // Three strings would be 6, 5 and 5 with two in parallel: four of four share the two inputs.
    let result = cut_one(16, &inverter(vec![input(230.0, 30.0); 3]));
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 4), made(2, 4), made(3, 4), made(3, 4)],
            left: 0,
        }
    );
}

#[test]
fn where_no_equal_cut_holds_every_module_the_rest_stays_unwired_and_is_counted() {
    // 15 modules at most 7 long on one input that carries two strings: two of seven, one over.
    let result = cut_one(15, &inverter(vec![input(270.0, 30.0); 2]));
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 7), made(2, 7)],
            left: 1,
        }
    );
}

#[test]
fn without_limits_or_a_known_module_type_a_group_is_one_string() {
    let unknown = InverterLimits {
        max_input_voltage: None,
        inputs: None,
    };
    // An inverter that lists no inputs has as many as its strings name, and one more.
    assert_eq!(
        cut_one(16, &unknown),
        Cut {
            strings: vec![made(2, 16)],
            left: 0,
        }
    );
    assert_eq!(
        cut_strings(&[group(16)], &unknown, &[]),
        vec![Cut {
            strings: vec![made(1, 16)],
            left: 0,
        }]
    );
    let one_free = inverter(vec![input(230.0, 15.0); 2]);
    assert_eq!(
        cut_strings(
            &[Unwired {
                count: 16,
                module: None,
            }],
            &one_free,
            &[1],
        ),
        vec![Cut {
            strings: vec![made(2, 16)],
            left: 0,
        }]
    );
}

#[test]
fn no_free_input_leaves_all_unwired_and_an_empty_group_consumes_no_input() {
    let full = inverter(vec![input(230.0, 30.0)]);
    assert_eq!(
        cut_one(16, &full),
        Cut {
            strings: vec![],
            left: 16,
        }
    );
    let one_free = inverter(vec![input(230.0, 15.0); 2]);
    assert_eq!(
        cut_strings(&[group(0), group(4)], &one_free, &[1]),
        vec![
            Cut {
                strings: vec![],
                left: 0,
            },
            Cut {
                strings: vec![made(2, 4)],
                left: 0,
            },
        ]
    );
}

#[test]
fn each_free_input_is_sized_by_its_own_limits_a_short_window_takes_a_shorter_string() {
    let inputs = vec![input(230.0, 30.0), input(230.0, 15.0), input(380.0, 15.0)];
    let result = cut_one(16, &inverter(inputs));
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 6), made(3, 10)],
            left: 0,
        }
    );
}

#[test]
fn an_input_carries_no_more_strings_in_parallel_than_its_own_current_allows() {
    let inputs = vec![input(230.0, 30.0), input(230.0, 30.0), input(230.0, 15.0)];
    // Four of four would put two on input 3: three of five fit, and one module stays over.
    let result = cut_one(16, &inverter(inputs));
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 5), made(2, 5), made(3, 5)],
            left: 1,
        }
    );
}

#[test]
fn the_inverters_maximum_dc_voltage_shortens_its_strings_too() {
    // 5 × 44.87 V = 224.4 V open in the cold under 230 V; a sixth would be 269.2 V.
    let limits = InverterLimits {
        max_input_voltage: Some(230.0),
        inputs: Some(vec![input(1000.0, 60.0); 5]),
    };
    let result = cut_one(16, &limits);
    assert_eq!(
        result,
        Cut {
            strings: vec![made(2, 4), made(3, 4), made(4, 4), made(5, 4)],
            left: 0,
        }
    );
}

#[test]
fn ordered_groups_take_free_inputs_in_turn_each_sized_by_its_own_module_type() {
    let higher_voltage = ModuleType {
        vmp: 68.0,
        voc: 82.0,
        ..MODULE
    };
    // First group (16 of MODULE, max 10 on 380 V) takes inputs 2 and 3; second group (6 of
    // higher_voltage, cold peak 74.43 V -> max 5 on 380 V) takes input 4 with 1 left over.
    let cuts = cut_strings(
        &[
            group(16),
            Unwired {
                count: 6,
                module: Some(higher_voltage),
            },
        ],
        &inverter(vec![input(380.0, 15.0); 4]),
        &[1],
    );
    assert_eq!(
        cuts,
        vec![
            Cut {
                strings: vec![made(2, 8), made(3, 8)],
                left: 0,
            },
            Cut {
                strings: vec![made(4, 5)],
                left: 1,
            },
        ]
    );
}

#[test]
fn later_groups_without_a_free_input_keep_their_modules_unwired_and_counted() {
    let cuts = cut_strings(
        &[group(16), group(4)],
        &inverter(vec![input(1000.0, 15.0); 2]),
        &[1],
    );
    assert_eq!(
        cuts,
        vec![
            Cut {
                strings: vec![made(2, 16)],
                left: 0,
            },
            Cut {
                strings: vec![],
                left: 4,
            },
        ]
    );
}

#[test]
fn ordered_groups_on_an_inverter_without_listed_inputs_each_get_the_next_input() {
    let unknown = InverterLimits {
        max_input_voltage: None,
        inputs: None,
    };
    let cuts = cut_strings(&[group(16), group(4)], &unknown, &[1]);
    assert_eq!(
        cuts,
        vec![
            Cut {
                strings: vec![made(2, 16)],
                left: 0,
            },
            Cut {
                strings: vec![made(3, 4)],
                left: 0,
            },
        ]
    );
}
