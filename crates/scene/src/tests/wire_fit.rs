//! The read `fit` (ADR 31 *The chip*, #1024): how many of the modules a Wire drag crossed fit the
//! input the string goes on, their count and cold open-circuit voltage against the inverter's
//! maximum; for micro-inverters, how many against the most one AC circuit takes. It edits
//! nothing and is no step.
//!
//! On `auto_string`'s two rows, 15 to 17 and over them 18 to 20, the module's cold open-circuit
//! voltage is 40.82 V × (1 + 0.22 % × 35) = 43.963 V; inverter 8's MPPT window up to 150 V takes
//! four modules of 37.03 V cold peak voltage, and its maximum input voltage is 1000 V.

use serde_json::{Value, json};

use super::auto_string::handed;
use super::lay_row::{row, typed};
use super::micro_inverters::micro_inverter_type;
use super::openings::{apply, read};
use super::strings::set;
use super::wiring::wire;
use crate::{Engine, Fitting};

fn two_rows() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();
    apply(&mut engine, &row(11, [2.0, 5.2], [4.4, 5.2])).unwrap();

    engine
}

fn fit(engine: &Engine, ids: &[u64], into: &Value) -> Value {
    let fitting: Fitting = serde_json::from_value(json!({"ids": ids, "into": into})).unwrap();
    let mut fitted = json!(engine.fit(&fitting).unwrap());

    // Volts to the centivolt.
    if let Some(volts) = fitted["coldVoltage"].as_f64() {
        fitted["coldVoltage"] = json!((volts * 100.0).round() / 100.0);
    }

    fitted
}

#[test]
fn a_new_string_fits_as_many_as_the_first_free_input_takes_counted_with_their_cold_voltage() {
    let mut engine = two_rows();

    engine.hand(handed(2, 16.0));

    assert_eq!(
        fit(&engine, &[15, 16, 17, 20, 19], &json!("new")),
        json!({"count": 5, "fits": 4, "coldVoltage": 219.82, "maxVoltage": 1000.0})
    );
    // Nothing was wired.
    assert_eq!(read(&engine, 15).get("string"), None);
}

#[test]
fn a_string_extended_counts_its_own_modules_first() {
    let mut engine = two_rows();

    engine.hand(handed(2, 16.0));
    apply(&mut engine, &wire(&[15, 16, 17], &json!("new"))).unwrap();

    // String 21 on input 1 holds three: one more fits.
    assert_eq!(
        fit(&engine, &[20, 19], &json!(21)),
        json!({"count": 5, "fits": 1, "coldVoltage": 219.82, "maxVoltage": 1000.0})
    );
}

#[test]
fn without_an_inverters_limits_every_module_fits_and_only_the_count_and_voltage_are_known() {
    let engine = two_rows();

    assert_eq!(
        fit(&engine, &[15, 16, 17, 20, 19], &json!("new")),
        json!({"count": 5, "fits": 5, "coldVoltage": 219.82})
    );
}

#[test]
fn a_string_on_an_inverter_of_its_own_fits_by_that_inverter() {
    let mut engine = two_rows();

    engine.hand(handed(2, 16.0));
    apply(&mut engine, &wire(&[15], &json!("new"))).unwrap();
    // Inverter 7 lists no inputs: its maximum input voltage alone.
    apply(&mut engine, &set(21, "device", &json!(7))).unwrap();

    assert_eq!(
        fit(&engine, &[16, 17], &json!(21)),
        json!({"count": 3, "fits": 2, "coldVoltage": 131.89, "maxVoltage": 1000.0})
    );
}

#[test]
fn micro_inverters_fit_as_many_as_their_type_lets_share_one_circuit() {
    let mut engine = two_rows();

    // Type 21, two to a circuit, on 15 to 17: micro-inverters 22 to 24.
    let mut sent = micro_inverter_type("M", 1);

    sent["type"]["maxOnCircuit"] = json!(2);
    apply(&mut engine, &sent).unwrap();
    apply(
        &mut engine,
        &json!({"op": "attach", "ids": [15, 16, 17], "type": 21}),
    )
    .unwrap();

    assert_eq!(
        fit(&engine, &[22, 23, 24], &json!("new")),
        json!({"count": 3, "fits": 2, "most": 2})
    );
}
