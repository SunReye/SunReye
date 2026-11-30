//! Micro-inverters (ADR 34): a type in the document by value, attached to one, two or four
//! modules as it serves, each its own id; their modules are in no string.
//!
//! On `wiring::laid`, field 14 holds modules 15, 16 and 17 in a row on face 11, of module type
//! 13, and string 18 is "Süd"; the first micro-inverter type added is 19.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::optimizers::{attach, optimizer_type};
use super::strings::set;
use super::wiring::{laid, wire};
use crate::{Code, Engine, Id, Kind, Ray, Struck};

/// A made-up micro-inverter serving `served` modules, one input each.
fn micro_inverter_datasheet(model: &str, served: u8) -> Value {
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 13.0
    });

    json!({
        "maker": "Maker", "model": model, "modulesServed": served,
        "inputs": vec![input; usize::from(served)], "tracking": "tracked", "acRating": 800.0, "efficiency": 96.5,
        "maxOnCircuit": 5
    })
}

pub(super) fn micro_inverter_type(model: &str, served: u8) -> Value {
    let mut sent = micro_inverter_datasheet(model, served);

    sent["kind"] = json!("microInverter");

    json!({"op": "addType", "type": sent})
}

/// `laid` with a micro-inverter type serving `served` modules, 19.
fn micro(served: u8) -> Engine {
    let mut engine = laid();

    apply(&mut engine, &micro_inverter_type("M", served)).unwrap();

    engine
}

#[test]
fn a_micro_inverter_type_added_is_kept_by_value_listed_read_and_saved() {
    let mut engine = laid();
    let answer = apply(&mut engine, &micro_inverter_type("M2", 2)).unwrap();

    assert_eq!(answer.created, [Id(19)]);
    assert_eq!(
        read(&engine, 19),
        json!({"kind": "microInverterType", "datasheet": micro_inverter_datasheet("M2", 2)})
    );

    let listed = engine.elements().into_iter().find(|one| one.id == Id(19));

    assert_eq!(
        listed.map(|one| (one.kind, one.name)),
        Some((Kind::MicroInverterType, Some("Maker M2".into())))
    );
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""microInverterTypes":[{"id":19,"datasheet":{"maker":"Maker""#)
    );
    super::reloads(&engine);
}

#[test]
fn a_micro_inverter_type_a_datasheet_would_not_print_is_refused() {
    let mut engine = laid();
    let mut sent = micro_inverter_type("M3", 3);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));

    sent["type"]["modulesServed"] = json!(2);
    sent["type"]["maxOnCircuit"] = json!(0);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));

    // Possible, but no datasheet prints it: kilowatts typed for watts, as the catalogue refuses.
    let mut sent = micro_inverter_type("M1", 1);

    sent["type"]["acRating"] = json!(0.3);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));
}

#[test]
fn attach_groups_the_modules_in_the_order_given_into_micro_inverters_as_one_step() {
    let mut engine = micro(1);
    let answer = apply(&mut engine, &attach(&[17, 15], 19)).unwrap();

    assert_eq!(answer.created, [Id(20), Id(21)]);
    assert_eq!(
        read(&engine, 20),
        json!({"kind": "microInverter", "type": 19, "modules": [17]})
    );
    assert_eq!(read(&engine, 21)["modules"], json!([15]));
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert!(engine.read(&[Id(20)]).is_err());
}

#[test]
fn a_micro_inverter_serving_two_takes_two_modules_in_the_order_given() {
    let mut engine = micro(2);

    apply(&mut engine, &attach(&[16, 15], 19)).unwrap();

    assert_eq!(read(&engine, 20)["modules"], json!([16, 15]));
}

#[test]
fn attach_is_refused_whole_on_a_remainder_a_device_or_a_wired_module() {
    let mut engine = micro(2);

    assert_eq!(
        apply(&mut engine, &attach(&[15, 16, 17], 19)),
        refused(Code::ModulesLeftOver, &[17])
    );

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[17, 15], 19)),
        refused(Code::ModuleHasDevice, &[15])
    );

    apply(&mut engine, &wire(&[17], &json!(18))).unwrap();

    apply(&mut engine, &micro_inverter_type("N", 1)).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[17], 21)),
        refused(Code::ModuleWired, &[17])
    );
}

#[test]
fn a_module_has_one_device_whichever_kind_comes_first() {
    let mut engine = micro(1);

    apply(&mut engine, &optimizer_type("P", 1)).unwrap();
    apply(&mut engine, &attach(&[15], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[15], 20)),
        refused(Code::ModuleHasDevice, &[15])
    );

    apply(&mut engine, &attach(&[16], 20)).unwrap();

    assert_eq!(
        apply(&mut engine, &attach(&[16], 19)),
        refused(Code::ModuleHasDevice, &[16])
    );
}

#[test]
fn a_micro_inverter_and_an_optimizer_may_share_a_plant_the_optimizers_modules_wired() {
    let mut engine = micro(1);

    apply(&mut engine, &optimizer_type("P", 1)).unwrap();
    apply(&mut engine, &attach(&[15], 19)).unwrap();
    apply(&mut engine, &attach(&[16], 20)).unwrap();
    apply(&mut engine, &wire(&[16], &json!(18))).unwrap();

    assert_eq!(read(&engine, 18)["modules"], json!([16]));
    super::reloads(&engine);
}

