//! Racked modules wired and optimized as any module (ADR 35 *Racks*, #989): `wire`, `unwire`,
//! `attach` and `autoString` take them, a string may run through racked modules and modules on a
//! roof face, and its plane is its first module's.
//!
//! On `racks::flat`, rack field 13 stands about [5, 4] with modules 14 to 17 in its front row and
//! 18 to 21 behind it, tilted 15° facing south; the module type is 12. A string added next is 22.

use serde_json::json;
use sunreye_pv::{Location, Plan, clear_weather};

use super::auto_string::{auto, handed, strings};
use super::openings::{apply, read, refused};
use super::racks::{flat, rack};
use super::strings::{set, string};
use super::wiring::{unwire, wire};
use crate::{Code, Engine, Id};

/// The rack field with its string, 22.
fn racked() -> Engine {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    apply(&mut engine, &string("Rack")).unwrap();

    engine
}

/// Puts string `id` on input 1 of inverter 8.
fn on(engine: &mut Engine, id: u64) {
    for (property, value) in [("device", json!(8)), ("input", json!(1))] {
        apply(engine, &set(id, property, &value)).unwrap();
    }
}

#[test]
fn racked_modules_are_wired_into_a_string_in_the_order_given_and_unwired_again() {
    let mut engine = racked();

    apply(&mut engine, &wire(&[15, 14, 18], &json!(22))).unwrap();
    assert_eq!(read(&engine, 22)["modules"], json!([15, 14, 18]));
    assert_eq!(read(&engine, 14)["string"], json!(22));

    // The string's plane is its first module's, its rack's.
    let strings = json!(engine.strings());

    assert_eq!(
        (strings[0]["tilt"].as_f64(), strings[0]["azimuth"].as_f64()),
        (Some(15.0), Some(0.0))
    );
    assert_eq!(strings[0]["count"], json!(3));
    super::reloads(&engine);

    apply(&mut engine, &unwire(&[14])).unwrap();
    assert_eq!(read(&engine, 22)["modules"], json!([15, 18]));
}

#[test]
fn a_string_runs_through_racked_modules_and_modules_on_a_roof_face_at_each_own_plane() {
    let mut engine = racked();

    // A module on the flat face itself, well clear of the rack: 24 (field 23).
    apply(
        &mut engine,
        &json!({
            "op": "layRow", "face": 11, "start": [9.0, 1.0], "end": [9.0, 1.0],
            "orientation": "portrait"
        }),
    )
    .unwrap();
    apply(&mut engine, &wire(&[24, 14], &json!(22))).unwrap();

    // The first module's plane: the roof face's, level; and the other way round, the rack's.
    let first = json!(engine.strings());

    assert_eq!(first[0]["tilt"].as_f64(), Some(0.0));
    apply(&mut engine, &unwire(&[24, 14])).unwrap();
    apply(&mut engine, &wire(&[14, 24], &json!(22))).unwrap();

    let second = json!(engine.strings());

    assert_eq!(second[0]["tilt"].as_f64(), Some(15.0));

    let planes: Vec<(f64, f64)> = engine
        .plant()
        .modules
        .iter()
        .map(|module| (module.plane.tilt, module.plane.azimuth))
        .collect();

    // The roof module's, then the rack's eight, each at its own plane.
    assert_eq!(planes.len(), 9);
    assert_eq!(planes[0], (0.0, 0.0));
    assert!(planes[1..].iter().all(|&plane| plane == (15.0, 0.0)));
}

#[test]
fn a_string_never_mixes_module_types_across_a_rack_and_a_roof_face() {
    let mut engine = racked();
    let mut other = super::module_types::datasheet("OTHER");

    other["kind"] = json!("module");
    apply(&mut engine, &json!({"op": "addType", "type": other})).unwrap();
    // Type 23; the roof module's field 24 takes it, its module 25.
    apply(
        &mut engine,
        &json!({
            "op": "layRow", "face": 11, "start": [9.0, 1.0], "end": [9.0, 1.0],
            "orientation": "portrait"
        }),
    )
    .unwrap();
    apply(&mut engine, &set(24, "moduleType", &json!(23))).unwrap();
    apply(&mut engine, &wire(&[14], &json!(22))).unwrap();

    let refusal = apply(&mut engine, &wire(&[25], &json!(22))).unwrap_err();

    assert_eq!(refusal.code, Code::MixedModuleType);
}

#[test]
fn a_racked_string_runs_through_pv_at_its_racks_tilt_and_azimuth() {
    let mut engine = racked();

    apply(&mut engine, &wire(&[14, 15, 16, 17], &json!(22))).unwrap();
    on(&mut engine, 22);

    let berlin = Location {
        latitude: 52.52,
        longitude: 13.38,
    };
    let weather = clear_weather(1_797_850_800, berlin);
    let rack = Plan::compile(&engine.plant())
        .at(berlin, &weather, None)
        .strings[0];

    // The same four modules as a typed string at 15° facing south.
    let mut typed = flat();

    apply(&mut typed, &string("Typed")).unwrap();
    apply(&mut typed, &set(13, "count", &json!(4))).unwrap();
    apply(&mut typed, &set(13, "moduleType", &json!(12))).unwrap();
    on(&mut typed, 13);
    apply(&mut typed, &set(13, "tilt", &json!(15.0))).unwrap();
    apply(&mut typed, &set(13, "azimuth", &json!(0.0))).unwrap();

    let same = Plan::compile(&typed.plant())
        .at(berlin, &weather, None)
        .strings[0];

    assert!(rack > 0.0);
    assert!((rack - same).abs() / same < 0.02, "{rack} {same}");
}

