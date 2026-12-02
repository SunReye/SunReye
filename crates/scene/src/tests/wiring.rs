//! Wiring (ADR 31, ADR 34): `wire` puts placed modules after a string's last in the order given,
//! `unwire` takes them out, each one undo step; a string never mixes module types.
//!
//! On the Satteldach of `lay_row::typed`, field 14 holds modules 15, 16 and 17 in a row on the
//! south face 11, and string 18 is "Süd".

use serde_json::{Value, json};

use super::auto_string::{handed, strings};
use super::lay_row::{row, typed};
use super::module_types::module_type;
use super::openings::{apply, read, refused};
use super::strings::{set, stored, string};
use crate::{Code, Engine, Id};

/// Three modules, 15 to 17, in field 14 on face 11, and string 18.
pub(super) fn laid() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();

    engine
}

pub(super) fn wire(ids: &[u64], into: &Value) -> Value {
    json!({"op": "wire", "ids": ids, "into": into})
}

pub(super) fn unwire(ids: &[u64]) -> Value {
    json!({"op": "unwire", "ids": ids})
}

#[test]
fn modules_wired_take_the_places_after_the_strings_last_in_the_order_given_as_one_step() {
    let mut engine = laid();

    apply(&mut engine, &wire(&[16], &json!(18))).unwrap();

    let answer = apply(&mut engine, &wire(&[17, 15], &json!(18))).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([16, 17, 15]));
    assert_eq!(read(&engine, 15)["string"], json!(18));
    // The answer carries each module's new string, so a host tints it at once.
    assert_eq!(json!(answer.changed.derived[&Id(15)]), read(&engine, 15),);
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([16]));
    assert_eq!(read(&engine, 15).get("string"), None);
    assert_eq!(engine.kept(), engine.fresh());
}

#[test]
fn modules_wired_into_a_new_string_make_one_of_their_fields_type_on_no_input_which_the_answer_names()
 {
    let mut engine = laid();
    let answer = apply(&mut engine, &wire(&[16, 15], &json!("new"))).unwrap();

    assert_eq!(answer.created, [Id(19)]);
    // One past the number of strings, counted on until no string has the name.
    assert_eq!(
        stored(&engine, 19),
        json!({"kind": "string", "name": "String 2", "loss": 0.0, "moduleType": 13, "modules": [16, 15]})
    );

    apply(&mut engine, &set(19, "name", &json!("String 3"))).unwrap();
    apply(&mut engine, &wire(&[17], &json!("new"))).unwrap();

    assert_eq!(read(&engine, 20)["name"], json!("String 4"));
    super::reloads(&engine);

    engine.undo().unwrap();
    engine.undo().unwrap();
    engine.undo().unwrap();

    assert_eq!(read(&engine, 16).get("string"), None);
    assert!(engine.read(&[Id(19)]).is_err());
}

#[test]
fn a_new_string_takes_the_first_free_input_of_the_first_inverter_in_the_same_step() {
    let mut engine = laid();

    // Inverter 8 lists three inputs; "Süd" is on its input 1.
    engine.hand(handed(3, 16.0));
    apply(&mut engine, &set(18, "device", &json!(8))).unwrap();
    apply(&mut engine, &set(18, "input", &json!(1))).unwrap();

    let answer = apply(&mut engine, &wire(&[16, 15], &json!("new"))).unwrap();

    assert_eq!(answer.created, [Id(19)]);
    assert_eq!(answer.warnings, []);
    assert_eq!(strings(&engine)[1], json!(["String 2", 8, 2, [16, 15]]));
    super::reloads(&engine);

    engine.undo().unwrap();

    assert!(engine.read(&[Id(19)]).is_err());
    assert_eq!(read(&engine, 16).get("string"), None);
}

#[test]
fn a_new_string_with_no_free_input_is_on_none_and_the_answer_warns_naming_it() {
    let mut engine = laid();

    engine.hand(handed(1, 16.0));
    apply(&mut engine, &set(18, "device", &json!(8))).unwrap();
    apply(&mut engine, &set(18, "input", &json!(1))).unwrap();

    let answer = apply(&mut engine, &wire(&[16, 15], &json!("new"))).unwrap();

    assert_eq!(
        strings(&engine)[1],
        json!(["String 2", null, null, [16, 15]])
    );
    assert_eq!(
        json!(answer.warnings),
        json!([{"code": "no_free_input", "ids": [19]}])
    );
}

