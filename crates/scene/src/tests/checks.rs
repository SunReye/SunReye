//! The check (ADR 34): one read over the plant's strings and the limits the types and profiles
//! give, at −10 °C and a 70 °C cell. It warns and never refuses, and is no step.
//!
//! The module is the AIKO 440 W of `module_types`: Voc 40.82 V, Vmp 34.38 V, 13.92 A, −0.22 %/K.
//! At −10 °C its voltages grow by 1.077, at 70 °C they shrink by 0.901: 43.96314 V open and
//! 37.02726 V at its peak cold, and 30.97638 V at its peak hot.

use serde_json::{Value, json};

use super::module_types::module_type;
use super::openings::apply;
use super::strings::{set, string};
use crate::{Check, Code, Engine, Id, Limits};

/// Inverter 8 handed with `inputs` inputs of the window `[min, max]` volts, starting at `start`
/// volts and carrying `amperes`, and a maximum of `volts`; the rest of each is wide open.
fn handed(volts: f64, inputs: usize, window: [f64; 2], start: f64, amperes: f64) -> Engine {
    let input = json!({
        "maxCurrent": amperes, "minVoltage": window[0], "maxVoltage": window[1],
        "startVoltage": start
    });
    let limits: std::collections::BTreeMap<u32, Limits> = serde_json::from_value(json!({
        "8": {"maxInputVoltage": volts, "inputs": vec![input; inputs]}
    }))
    .unwrap();
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    engine.hand(limits);

    engine
}

/// An inverter taking `volts`, with one wide-open input of 100 A.
fn wide(volts: f64) -> Engine {
    handed(volts, 1, [100.0, 900.0], 100.0, 100.0)
}

/// A typed string of `count` modules on input `input` of inverter 8: its id.
fn on(engine: &mut Engine, count: u32, input: u32) -> u64 {
    let id = apply(engine, &string("Süd")).unwrap().created[0].0;

    for (property, value) in [
        ("moduleType", json!(1)),
        ("device", json!(8)),
        ("input", json!(input)),
        ("count", json!(count)),
    ] {
        apply(engine, &set(id, property, &value)).unwrap();
    }

    id
}

/// A check as the code, the strings, and the figure against its limit.
type Told = (Code, Vec<u64>, Option<f64>, Option<f64>);

/// What the check told.
fn told(engine: &Engine) -> Vec<Told> {
    engine
        .check()
        .iter()
        .map(|found| {
            let ids = found.ids.iter().map(|id| id.0).collect();

            (found.code, ids, found.figure, found.limit)
        })
        .collect()
}

/// The one thing `engine` tells.
fn only(engine: &Engine) -> Told {
    let mut found = told(engine);

    assert_eq!(found.len(), 1, "{found:?}");

    found.remove(0)
}

/// Whether `engine` tells nothing.
fn quiet(engine: &Engine) -> bool {
    engine.check().is_empty()
}

fn close(found: Option<f64>, expected: f64) {
    assert!(
        found.is_some_and(|found| (found - expected).abs() < 1e-9),
        "{found:?} is not {expected}"
    );
}