#[test]
fn attach_takes_modules_and_a_device_type_alone() {
    let mut engine = micro(1);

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
fn wire_refuses_a_module_under_a_micro_inverter_naming_it() {
    let mut engine = micro(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &wire(&[17, 16], &json!(18))),
        refused(Code::ModuleHasMicroInverter, &[16])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[15], &json!("new"))),
        refused(Code::ModuleHasMicroInverter, &[15])
    );
    assert_eq!(read(&engine, 18)["modules"], json!([]));
    assert_eq!(read(&engine, 15).get("string"), None);
}

#[test]
fn a_micro_inverter_deleted_leaves_its_modules_and_its_type_then_goes_too() {
    let mut engine = micro(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [19]})),
        refused(Code::TypeInUse, &[20])
    );

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [20]})).unwrap();

    assert_eq!(answer.deleted, [Id(20)]);
    assert_eq!(read(&engine, 15)["kind"], json!("module"));

    // Bare again, 15 may be wired.
    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();
    apply(&mut engine, &json!({"op": "delete", "ids": [19]})).unwrap();
}

#[test]
fn a_module_deleted_takes_its_micro_inverter_in_the_same_step() {
    let mut engine = micro(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [16]})).unwrap();

    assert_eq!(answer.deleted, [Id(16), Id(20)]);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 20)["modules"], json!([15, 16]));
}

#[test]
fn a_field_resized_past_a_module_takes_its_micro_inverter() {
    let mut engine = micro(1);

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
fn a_ray_on_a_module_names_its_micro_inverter_beside_its_field() {
    let mut engine = micro(1);
    // Straight down onto module 15.
    let ray = Ray {
        origin: [2.0, 20.0, 6.5],
        direction: [0.0, -1.0, 0.0],
    };

    assert_eq!(engine.pick(&ray).unwrap().unwrap().micro_inverter, None);

    apply(&mut engine, &attach(&[15], 19)).unwrap();

    let hit = engine.pick(&ray).unwrap().unwrap();

    assert_eq!(
        (
            hit.id,
            hit.kind,
            hit.field,
            hit.micro_inverter,
            hit.optimizer
        ),
        (Id(15), Struck::Module, Some(Id(14)), Some(Id(20)), None)
    );
}

#[test]
fn a_micro_inverter_takes_another_type_serving_as_many_modules_as_one_step() {
    let mut engine = micro(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();
    apply(&mut engine, &micro_inverter_type("Q", 2)).unwrap();
    apply(&mut engine, &micro_inverter_type("R", 1)).unwrap();
    apply(&mut engine, &set(20, "microInverterType", &json!(21))).unwrap();

    assert_eq!(read(&engine, 20)["type"], json!(21));
    assert_eq!(
        apply(&mut engine, &set(20, "microInverterType", &json!(22))),
        refused(Code::ModulesLeftOver, &[20])
    );
    assert_eq!(
        apply(&mut engine, &set(20, "microInverterType", &json!(13))),
        refused(Code::WrongKind, &[13])
    );
    assert_eq!(
        apply(&mut engine, &set(15, "microInverterType", &json!(21))),
        refused(Code::WrongKind, &[15])
    );
    // The two kinds' types are not each other's.
    assert_eq!(
        apply(&mut engine, &set(20, "optimizerType", &json!(21))),
        refused(Code::WrongKind, &[20])
    );

    engine.undo().unwrap();

    assert_eq!(read(&engine, 20)["type"], json!(19));
}

/// `engine` saved, `from` replaced by `to`, as another build might have written it.
fn edited(engine: &Engine, from: &str, to: &str) -> String {
    let saved = engine.save().unwrap();

    assert!(saved.contains(from), "{saved}");

    saved.replace(from, to)
}

#[test]
fn loading_refuses_what_attach_could_not_have_made() {
    let mut engine = micro(1);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    let typeless = edited(
        &engine,
        r#""type":19,"modules":[15]"#,
        r#""type":5,"modules":[15]"#,
    );
    let twice = edited(&engine, r#""modules":[16]"#, r#""modules":[15]"#);
    let unplaced = edited(&engine, r#""modules":[16]"#, r#""modules":[17,16]"#);
    let unprinted = edited(&engine, r#""efficiency":96.5"#, r#""efficiency":0.0"#);

    assert_eq!(
        Engine::default().load(&typeless).unwrap_err().code,
        Code::UnknownId
    );
    assert_eq!(
        Engine::default().load(&twice).unwrap_err().code,
        Code::DuplicateId
    );
    assert_eq!(
        Engine::default().load(&unplaced).unwrap_err().code,
        Code::MalformedDocument
    );
    assert_eq!(
        Engine::default().load(&unprinted).unwrap_err().code,
        Code::InvalidNumber
    );
}

#[test]
fn loading_refuses_a_micro_inverters_module_in_a_string_and_one_under_two_kinds() {
    let mut engine = micro(1);

    apply(&mut engine, &attach(&[15], 19)).unwrap();
    apply(&mut engine, &wire(&[16], &json!(18))).unwrap();

    let wired = edited(&engine, r#""modules":[15]"#, r#""modules":[16]"#);

    assert_eq!(
        Engine::default().load(&wired).unwrap_err().code,
        Code::MalformedDocument
    );

    apply(&mut engine, &optimizer_type("P", 1)).unwrap();
    apply(&mut engine, &attach(&[17], 21)).unwrap();

    let both = edited(
        &engine,
        r#""type":21,"modules":[17]"#,
        r#""type":21,"modules":[15]"#,
    );

    assert_eq!(
        Engine::default().load(&both).unwrap_err().code,
        Code::DuplicateId
    );
}