#[test]
fn modules_wired_into_a_string_keep_its_input() {
    let mut engine = laid();

    engine.hand(handed(3, 16.0));

    let answer = apply(&mut engine, &wire(&[16], &json!(18))).unwrap();

    assert_eq!(answer.warnings, []);
    assert_eq!(strings(&engine), [json!(["Süd", null, null, [16]])]);
}

#[test]
fn a_module_wired_leaves_the_string_it_was_in_and_one_named_twice_counts_once() {
    let mut engine = laid();

    apply(&mut engine, &wire(&[15, 16, 17], &json!(18))).unwrap();
    apply(&mut engine, &wire(&[16, 16], &json!("new"))).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 17]));
    assert_eq!(read(&engine, 19)["modules"], json!([16]));

    // One already in the string moves to its end.
    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([17, 15]));
    super::reloads(&engine);
}

#[test]
fn only_modules_are_wired_and_only_into_a_string() {
    let mut engine = laid();

    assert_eq!(
        apply(&mut engine, &wire(&[15, 14], &json!(18))),
        refused(Code::WrongKind, &[14])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[99], &json!(18))),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[15], &json!(14))),
        refused(Code::WrongKind, &[14])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[], &json!("new"))),
        refused(Code::UnknownId, &[])
    );
}

#[test]
fn modules_unwired_leave_their_string_and_the_rest_close_up_as_one_step() {
    let mut engine = laid();

    apply(&mut engine, &wire(&[15, 16, 17], &json!(18))).unwrap();

    let answer = apply(&mut engine, &unwire(&[16])).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 17]));
    assert_eq!(read(&engine, 16).get("string"), None);
    assert_eq!(json!(answer.changed.derived[&Id(16)]), read(&engine, 16));
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    // One in no string is passed by.
    apply(&mut engine, &unwire(&[16, 15])).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([17]));

    engine.undo().unwrap();
    engine.undo().unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 16, 17]));
    assert_eq!(
        apply(&mut engine, &unwire(&[18])),
        refused(Code::WrongKind, &[18])
    );
}

/// `laid` with a second module type, 19, and module 21 of it in field 20 on the north face 12.
fn two_types() -> Engine {
    let mut engine = laid();

    apply(&mut engine, &module_type("Other 400")).unwrap();
    apply(&mut engine, &super::lay_row::tap(12, [5.0, 1.5])).unwrap();
    apply(&mut engine, &set(20, "moduleType", &json!(19))).unwrap();

    engine
}

#[test]
fn a_selection_holding_a_second_module_type_is_refused_whole() {
    let mut engine = two_types();
    let before = engine.save().unwrap();

    // Within the modules named: those of another type than the first.
    assert_eq!(
        apply(&mut engine, &wire(&[15, 21, 16], &json!("new"))),
        refused(Code::MixedModuleType, &[21])
    );
    assert_eq!(engine.save().unwrap(), before);

    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();

    // Against the string's own modules.
    assert_eq!(
        apply(&mut engine, &wire(&[21], &json!(18))),
        refused(Code::MixedModuleType, &[21])
    );
    assert_eq!(read(&engine, 18)["modules"], json!([15]));
}

#[test]
fn modules_wired_into_a_typed_string_of_another_type_are_refused() {
    let mut engine = two_types();

    apply(&mut engine, &set(18, "moduleType", &json!(19))).unwrap();
    apply(&mut engine, &set(18, "count", &json!(16))).unwrap();

    assert_eq!(
        apply(&mut engine, &wire(&[15, 16], &json!(18))),
        refused(Code::MixedModuleType, &[15, 16])
    );
    assert_eq!(read(&engine, 18)["count"], json!(16));

    // Its own type's modules are taken.
    apply(&mut engine, &wire(&[21], &json!(18))).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([21]));
}

#[test]
fn a_string_emptied_of_placed_modules_keeps_their_type_and_refuses_another() {
    let mut engine = two_types();

    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();
    apply(&mut engine, &unwire(&[15])).unwrap();

    assert_eq!(read(&engine, 18)["moduleType"], json!(13));
    assert_eq!(
        apply(&mut engine, &wire(&[21], &json!(18))),
        refused(Code::MixedModuleType, &[21])
    );
}