#[test]
fn a_strings_cold_open_circuit_voltage_over_its_inverters_maximum_is_told_just_past_it() {
    let mut engine = wide(600.0);
    let long = on(&mut engine, 14, 1);

    // 14 × 43.96314 V = 615.48396 V over 600 V; 13, 571.52082 V, stay under.
    let (code, ids, figure, limit) = only(&engine);
    assert_eq!((code, ids), (Code::OverMaximumVoltage, vec![long]));
    close(figure, 615.483_96);
    close(limit, 600.0);

    apply(&mut engine, &set(long, "count", &json!(13))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn a_cold_open_circuit_voltage_under_the_inputs_start_voltage_is_told_just_past_it() {
    let mut engine = handed(1000.0, 1, [100.0, 900.0], 450.0, 100.0);
    let short = on(&mut engine, 10, 1);

    // 10 × 43.96314 V = 439.6314 V under 450 V; 11, 483.59454 V, start.
    let (code, ids, figure, limit) = only(&engine);
    assert_eq!((code, ids), (Code::UnderStartVoltage, vec![short]));
    close(figure, 439.631_4);
    close(limit, 450.0);

    apply(&mut engine, &set(short, "count", &json!(11))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn a_hot_peak_voltage_under_the_inputs_window_is_told_just_past_it() {
    let mut engine = handed(1000.0, 1, [300.0, 900.0], 100.0, 100.0);
    let short = on(&mut engine, 9, 1);

    // 9 × 30.97638 V = 278.78742 V under 300 V; 10, 309.7638 V, are in.
    let (code, ids, figure, limit) = only(&engine);
    assert_eq!((code, ids), (Code::UnderWindow, vec![short]));
    close(figure, 278.787_42);
    close(limit, 300.0);

    apply(&mut engine, &set(short, "count", &json!(10))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn a_cold_peak_voltage_over_the_inputs_window_is_told_just_past_it() {
    let mut engine = handed(1000.0, 1, [100.0, 400.0], 100.0, 100.0);
    let long = on(&mut engine, 11, 1);

    // 11 × 37.02726 V = 407.29986 V over 400 V; 10, 370.2726 V, are in.
    let (code, ids, figure, limit) = only(&engine);
    assert_eq!((code, ids), (Code::OverWindow, vec![long]));
    close(figure, 407.299_86);
    close(limit, 400.0);

    apply(&mut engine, &set(long, "count", &json!(10))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn strings_in_parallel_over_the_inputs_current_are_told_with_the_input_and_just_past_it() {
    // Two strings of 13.92 A: 27.84 A over 27.83 A, and under 27.85 A.
    let mut over = handed(1000.0, 2, [100.0, 900.0], 100.0, 27.83);
    let (first, second) = (on(&mut over, 10, 2), on(&mut over, 10, 2));
    let found = over.check();

    assert_eq!(found.len(), 1);
    assert_eq!(found[0].code, Code::OverMaximumCurrent);
    assert_eq!(found[0].ids, [Id(first), Id(second)]);
    assert_eq!((found[0].device, found[0].input), (Some(8), Some(2)));
    close(found[0].figure, 27.84);
    close(found[0].limit, 27.83);

    let mut inside = handed(1000.0, 2, [100.0, 900.0], 100.0, 27.85);

    on(&mut inside, 10, 2);
    on(&mut inside, 10, 2);

    assert!(quiet(&inside));
}

#[test]
fn strings_in_parallel_of_unequal_length_are_told_with_the_input() {
    let mut engine = wide(1000.0);
    let (ten, eleven) = (on(&mut engine, 10, 1), on(&mut engine, 11, 1));
    let found = engine.check();

    assert_eq!(found.len(), 1);
    assert_eq!(found[0].code, Code::UnequalStrings);
    assert_eq!(found[0].ids, [Id(ten), Id(eleven)]);
    assert_eq!((found[0].device, found[0].input), (Some(8), Some(1)));

    apply(&mut engine, &set(eleven, "count", &json!(10))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn a_string_on_an_input_its_inverter_lacks_is_told() {
    let mut engine = handed(1000.0, 2, [100.0, 900.0], 100.0, 100.0);
    let beyond = on(&mut engine, 10, 3);
    let found = engine.check();

    assert_eq!(found.len(), 1);
    assert_eq!(found[0].code, Code::LackingInput);
    assert_eq!(found[0].ids, [Id(beyond)]);
    assert_eq!((found[0].device, found[0].input), (Some(8), Some(3)));

    apply(&mut engine, &set(beyond, "input", &json!(2))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn a_string_on_no_input_is_told_whatever_it_holds() {
    let mut engine = wide(1000.0);
    let new = apply(&mut engine, &string("Neu")).unwrap().created[0];

    assert_eq!(told(&engine), [(Code::OnNoInput, vec![new.0], None, None)]);

    // A device alone is no input.
    apply(&mut engine, &set(new.0, "device", &json!(8))).unwrap();

    assert_eq!(told(&engine), [(Code::OnNoInput, vec![new.0], None, None)]);

    apply(&mut engine, &set(new.0, "input", &json!(1))).unwrap();

    assert!(quiet(&engine));
}

#[test]
fn nothing_is_told_where_no_type_or_profile_gives_the_limit() {
    // No profile handed: 40 modules would be 1758 V open, and warn of nothing.
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    on(&mut engine, 40, 1);

    assert!(quiet(&engine));

    // A profile that lists no inputs gives the maximum voltage alone.
    engine.hand(
        serde_json::from_value(json!({"8": {"maxInputVoltage": 1000.0, "inputs": []}})).unwrap(),
    );

    let found = told(&engine);

    assert_eq!(found.len(), 1);
    assert_eq!(found[0].0, Code::OverMaximumVoltage);
}

#[test]
fn a_type_in_the_document_gives_the_limits_in_place_of_the_profile() {
    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"8": {
            "maker": "Deye", "model": "SUN", "maxInputVoltage": 600.0, "acRating": 5000.0,
            "efficiency": 97.0,
            "inputs": [{"maxCurrent": 100.0, "minVoltage": 100.0, "maxVoltage": 580.0, "startVoltage": 100.0}]
        }}}
    });
    let mut engine = Engine::default();

    engine.load(&document.to_string()).unwrap();
    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    // The profile's 2000 V is not the type's 600 V.
    engine.hand(
        serde_json::from_value(json!({"8": {"maxInputVoltage": 2000.0, "inputs": []}})).unwrap(),
    );
    on(&mut engine, 14, 1);

    assert_eq!(told(&engine).len(), 1);
}

#[test]
fn the_check_is_no_step_and_a_plant_over_its_limits_is_taken_and_saved() {
    let mut engine = wide(600.0);

    on(&mut engine, 14, 1);

    let before = engine.save().unwrap();

    assert_eq!(engine.check().len(), 1);
    assert_eq!(engine.save().unwrap(), before);
    super::reloads(&engine);

    // The type, the string and its four values: the check added none.
    let mut steps = 0;

    while engine.undo().is_ok() {
        steps += 1;
    }

    assert_eq!(steps, 6);
}

#[test]
fn a_checks_wire_form_names_its_code_and_leaves_out_what_it_lacks() {
    let mut engine = wide(600.0);

    on(&mut engine, 14, 1);

    let found: Value = json!(engine.check());

    assert_eq!(found[0]["code"], json!("over_maximum_voltage"));
    assert_eq!(found[0]["ids"], json!([2]));
    assert_eq!(found[0]["device"], json!(8));
    assert_eq!(found[0]["input"], json!(1));
    assert_eq!(found[0].as_object().map(serde_json::Map::len), Some(6));
    let _: Check = serde_json::from_value(found[0].clone()).unwrap();
}

#[test]
fn a_string_wired_through_placed_modules_is_judged_by_their_count_and_type() {
    let mut engine = super::wiring::laid();
    let limits = serde_json::from_value(json!({
        "8": {"maxInputVoltage": 125.0, "inputs": []}
    }))
    .unwrap();

    engine.hand(limits);
    apply(&mut engine, &super::wiring::wire(&[15, 16, 17], &json!(18))).unwrap();
    apply(&mut engine, &set(18, "device", &json!(8))).unwrap();
    apply(&mut engine, &set(18, "input", &json!(1))).unwrap();

    // 3 × 43.96314 V = 131.88942 V over 125 V.
    let (code, ids, figure, limit) = only(&engine);

    assert_eq!((code, ids), (Code::OverMaximumVoltage, vec![18]));
    close(figure, 131.889_42);
    close(limit, 125.0);

    apply(&mut engine, &super::wiring::unwire(&[17])).unwrap();

    // 2 × 43.96314 V = 87.92628 V.
    assert!(quiet(&engine));
}
