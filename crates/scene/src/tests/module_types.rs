//! Module types in the document (ADR 34): carried by value, so a builder without a core edits a
//! whole plant; one in use is not deleted.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use crate::{Code, Element, Engine, Id, Kind};

/// A module 1.134 m wide and 1.757 m long, as the catalogue's AIKO 440 W.
pub(super) fn datasheet(name: &str) -> Value {
    json!({
        "name": name, "pmax": 440.0, "vmp": 34.38, "imp": 12.8, "voc": 40.82, "isc": 13.92,
        "powerCoefficient": -0.26, "voltageCoefficient": -0.22, "currentCoefficient": 0.05,
        "width": 1.134, "height": 1.757, "bypassDiodes": 3
    })
}

pub(super) fn module_type(name: &str) -> Value {
    let mut sent = datasheet(name);

    sent["kind"] = json!("module");

    json!({"op": "addType", "type": sent})
}

#[test]
fn a_module_type_added_is_kept_by_value_listed_read_and_saved() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &module_type("AIKO 440")).unwrap();

    assert_eq!(answer.created, [Id(1)]);
    assert_eq!(
        read(&engine, 1),
        json!({"kind": "moduleType", "datasheet": datasheet("AIKO 440")})
    );
    assert_eq!(
        engine.elements(),
        [Element {
            id: Id(1),
            kind: Kind::ModuleType,
            building: Id(1),
            part: None,
            standing: None,
            opening: None,
            obstacle: None,
            name: Some("AIKO 440".into()),
            field: None,
            device: None,
            roof: None,
            turned_ridge: false,
        }]
    );
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""moduleTypes":[{"id":1,"datasheet":{"name":"AIKO 440","pmax":440.0"#)
    );
    super::reloads(&engine);
}

#[test]
fn a_module_type_a_datasheet_would_not_print_is_refused() {
    let mut engine = Engine::default();
    let mut sent = module_type("AIKO 440");

    sent["type"]["vmp"] = json!(50.0);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));
    assert_eq!(engine.save().unwrap(), Engine::default().save().unwrap());
}

#[test]
fn a_module_type_with_a_member_this_build_does_not_know_is_not_read() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    let saved = engine
        .save()
        .unwrap()
        .replace(r#""bypassDiodes":3"#, r#""bypassDiodes":3,"glass":2"#);

    assert_eq!(
        Engine::default().load(&saved).unwrap_err().code,
        Code::UnknownField
    );
}

#[test]
fn a_module_type_not_in_use_is_deleted_and_undo_brings_it_back() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert_eq!(answer.deleted, [Id(1)]);
    assert_eq!(engine.elements(), []);

    engine.undo().unwrap();

    assert_eq!(engine.elements().len(), 1);
}
