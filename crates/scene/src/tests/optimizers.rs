//! Optimizers (ADR 34): a type in the document by value, attached to one, two or four modules as
//! it serves, each its own id, riding on its modules through wiring and deletion.
//!
//! On `wiring::laid`, field 14 holds modules 15, 16 and 17 in a row on face 11, of module type
//! 13, and string 18 is "Süd"; the first optimizer type added is 19.

use serde_json::{Value, json};

use super::module_types::module_type;
use super::openings::{apply, read, refused};
use super::wiring::{laid, unwire, wire};
use crate::{Code, Engine, Id, Kind};

/// A made-up optimizer serving `served` modules, its inputs in series.
pub(super) fn optimizer_datasheet(model: &str, served: u8) -> Value {
    json!({
        "maker": "Maker", "model": model, "modulesServed": served,
        "maxInputVoltage": 125.0, "maxInputCurrent": 14.5, "maxInputPower": 900.0,
        "maxOutputVoltage": 80.0, "maxOutputCurrent": 15.0, "conversion": "buckAndBoost",
        "inputs": "series", "efficiency": 98.8
    })
}

pub(super) fn optimizer_type(model: &str, served: u8) -> Value {
    let mut sent = optimizer_datasheet(model, served);

    sent["kind"] = json!("optimizer");

    json!({"op": "addType", "type": sent})
}

pub(super) fn attach(ids: &[u64], kind: u64) -> Value {
    json!({"op": "attach", "ids": ids, "type": kind})
}

/// `laid` with an optimizer type serving `served` modules, 19.
fn optimized(served: u8) -> Engine {
    let mut engine = laid();

    apply(&mut engine, &optimizer_type("P", served)).unwrap();

    engine
}

#[test]
fn an_optimizer_type_added_is_kept_by_value_listed_read_and_saved() {
    let mut engine = laid();
    let answer = apply(&mut engine, &optimizer_type("P2", 2)).unwrap();

    assert_eq!(answer.created, [Id(19)]);
    assert_eq!(
        read(&engine, 19),
        json!({"kind": "optimizerType", "datasheet": optimizer_datasheet("P2", 2)})
    );

    let listed = engine.elements().into_iter().find(|one| one.id == Id(19));

    assert_eq!(
        listed.map(|one| (one.kind, one.name)),
        Some((Kind::OptimizerType, Some("Maker P2".into())))
    );
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""optimizerTypes":[{"id":19,"datasheet":{"maker":"Maker""#)
    );
    super::reloads(&engine);
}

#[test]
fn an_optimizer_type_a_datasheet_would_not_print_is_refused() {
    let mut engine = laid();
    let mut sent = optimizer_type("P3", 3);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));

    sent["type"]["modulesServed"] = json!(2);
    sent["type"]["efficiency"] = json!(0.0);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));
}

#[test]
fn attach_groups_the_modules_in_the_order_given_into_optimizers_each_its_own_id_as_one_step() {
    let mut engine = optimized(1);
    let answer = apply(&mut engine, &attach(&[17, 15], 19)).unwrap();

    assert_eq!(answer.created, [Id(20), Id(21)]);
    assert_eq!(
        read(&engine, 20),
        json!({"kind": "optimizer", "optimizerType": 19, "modules": [17]})
    );
    assert_eq!(read(&engine, 21)["modules"], json!([15]));
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert!(engine.read(&[Id(20)]).is_err());
}

#[test]
fn an_optimizer_serving_two_takes_two_modules_in_the_order_given() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[16, 15], 19)).unwrap();

    assert_eq!(read(&engine, 20)["modules"], json!([16, 15]));
}

#[test]
fn attach_is_refused_whole_on_a_remainder_naming_the_modules_left_over() {
    let mut engine = optimized(2);

    assert_eq!(
        apply(&mut engine, &attach(&[15, 16, 17], 19)),
        refused(Code::ModulesLeftOver, &[17])
    );
    assert!(engine.read(&[Id(20)]).is_err());
}

#[test]
fn attach_is_refused_whole_on_a_module_that_has_a_device() {
    let mut engine = optimized(1);

    apply(&mut engine, &attach(&[15], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[17, 15], 19)),
        refused(Code::ModuleHasDevice, &[15])
    );
}

#[test]
fn attach_is_refused_whole_where_one_optimizers_modules_lie_in_different_strings() {
    let mut engine = optimized(2);

    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[15, 16], 19)),
        refused(Code::AcrossStrings, &[15, 16])
    );

    apply(&mut engine, &wire(&[16], &json!(18))).unwrap();
    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();
}

#[test]
fn attach_takes_modules_and_an_optimizer_type_alone() {
    let mut engine = optimized(1);

    assert_eq!(
        apply(&mut engine, &attach(&[15], 13)),
        refused(Code::WrongKind, &[13])
    );
    assert_eq!(
        apply(&mut engine, &attach(&[15], 99)),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        apply(&mut engine, &attach(&[14], 19)),
        refused(Code::WrongKind, &[14])
    );
}

#[test]
fn an_optimizer_deleted_leaves_its_modules_and_its_type_then_goes_too() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [19]})),
        refused(Code::TypeInUse, &[20])
    );

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [20]})).unwrap();

    assert_eq!(answer.deleted, [Id(20)]);
    assert_eq!(read(&engine, 15)["kind"], json!("module"));

    apply(&mut engine, &json!({"op": "delete", "ids": [19]})).unwrap();
    // The two in one call: the optimizer goes first.
    engine.undo().unwrap();
    engine.undo().unwrap();
    apply(&mut engine, &json!({"op": "delete", "ids": [19, 20]})).unwrap();
}

#[test]
fn a_module_deleted_takes_its_optimizer_in_the_same_step_and_leaves_the_others_without_one() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [16]})).unwrap();

    assert_eq!(answer.deleted, [Id(16), Id(20)]);
    // Bare again, 15 takes another.
    apply(&mut engine, &optimizer_type("P1", 1)).unwrap();
    apply(&mut engine, &attach(&[15], 21)).unwrap();

    engine.undo().unwrap();
    engine.undo().unwrap();
    engine.undo().unwrap();

    assert_eq!(read(&engine, 20)["modules"], json!([15, 16]));
}

#[test]
fn a_field_resized_past_a_module_takes_its_optimizer() {
    let mut engine = optimized(1);

    apply(&mut engine, &attach(&[15, 17], 19)).unwrap();

    let answer = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "field", "id": 14, "side": "right", "value": -1.1}),
    )
    .unwrap();

    assert_eq!(answer.deleted, [Id(17), Id(21)]);
    assert_eq!(read(&engine, 20)["modules"], json!([15]));
}

#[test]
fn wiring_one_module_of_an_optimizer_wires_all_its_modules_in_its_order() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[16, 15], 19)).unwrap();
    apply(&mut engine, &wire(&[17, 15], &json!(18))).unwrap();

    // The wiring order stays a list of modules.
    assert_eq!(read(&engine, 18)["modules"], json!([17, 16, 15]));
    assert_eq!(engine.kept(), engine.fresh());

    apply(&mut engine, &unwire(&[16])).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([17]));
    assert_eq!(read(&engine, 15).get("string"), None);
}
