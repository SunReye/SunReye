//! Strings in the document (ADR 34): the engine is their one writer. A string has a name, an
//! inverter's device id, an MPPT input, a loss and a module type, none of which the engine
//! checks against the plant; without placed modules it has a typed count, tilt and azimuth.

use serde_json::{Value, json};

use super::module_types::{datasheet, module_type};
use super::openings::{apply, read, refused};
use crate::{Code, Element, Engine, Id, Kind};

pub(super) fn string(name: &str) -> Value {
    json!({"op": "addString", "name": name})
}

/// String `id` as it is read, less its cold voltage, which a float's last digits leave out of
/// reach of a literal: the tests of that voltage read it apart.
pub(super) fn stored(engine: &Engine, id: u64) -> Value {
    let mut held = read(engine, id);

    if let Some(held) = held.as_object_mut() {
        held.remove("coldVoltage");
    }

    held
}

pub(super) fn set(id: u64, property: &str, value: &Value) -> Value {
    json!({"op": "set", "ids": [id], "property": property, "value": value})
}

#[test]
fn a_string_added_is_one_step_read_listed_and_saved() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &string("Süd")).unwrap();

    assert_eq!(answer.created, [Id(1)]);
    assert_eq!(
        read(&engine, 1),
        json!({"kind": "string", "name": "Süd", "loss": 0.0, "modules": []})
    );
    assert_eq!(
        engine.elements(),
        [Element {
            id: Id(1),
            kind: Kind::PvString,
            building: Id(1),
            part: None,
            standing: None,
            opening: None,
            obstacle: None,
            name: Some("Süd".into()),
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
            .contains(r#""strings":[{"id":1,"name":"Süd","loss":0.0}]"#)
    );
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(engine.elements(), []);
}

#[test]
fn a_blank_name_is_refused() {
    let mut engine = Engine::default();

    assert_eq!(
        apply(&mut engine, &string(" ")),
        refused(Code::InvalidName, &[])
    );
}

#[test]
fn every_value_of_a_string_is_set_each_as_one_step() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();

    for (property, value) in [
        ("name", json!("Ost")),
        ("device", json!(7)),
        ("input", json!(2)),
        ("loss", json!(1.5)),
        ("moduleType", json!(1)),
        ("count", json!(16)),
        ("tilt", json!(35.0)),
        ("azimuth", json!(-90.0)),
    ] {
        apply(&mut engine, &set(2, property, &value)).unwrap();
    }

    let mut held = read(&engine, 2);
    // 16 × 43.96314 V at −10 °C.
    let cold = held
        .as_object_mut()
        .and_then(|held| held.remove("coldVoltage"));

    assert!(
        cold.and_then(|cold| cold.as_f64())
            .is_some_and(|cold| (cold - 703.410_24).abs() < 1e-9)
    );
    assert_eq!(
        held,
        json!({
            "kind": "string", "name": "Ost", "device": 7, "input": 2, "loss": 1.5,
            "moduleType": 1, "count": 16, "tilt": 35.0, "azimuth": -90.0, "modules": []
        })
    );
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 2)["azimuth"], Value::Null);
}

#[test]
fn the_engine_checks_neither_the_device_nor_the_input_against_the_plant() {
    let mut engine = Engine::default();

    apply(&mut engine, &string("Süd")).unwrap();
    apply(&mut engine, &set(1, "device", &json!(999))).unwrap();
    apply(&mut engine, &set(1, "input", &json!(16))).unwrap();

    assert_eq!(read(&engine, 1)["input"], json!(16));
}

#[test]
fn a_value_out_of_its_range_is_refused() {
    let mut engine = Engine::default();

    apply(&mut engine, &string("Süd")).unwrap();

    for (property, value) in [
        ("input", json!(0)),
        ("loss", json!(100.0)),
        ("loss", json!(-1.0)),
        ("count", json!(70_000)),
        ("tilt", json!(91.0)),
        ("azimuth", json!(181.0)),
    ] {
        assert_eq!(
            apply(&mut engine, &set(1, property, &value)),
            refused(Code::InvalidNumber, &[1]),
            "{property} {value}"
        );
    }
}

#[test]
fn a_string_takes_only_a_module_type_the_document_carries() {
    let mut engine = Engine::default();

    apply(&mut engine, &string("Süd")).unwrap();
    apply(&mut engine, &string("Nord")).unwrap();

    assert_eq!(
        apply(&mut engine, &set(1, "moduleType", &json!(2))),
        refused(Code::WrongKind, &[2])
    );
    assert_eq!(
        apply(&mut engine, &set(1, "moduleType", &json!(9))),
        refused(Code::UnknownId, &[9])
    );
}

