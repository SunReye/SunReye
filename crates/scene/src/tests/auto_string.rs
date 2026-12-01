//! Auto-stringing (ADR 31, ADR 35): a face's unwired modules wired in a serpentine into new
//! strings on the free inputs of the first inverter that lists its inputs, cut by `pv`, made at
//! once as one undo step. The cut's own cases are `pv`'s tests.
//!
//! On the Satteldach of `lay_row::typed`, field 14 holds two rows of three on the south face 11:
//! 15, 16 and 17 from the left, and over them 18, 19 and 20. The module's cold peak voltage is
//! 37.03 V and its short-circuit current 13.92 A: a window up to 150 V takes four in series, and
//! 16 A carries one string, 30 A two.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::lay_row::{row, typed};
use super::openings::{apply, read, refused};
use super::strings::{set, stored, string};
use super::wiring::wire;
use crate::{Code, Engine, Id, Kind, Limits};

fn two_rows() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();
    apply(&mut engine, &row(11, [2.0, 5.2], [4.4, 5.2])).unwrap();

    engine
}

pub(super) fn auto(face: u64) -> Value {
    json!({"op": "autoString", "face": face})
}

/// The limits of inverter 8: `inputs` inputs whose window takes four modules and whose current
/// carries `amperes`; inverter 7 lists none.
pub(super) fn handed(inputs: usize, amperes: f64) -> BTreeMap<u32, Limits> {
    let input = json!({"maxCurrent": amperes, "minVoltage": 50.0, "maxVoltage": 150.0, "startVoltage": 60.0});

    serde_json::from_value(json!({
        "7": {"maxInputVoltage": 1000.0, "inputs": []},
        "8": {"maxInputVoltage": 1000.0, "inputs": vec![input; inputs]}
    }))
    .unwrap()
}

/// The strings in id order: name, device, input and modules.
pub(super) fn strings(engine: &Engine) -> Vec<Value> {
    let listed = engine.elements();
    let strings = listed
        .iter()
        .filter(|element| element.kind == Kind::PvString);

    strings
        .map(|element| {
            let read = read(engine, element.id.0);

            json!([read["name"], read["device"], read["input"], read["modules"]])
        })
        .collect()
}

#[test]
fn without_an_inverters_limits_a_face_is_strung_in_a_serpentine_into_one_string_on_no_input() {
    let mut engine = two_rows();
    let answer = apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(answer.created, [Id(21)]);
    assert_eq!(answer.warnings, []);
    // The lower row from the left, the row over it back from the right.
    assert_eq!(
        stored(&engine, 21),
        json!({
            "kind": "string", "name": "String 1", "loss": 0.0, "moduleType": 13,
            "modules": [15, 16, 17, 20, 19, 18]
        })
    );
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(strings(&engine), Vec::<Value>::new());
    assert_eq!(read(&engine, 15).get("string"), None);
}

#[test]
fn the_strings_go_one_to_each_free_input_of_the_first_inverter_that_lists_its_inputs() {
    let mut engine = two_rows();

    engine.hand(handed(3, 16.0));

    // Input 1 carries a string already.
    apply(&mut engine, &string("Alt")).unwrap();
    apply(&mut engine, &set(21, "device", &json!(8))).unwrap();
    apply(&mut engine, &set(21, "input", &json!(1))).unwrap();

    let answer = apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(answer.created, [Id(22), Id(23)]);
    assert_eq!(
        strings(&engine)[1..],
        [
            json!(["String 2", 8, 2, [15, 16, 17]]),
            json!(["String 3", 8, 3, [20, 19, 18]]),
        ]
    );
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(strings(&engine).len(), 1);
}

#[test]
fn a_wired_module_stays_in_its_string_and_the_serpentine_passes_it_by() {
    let mut engine = two_rows();

    apply(&mut engine, &wire(&[19, 16], &json!("new"))).unwrap();
    apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", null, null, [19, 16]]),
            json!(["String 2", null, null, [15, 17, 20, 18]]),
        ]
    );
}