#[test]
fn the_first_module_wired_into_a_typed_string_of_its_type_makes_it_scene_wired() {
    let mut engine = two_types();

    for (property, value) in [
        ("device", json!(7)),
        ("input", json!(2)),
        ("moduleType", json!(13)),
        ("count", json!(16)),
        ("tilt", json!(30.0)),
        ("azimuth", json!(90.0)),
    ] {
        apply(&mut engine, &set(18, property, &value)).unwrap();
    }

    apply(&mut engine, &wire(&[15, 16], &json!(18))).unwrap();

    // Its input stays; its count, plane and type are its modules' now.
    assert_eq!(
        stored(&engine, 18),
        json!({
            "kind": "string", "name": "Süd", "device": 7, "input": 2, "loss": 0.0,
            "moduleType": 13, "modules": [15, 16]
        })
    );

    let wired = json!(engine.strings());

    assert_eq!(wired[0]["count"], json!(2));
    assert_eq!(wired[0]["moduleType"]["name"], json!("AIKO 440"));
    assert!((wired[0]["tilt"].as_f64().unwrap() - 45.0).abs() < 1e-9);
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 18)["count"], json!(16));
}

#[test]
fn a_string_emptied_of_placed_modules_counts_none_and_may_be_typed_again() {
    let mut engine = laid();

    apply(&mut engine, &wire(&[15, 16], &json!(18))).unwrap();
    apply(&mut engine, &unwire(&[15, 16])).unwrap();

    let wired = json!(engine.strings());

    assert_eq!(wired[0]["count"], json!(0));
    assert_eq!(wired[0]["tilt"], Value::Null);

    apply(&mut engine, &set(18, "count", &json!(12))).unwrap();

    assert_eq!(read(&engine, 18)["count"], json!(12));
    super::reloads(&engine);
}

#[test]
fn a_fields_module_type_is_refused_where_one_of_its_strings_runs_through_a_field_of_another() {
    let mut engine = laid();

    // Module 20 in field 19 on the north face, of type 13 as field 14 is; type 21.
    apply(&mut engine, &super::lay_row::tap(12, [5.0, 1.5])).unwrap();
    apply(&mut engine, &module_type("Other 400")).unwrap();
    apply(&mut engine, &wire(&[15, 20], &json!(18))).unwrap();

    assert_eq!(
        apply(&mut engine, &set(19, "moduleType", &json!(21))),
        refused(Code::MixedModuleType, &[18])
    );
    assert_eq!(read(&engine, 19)["moduleType"], json!(13));
}

#[test]
fn a_fields_module_type_set_is_its_strings_type_too() {
    let mut engine = laid();

    apply(&mut engine, &module_type("Other 400")).unwrap();
    apply(&mut engine, &wire(&[15, 16], &json!(18))).unwrap();
    apply(&mut engine, &set(14, "moduleType", &json!(19))).unwrap();

    assert_eq!(read(&engine, 18)["moduleType"], json!(19));
    assert_eq!(
        json!(engine.strings())[0]["moduleType"]["name"],
        json!("Other 400")
    );
    // Nothing is of the first type any more: it goes.
    apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();
    super::reloads(&engine);
}

/// `laid` with its three modules wired into string 18 in their order.
fn wired() -> Engine {
    let mut engine = laid();

    apply(&mut engine, &wire(&[15, 16, 17], &json!(18))).unwrap();

    engine
}

#[test]
fn a_moved_wired_module_keeps_its_string_and_its_place_in_the_order() {
    let mut engine = wired();

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [16], "offset": [0.0, -1.0]}),
    )
    .unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 16, 17]));
    assert_eq!(read(&engine, 16)["string"], json!(18));
}

#[test]
fn every_edit_that_removes_modules_unwires_them_in_the_same_step() {
    // A field's side pulled in over module 17.
    let mut engine = wired();
    let pulled =
        json!({"op": "resize", "handle": "field", "id": 14, "side": "right", "value": -1.0});

    apply(&mut engine, &pulled).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 16]));
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([15, 16, 17]));

    // A roof chimney added onto modules 15 and 16.
    let chimney = super::roof_chimneys::chimney(11, [2.574, 6.5], &json!({}));

    apply(&mut engine, &chimney).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([17]));
    super::reloads(&engine);

    // The last module deleted takes its field; its string stays, empty.
    apply(&mut engine, &json!({"op": "delete", "ids": [17]})).unwrap();

    assert!(engine.read(&[Id(14)]).is_err());
    assert_eq!(read(&engine, 18)["modules"], json!([]));
    super::reloads(&engine);

    // A face's modules deleted with its field.
    let mut engine = wired();

    apply(&mut engine, &json!({"op": "delete", "ids": [14]})).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([]));
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);
}