#[test]
fn a_string_is_deleted_as_one_step_and_undo_brings_it_back() {
    let mut engine = Engine::default();

    apply(&mut engine, &string("Süd")).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert_eq!(answer.deleted, [Id(1)]);
    assert_eq!(engine.elements(), []);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 1)["name"], json!("Süd"));
}

#[test]
fn a_module_type_a_string_is_of_is_not_deleted() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();
    apply(&mut engine, &set(2, "moduleType", &json!(1))).unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [1]})),
        refused(Code::TypeInUse, &[2])
    );
}

#[test]
fn a_string_without_placed_modules_reads_its_typed_count_and_plane() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();

    for (property, value) in [
        ("device", json!(7)),
        ("input", json!(1)),
        ("moduleType", json!(1)),
        ("count", json!(16)),
        ("tilt", json!(30.0)),
        ("azimuth", json!(0.0)),
    ] {
        apply(&mut engine, &set(2, property, &value)).unwrap();
    }

    assert_eq!(
        json!(engine.strings()),
        json!([{
            "id": 2, "name": "Süd", "device": 7, "input": 1, "loss": 0.0,
            "moduleType": datasheet("AIKO 440"), "count": 16, "tilt": 30.0, "azimuth": 0.0
        }])
    );
}

/// The Satteldach of `lay_row::typed` with modules 15 and 16 on its south face 11, which falls
/// at 45°, in field 14, and string 17 wiring them, as a document from #960's wiring would.
fn wired() -> Engine {
    let mut engine = super::lay_row::typed();

    apply(&mut engine, &super::lay_row::tap(11, [3.0, 6.5])).unwrap();
    apply(&mut engine, &super::lay_row::tap(11, [6.0, 6.5])).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();

    let saved = engine.save().unwrap().replace(
        r#""name":"Süd","loss":0.0"#,
        r#""name":"Süd","loss":0.0,"modules":[15,16]"#,
    );
    let mut wired = Engine::default();

    wired.load(&saved).unwrap();

    wired
}

#[test]
fn a_placed_module_reads_the_string_it_is_wired_into() {
    let engine = wired();

    assert_eq!(read(&engine, 15)["string"], json!(17));
    assert_eq!(read(&engine, 17)["modules"], json!([15, 16]));
    assert_eq!(engine.kept(), engine.fresh());
}

#[test]
fn a_scene_wired_string_reads_its_count_type_and_plane_from_its_modules() {
    let engine = wired();
    let wired = json!(engine.strings());

    assert_eq!(wired[0]["count"], json!(2));
    assert_eq!(wired[0]["moduleType"], datasheet("AIKO 440"));
    assert!((wired[0]["tilt"].as_f64().unwrap() - 45.0).abs() < 1e-9);
    assert!(wired[0]["azimuth"].as_f64().unwrap().abs() < 1e-9);
}

#[test]
fn a_face_falling_east_reads_azimuth_minus_90_and_one_falling_west_90() {
    let (mut engine, _) = super::placed(crate::ReadyRoof::Walmdach);

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    // The faces rising from the east edge 9 and the west edge 7.
    let rising = |engine: &Engine, edge: u64| {
        let faces = engine
            .elements()
            .into_iter()
            .filter(|element| element.kind == Kind::Face);

        faces
            .map(|face| face.id.0)
            .find(|&face| read(engine, face)["baseEdge"] == json!(edge))
            .unwrap()
    };
    let (east, west) = (rising(&engine, 9), rising(&engine, 7));
    let east = apply(&mut engine, &super::lay_row::tap(east, [9.0, 4.0]))
        .unwrap()
        .created[1]
        .0;
    let west = apply(&mut engine, &super::lay_row::tap(west, [1.0, 4.0]))
        .unwrap()
        .created[1]
        .0;

    apply(&mut engine, &string("Ost")).unwrap();
    apply(&mut engine, &string("West")).unwrap();

    let saved = engine
        .save()
        .unwrap()
        .replace(
            r#""name":"Ost","loss":0.0"#,
            &format!(r#""name":"Ost","loss":0.0,"modules":[{east}]"#),
        )
        .replace(
            r#""name":"West","loss":0.0"#,
            &format!(r#""name":"West","loss":0.0,"modules":[{west}]"#),
        );

    engine.load(&saved).unwrap();

    let azimuths: Vec<f64> = engine
        .strings()
        .iter()
        .map(|string| string.azimuth.unwrap().round() + 0.0)
        .collect();

    assert_eq!(azimuths, [-90.0, 90.0]);
}

#[test]
fn a_scene_wired_strings_count_plane_and_type_are_refused() {
    let mut engine = wired();

    for (property, value) in [
        ("count", json!(3)),
        ("tilt", json!(30.0)),
        ("azimuth", json!(0.0)),
        ("moduleType", json!(13)),
    ] {
        assert_eq!(
            apply(&mut engine, &set(17, property, &value)),
            refused(Code::SceneWired, &[17]),
            "{property}"
        );
    }
}

#[test]
fn a_deleted_module_leaves_its_string_and_a_deleted_string_unwires_its_modules() {
    let mut engine = wired();

    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(read(&engine, 17)["modules"], json!([16]));

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [17]})).unwrap();

    assert_eq!(answer.changed.derived[&Id(16)], {
        let mut unwired = read(&engine, 16);

        unwired.as_object_mut().unwrap().remove("string");

        serde_json::from_value::<crate::Derived>(unwired).unwrap()
    });
    assert_eq!(read(&engine, 16).get("string"), None);
    assert_eq!(engine.kept(), engine.fresh());
}