#[test]
fn more_strings_than_free_inputs_are_all_one_length_and_share_an_input() {
    let mut engine = two_rows();

    engine.hand(handed(1, 30.0));
    apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", 8, 1, [15, 16, 17]]),
            json!(["String 2", 8, 1, [20, 19, 18]]),
        ]
    );
}

#[test]
fn modules_no_equal_cut_holds_stay_in_no_string_and_the_answer_names_them() {
    let mut engine = two_rows();

    engine.hand(handed(1, 16.0));

    let answer = apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(
        strings(&engine),
        [json!(["String 1", 8, 1, [15, 16, 17, 20]])]
    );
    assert_eq!(
        json!(answer.warnings),
        json!([{"code": "no_equal_cut", "ids": [19, 18]}])
    );
    assert_eq!(read(&engine, 19).get("string"), None);
}

#[test]
fn with_no_free_input_or_no_unwired_module_nothing_is_strung_and_the_reason_is_said() {
    let mut engine = two_rows();

    engine.hand(handed(1, 16.0));
    apply(&mut engine, &string("Alt")).unwrap();
    apply(&mut engine, &set(21, "device", &json!(8))).unwrap();
    apply(&mut engine, &set(21, "input", &json!(1))).unwrap();

    assert_eq!(
        apply(&mut engine, &auto(11)),
        refused(Code::NoFreeInput, &[11])
    );
    // The north face holds no module.
    assert_eq!(
        apply(&mut engine, &auto(12)),
        refused(Code::NoUnwiredModule, &[12])
    );

    apply(&mut engine, &wire(&[15, 16, 17, 18, 19, 20], &json!(21))).unwrap();

    assert_eq!(
        apply(&mut engine, &auto(11)),
        refused(Code::NoUnwiredModule, &[11])
    );
    assert_eq!(
        apply(&mut engine, &auto(14)),
        refused(Code::WrongKind, &[14])
    );
    assert_eq!(
        apply(&mut engine, &auto(99)),
        refused(Code::UnknownId, &[99])
    );
}

/// Two rows with an optimizer type serving two, 21, on `pairs`.
fn optimized(pairs: &[[u64; 2]]) -> Engine {
    let mut engine = two_rows();

    apply(&mut engine, &super::optimizers::optimizer_type("P2", 2)).unwrap();

    for pair in pairs {
        apply(&mut engine, &super::optimizers::attach(pair, 21)).unwrap();
    }

    engine
}

#[test]
fn an_optimizers_modules_follow_its_first_in_the_serpentine_into_one_string() {
    let mut engine = optimized(&[[19, 16]]);

    engine.hand(handed(3, 16.0));
    apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", 8, 1, [15, 19, 16]]),
            json!(["String 2", 8, 2, [17, 20, 18]]),
        ]
    );
}

#[test]
fn an_optimizer_a_string_has_no_room_left_for_goes_to_the_next_and_what_none_holds_is_named() {
    let mut engine = optimized(&[[17, 20]]);

    engine.hand(handed(3, 16.0));

    let answer = apply(&mut engine, &auto(11)).unwrap();

    // The cut's strings of three: none is made longer.
    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", 8, 1, [15, 16]]),
            json!(["String 2", 8, 2, [17, 20, 19]]),
        ]
    );
    assert_eq!(
        json!(answer.warnings),
        json!([{"code": "no_equal_cut", "ids": [18]}])
    );
}

#[test]
fn modules_under_a_micro_inverter_are_passed_over_and_never_named_as_left_out() {
    let mut engine = two_rows();

    apply(
        &mut engine,
        &super::micro_inverters::micro_inverter_type("M1", 1),
    )
    .unwrap();
    // The second row, 18 to 20, one micro-inverter each.
    apply(&mut engine, &super::optimizers::attach(&[18, 19, 20], 21)).unwrap();
    engine.hand(handed(1, 16.0));

    let answer = apply(&mut engine, &auto(11)).unwrap();

    assert_eq!(strings(&engine), [json!(["String 1", 8, 1, [15, 16, 17]])]);
    assert_eq!(json!(answer.warnings), json!([]));
    assert_eq!(read(&engine, 18).get("string"), None);
}