#[test]
fn a_racked_string_is_checked_against_its_inputs_voltage_window_as_any_string() {
    let mut engine = racked();

    engine.hand(handed(1, 16.0));
    apply(&mut engine, &wire(&[14, 15, 16, 17], &json!(22))).unwrap();
    on(&mut engine, 22);

    // Four racked modules at their cold peak, 4 × 37.02726 V, sit in the window of 50 to 150 V.
    assert!(engine.check().is_empty(), "{:?}", engine.check());

    apply(&mut engine, &wire(&[18], &json!(22))).unwrap();

    // A fifth, 5 × 37.02726 V = 185.1363 V, is over it.
    let found = engine.check();

    assert_eq!(found.len(), 1, "{found:?}");
    assert_eq!(
        (found[0].code, found[0].ids.clone()),
        (Code::OverWindow, vec![Id(22)])
    );
    assert!(
        found[0]
            .figure
            .is_some_and(|volts| (volts - 185.1363).abs() < 1e-3)
    );
    assert_eq!(found[0].limit, Some(150.0));
}

#[test]
fn optimizers_and_micro_inverters_attach_to_racked_modules() {
    let mut engine = racked();

    apply(&mut engine, &super::optimizers::optimizer_type("P1", 2)).unwrap();
    // Type 23.
    let answer = apply(&mut engine, &super::optimizers::attach(&[14, 15], 23)).unwrap();

    assert_eq!(answer.created, [Id(24)]);
    assert_eq!(read(&engine, 24)["modules"], json!([14, 15]));
    super::reloads(&engine);
}

#[test]
fn a_rack_field_is_strung_in_a_serpentine_row_by_row_from_its_front() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let answer = apply(&mut engine, &auto(13)).unwrap();

    assert_eq!(answer.created, [Id(22)]);
    assert_eq!(answer.warnings, []);
    // The front row from the left, the row behind it back from the right.
    assert_eq!(
        strings(&engine),
        [json!([
            "String 1",
            null,
            null,
            [14, 15, 16, 17, 21, 20, 19, 18]
        ])]
    );
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(strings(&engine), Vec::<serde_json::Value>::new());
}

#[test]
fn a_rack_field_is_cut_over_the_free_inputs_and_names_the_modules_left_over() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    engine.hand(handed(2, 16.0));

    let answer = apply(&mut engine, &auto(13)).unwrap();

    assert_eq!(answer.created, [Id(22), Id(23)]);
    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", 8, 1, [14, 15, 16, 17]]),
            json!(["String 2", 8, 2, [21, 20, 19, 18]]),
        ]
    );

    let mut short = flat();

    apply(&mut short, &rack([5.0, 4.0], &json!({}))).unwrap();
    short.hand(handed(1, 16.0));

    let answer = apply(&mut short, &auto(13)).unwrap();

    assert_eq!(answer.created, [Id(22)]);
    assert_eq!(answer.warnings.len(), 1);
    // The input is reached; no cut of equal strings holds the other four.
    assert_eq!(answer.warnings[0].code, Code::NoEqualCut);
    assert_eq!(answer.warnings[0].ids, [Id(21), Id(20), Id(19), Id(18)]);
}

#[test]
fn a_rack_with_every_module_wired_has_none_to_string() {
    let mut engine = racked();

    apply(
        &mut engine,
        &wire(&[14, 15, 16, 17, 18, 19, 20, 21], &json!(22)),
    )
    .unwrap();

    assert_eq!(
        apply(&mut engine, &auto(13)),
        refused(Code::NoUnwiredModule, &[13])
    );
}

#[test]
fn a_roof_face_is_strung_without_its_racks_modules_and_a_rack_without_the_faces() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    // A module on the flat face itself: field 22, module 23.
    apply(
        &mut engine,
        &json!({
            "op": "layRow", "face": 11, "start": [9.0, 1.0], "end": [9.0, 1.0],
            "orientation": "portrait"
        }),
    )
    .unwrap();
    apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(strings(&engine), [json!(["String 1", null, null, [23]])]);

    apply(&mut engine, &auto(13)).unwrap();

    assert_eq!(
        strings(&engine)[1],
        json!(["String 2", null, null, [14, 15, 16, 17, 21, 20, 19, 18]])
    );
}

#[test]
fn a_racked_strings_line_leaves_the_middle_of_its_first_module_for_its_inverter() {
    let mut engine = racked();

    apply(
        &mut engine,
        &json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
            "place": {"part": 2, "edge": 8, "offset": 2.0},
        }),
    )
    .unwrap();
    // Equipment 23.
    apply(&mut engine, &set(22, "device", &json!(7))).unwrap();

    let wired = apply(&mut engine, &wire(&[15, 14], &json!(22))).unwrap();
    let line = json!(wired.lines.iter().find(|line| line.from == Id(22)).unwrap());
    let module = read(&engine, 15);
    let at = |name: &str, axis: usize| module[name][axis].as_f64().unwrap();
    let middle = [0, 1, 2]
        .map(|axis| at("corner", axis) + f64::midpoint(at("across", axis), at("up", axis)));
    let first = &line["points"][0];

    assert_eq!(line["to"], json!(23));
    assert!(
        (0..3).all(|axis| (first[axis].as_f64().unwrap() - middle[axis]).abs() < 1e-9),
        "{line}"
    );
}