#[test]
fn a_document_a_string_could_not_be_in_is_not_read() {
    let saved = wired().save().unwrap();

    for (from, to, code) in [
        (
            r#""modules":[15,16]"#,
            r#""modules":[15,99]"#,
            Code::UnknownId,
        ),
        (
            r#""modules":[15,16]"#,
            r#""modules":[15,15]"#,
            Code::DuplicateId,
        ),
        (
            r#""modules":[15,16]"#,
            r#""modules":[15,16],"count":2"#,
            Code::MalformedDocument,
        ),
        (r#""loss":0.0"#, r#""loss":100.0"#, Code::InvalidNumber),
        (r#""name":"Süd""#, r#""name":"""#, Code::InvalidName),
    ] {
        assert_eq!(
            Engine::default()
                .load(&saved.replace(from, to))
                .unwrap_err()
                .code,
            code,
            "{to}"
        );
    }
}

#[test]
fn a_documents_key_is_kept_through_saves_and_undo_and_given_only_once() {
    let mut engine = Engine::default();

    engine
        .load(r#"{"version":1,"nextId":1,"key":"k-1","scene":{"buildings":[]}}"#)
        .unwrap();
    apply(&mut engine, &string("Süd")).unwrap();
    engine.undo().unwrap();

    assert_eq!(engine.key(), Some("k-1"));
    assert!(engine.save().unwrap().contains(r#""key":"k-1""#));

    engine.give_key("k-2").unwrap();

    assert_eq!(engine.key(), Some("k-1"));

    let mut keyless = Engine::default();

    assert_eq!(keyless.give_key(" ").unwrap_err().code, Code::InvalidKey);

    keyless.give_key("k-3").unwrap();

    assert_eq!(keyless.key(), Some("k-3"));
    super::reloads(&keyless);
}

/// An inverter type of `inputs` MPPT inputs.
fn inverter(inputs: usize) -> Value {
    let input = json!({"maxCurrent": 16.0, "minVoltage": 150.0, "maxVoltage": 850.0, "startVoltage": 180.0});

    json!({
        "maker": "Deye", "model": "SUN-10K", "maxInputVoltage": 1000.0, "acRating": 10000.0,
        "efficiency": 97.6, "inputs": vec![input; inputs]
    })
}

#[test]
fn the_document_carries_the_devices_types_and_an_untyped_inverter_reads_its_handed_inputs() {
    let mut engine = Engine::default();
    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"7": inverter(2)}}
    });

    engine.load(&document.to_string()).unwrap();
    let input = inverter(1)["inputs"][0].clone();

    engine.hand(
        serde_json::from_value(json!({
            "7": {"maxInputVoltage": 500.0, "inputs": []},
            "8": {"maxInputVoltage": 500.0, "acRating": 5000.0, "inputs": [input, input, input]}
        }))
        .unwrap(),
    );

    assert_eq!(engine.inputs(7), Some(2));
    assert_eq!(engine.inputs(8), Some(3));
    assert_eq!(engine.inputs(9), None);
    assert_eq!(engine.types().inverter_types.len(), 1);
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""inverterTypes":{"7":{"maker":"Deye""#)
    );
    assert!(!engine.save().unwrap().contains("5000"));
    super::reloads(&engine);

    let mut unphysical = inverter(2);

    unphysical["efficiency"] = json!(120.0);

    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"7": unphysical}}
    });

    assert_eq!(
        Engine::default()
            .load(&document.to_string())
            .unwrap_err()
            .code,
        Code::InvalidNumber
    );
}

#[test]
fn a_string_wired_through_placed_modules_reads_the_cold_voltage_of_their_count_and_type() {
    let mut engine = super::wiring::laid();

    apply(&mut engine, &super::wiring::wire(&[15, 16, 17], &json!(18))).unwrap();

    // 3 × 43.96314 V at −10 °C; a string with no module reads none.
    let volts = read(&engine, 18)["coldVoltage"].as_f64().unwrap();

    assert!((volts - 131.889_42).abs() < 1e-9);

    apply(&mut engine, &string("Leer")).unwrap();

    assert_eq!(read(&engine, 19).get("coldVoltage"), None);
}
