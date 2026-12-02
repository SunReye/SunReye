//! The profile's plant's year (ADR 37): how far the piecewise-linear operating point (#1008) sets
//! its results from the exact model's. Its record was written by the exact model before #1007,
//! every string, input, module and loss of three runs: a clear year, the same with each input
//! limited to 9 A, and an overcast one.
//!
//! An input's power is flat at its peak, so a result is kept within its bound of the larger of
//! itself and the year it is part of. Measured: a module's energy and losses within 8.0e-4 of its
//! energy, overcast, where its string's two peaks all but tie and the operating point takes the
//! other, its watts parted otherwise among its modules; everything else within 4.6e-5 (the
//! overcast year's mismatch), and the clear and limited years within 6e-10.

use serde_json::{Value, json};

use super::profile_plant::profile_plant;
use super::year_run::{clear, run};
use crate::Engine;

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;
const HOUR: i64 = 3600;
/// How near each result keeps its record, relative to itself or to the energy of what holds it.
const NEAR: f64 = 1e-4;
/// The same for a module's results: its operating point may take another of its string's peaks.
const MODULE: f64 = 2e-3;

const RECORD: &str = include_str!("../../fixtures/profile-year.json");

/// A clear year every seven hours, which walks each sample through the hours of the day.
fn clear_year() -> Value {
    clear(NEW_YEAR, 7 * HOUR, 1252)
}

/// The same a third as bright, all of it diffuse: strings alike stay alike.
fn overcast_year() -> Value {
    let mut weather = clear_year();
    let ghi: Vec<f64> = weather["ghi"]
        .as_array()
        .unwrap()
        .iter()
        .map(|ghi| ghi.as_f64().unwrap() / 3.0)
        .collect();

    weather["dni"] = json!(vec![0.0; ghi.len()]);
    weather["dhi"] = json!(ghi);
    weather["ghi"] = json!(ghi);

    weather
}

/// The profile's plant with each input of its inverter limited to 9 A, which a clear noon passes.
fn limited() -> Engine {
    let mut document: Value = serde_json::from_str(&profile_plant().save().unwrap()).unwrap();
    let inputs = document
        .pointer_mut("/scene/inverterTypes/8/inputs")
        .and_then(Value::as_array_mut)
        .unwrap();

    for input in inputs {
        input["maxCurrent"] = json!(9.0);
    }

    let mut engine = Engine::default();

    engine.load(&document.to_string()).unwrap();

    engine
}

/// The three runs' results, as a host reads them.
fn found() -> Value {
    let mut plant = profile_plant();
    let mut limited = limited();
    let answered = |engine: &mut Engine, weather: Value| {
        serde_json::to_value(engine.year(&run(weather, &json!({}))).unwrap()).unwrap()
    };

    json!({
        "clear": answered(&mut plant, clear_year()),
        "limited": answered(&mut limited, clear_year()),
        "overcast": answered(&mut plant, overcast_year()),
    })
}

/// Each place where `found` leaves `expected` by more than its bound of the larger of itself and
/// `scale`, by its path.
fn apart(found: &Value, expected: &Value, (path, scale): (&str, f64), into: &mut Vec<String>) {
    match (found, expected) {
        (Value::Number(a), Value::Number(b)) => {
            let (a, b) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            let near = if path.contains("/modules/") {
                MODULE
            } else {
                NEAR
            };
            if (a - b).abs() > near * a.abs().max(b.abs()).max(scale) {
                into.push(format!("{path}: {a} against {b}"));
            }
        }
        (Value::Array(a), Value::Array(b)) if a.len() == b.len() => {
            for (k, (a, b)) in a.iter().zip(b).enumerate() {
                apart(a, b, (&format!("{path}/{k}"), scale), into);
            }
        }
        (Value::Object(a), Value::Object(b)) if a.len() == b.len() => {
            // A module's energy scales what it holds, a year's total its months.
            let energy = ["energy", "total"]
                .iter()
                .filter_map(|key| b.get(*key).and_then(Value::as_f64))
                .fold(0.0, f64::max);
            for (key, a) in a {
                match b.get(key) {
                    Some(b) => apart(a, b, (&format!("{path}/{key}"), scale.max(energy)), into),
                    None => into.push(format!("{path}/{key}: not in the record")),
                }
            }
        }
        (a, b) if a == b => {}
        (a, b) => into.push(format!("{path}: {a} against {b}")),
    }
}

#[test]
fn the_profiles_plant_keeps_its_years_results_near_the_exact_models() {
    let expected: Value = serde_json::from_str(RECORD).unwrap();

    let found = found();

    let mut differences = Vec::new();
    apart(&found, &expected, ("", 0.0), &mut differences);
    assert!(differences.is_empty(), "{differences:#?}");
}

#[test]
#[ignore = "writes the record, from the solver before a speed-up only: then format it"]
fn write_the_profiles_years_record() {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/profile-year.json");

    std::fs::write(path, serde_json::to_string_pretty(&found()).unwrap() + "\n").unwrap();
}
