//! The time slider's clear sky (ADR 35, #1003): an instant under Ineichen and Perez's clear sky at
//! sea level, Linke turbidity 3, still air at 20 °C, that caps no MPPT input: neither an
//! inverter's nor a micro-inverter's.
//!
//! The house is `year_run`'s: string 18 on input 1 of inverter 8, which has a type.

use serde_json::json;
use sunreye_pv::clear_weather;

use super::openings::apply;
use super::strings::set;
use super::year_run::{BERLIN, house};

/// 11:00 UTC on 2026-12-20: a clear winter noon in Berlin.
const NOON: i64 = 1_797_724_800 + 11 * 3600;

#[test]
fn a_clear_instant_runs_the_clear_sky_at_its_time_and_place() {
    let mut engine = house();

    let clear = engine.clear_results(BERLIN, NOON, None);
    let under = engine.results(BERLIN, &clear_weather(NOON, BERLIN), None);

    assert!(clear.strings[0].power > 0.0, "{clear:?}");
    assert_eq!(clear, under);
}

#[test]
fn a_clear_instant_caps_no_mppt_input_a_profile_or_a_type_lists() {
    let mut engine = house();
    // A profile's current limit under the string's at a winter noon, on an inverter with none.
    apply(&mut engine, &set(18, "device", &json!(9))).unwrap();
    let input = json!({
        "maxCurrent": 2.0, "minVoltage": 80.0, "maxVoltage": 500.0, "startVoltage": 90.0
    });
    engine.hand(
        serde_json::from_value(json!({"9": {"maxInputVoltage": 550.0, "inputs": [input]}}))
            .unwrap(),
    );
    let weather = clear_weather(NOON, BERLIN);

    let capped = engine.results(BERLIN, &weather, None).strings[0].power;
    let clear = engine.clear_results(BERLIN, NOON, None).strings[0].power;
    engine.hand(std::collections::BTreeMap::new());
    let free = engine.results(BERLIN, &weather, None).strings[0].power;

    assert!(capped < clear, "{capped} W capped, {clear} W clear");
    assert_eq!(clear, free);
}

#[test]
fn a_clear_instant_caps_no_micro_inverters_input_either() {
    let mut engine = house();
    // A micro-inverter type whose 2 A input is under its module's current at a winter noon.
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 2.0
    });
    let kind = json!({
        "kind": "microInverter", "maker": "Maker", "model": "M", "modulesServed": 1,
        "inputs": [input], "tracking": "tracked", "acRating": 800.0, "efficiency": 96.5,
        "maxOnCircuit": 5
    });
    apply(&mut engine, &json!({"op": "unwire", "ids": [15]})).unwrap();
    apply(&mut engine, &json!({"op": "addType", "type": kind})).unwrap();
    let micro = apply(
        &mut engine,
        &json!({"op": "attach", "ids": [15], "type": 19}),
    )
    .unwrap()
    .created;
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": micro, "into": "new"}),
    )
    .unwrap();

    let capped = engine
        .results(BERLIN, &clear_weather(NOON, BERLIN), None)
        .micro_inverters[0]
        .dc;
    let clear = engine.clear_results(BERLIN, NOON, None).micro_inverters[0].dc;

    assert!(
        capped > 0.0 && capped < clear,
        "{capped} W capped, {clear} W clear"
    );
}

#[test]
fn a_clear_instant_at_night_answers_no_power() {
    let mut engine = house();

    let night = engine.clear_results(BERLIN, NOON + 12 * 3600, None);

    assert_eq!(night.strings[0].power, 0.0);
}
