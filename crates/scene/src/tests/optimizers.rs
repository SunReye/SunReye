//! Optimizers (ADR 34): a type in the document by value, attached to one, two or four modules as
//! it serves, each its own id, riding on its modules through wiring and deletion.
//!
//! On `wiring::laid`, field 14 holds modules 15, 16 and 17 in a row on face 11, of module type
//! 13, and string 18 is "Süd"; the first optimizer type added is 19.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::strings::set;
use super::wiring::{laid, unwire, wire};
use crate::{Code, Engine, Id, Kind, Ray, Struck};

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

    // Possible, but no datasheet prints it: a fraction typed for %, as the catalogue refuses.
    let mut sent = optimizer_type("P1", 1);

    sent["type"]["efficiency"] = json!(0.988);

    assert_eq!(apply(&mut engine, &sent), refused(Code::InvalidNumber, &[]));
}

#[test]
fn attach_groups_the_modules_in_the_order_given_into_optimizers_each_its_own_id_as_one_step() {
    let mut engine = optimized(1);
    let answer = apply(&mut engine, &attach(&[17, 15], 19)).unwrap();

    assert_eq!(answer.created, [Id(20), Id(21)]);
    assert_eq!(
        read(&engine, 20),
        json!({"kind": "optimizer", "type": 19, "modules": [17]})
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

#[test]
fn a_ray_on_a_module_names_its_optimizer_beside_its_field() {
    let mut engine = optimized(1);
    // Straight down onto module 15.
    let ray = Ray {
        origin: [2.0, 20.0, 6.5],
        direction: [0.0, -1.0, 0.0],
    };

    assert_eq!(engine.pick(&ray).unwrap().unwrap().optimizer, None);

    apply(&mut engine, &attach(&[15], 19)).unwrap();

    let hit = engine.pick(&ray).unwrap().unwrap();

    assert_eq!(
        (hit.id, hit.kind, hit.field, hit.optimizer),
        (Id(15), Struck::Module, Some(Id(14)), Some(Id(20)))
    );
}

#[test]
fn an_optimizer_takes_another_type_serving_as_many_modules_as_one_step() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();
    apply(&mut engine, &optimizer_type("Q", 2)).unwrap();
    apply(&mut engine, &optimizer_type("R", 1)).unwrap();
    apply(&mut engine, &set(20, "optimizerType", &json!(21))).unwrap();

    assert_eq!(read(&engine, 20)["type"], json!(21));
    assert_eq!(
        apply(&mut engine, &set(20, "optimizerType", &json!(22))),
        refused(Code::ModulesLeftOver, &[20])
    );
    assert_eq!(
        apply(&mut engine, &set(20, "optimizerType", &json!(13))),
        refused(Code::WrongKind, &[13])
    );
    assert_eq!(
        apply(&mut engine, &set(15, "optimizerType", &json!(21))),
        refused(Code::WrongKind, &[15])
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
fn loading_refuses_an_optimizer_of_a_type_the_document_lacks_or_serving_a_module_twice() {
    let mut engine = optimized(1);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    let typeless = edited(
        &engine,
        r#""type":19,"modules":[15]"#,
        r#""type":5,"modules":[15]"#,
    );
    let twice = edited(&engine, r#""modules":[16]"#, r#""modules":[15]"#);
    let unplaced = edited(&engine, r#""modules":[16]"#, r#""modules":[17,16]"#);
    let unprinted = edited(&engine, r#""efficiency":98.8"#, r#""efficiency":0.0"#);

    assert_eq!(
        Engine::default().load(&typeless).unwrap_err().code,
        Code::UnknownId
    );
    assert_eq!(
        Engine::default().load(&twice).unwrap_err().code,
        Code::DuplicateId
    );
    // Not as many as its type serves.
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
fn loading_refuses_an_optimizers_modules_in_two_strings() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();
    apply(&mut engine, &wire(&[15], &json!(18))).unwrap();

    let split = edited(
        &engine,
        r#""moduleType":13,"modules":[15,16]"#,
        r#""moduleType":13,"modules":[15]"#,
    );

    assert_eq!(
        Engine::default().load(&split).unwrap_err().code,
        Code::MalformedDocument
    );
}

/// `laid` with modules 15 and 16 under optimizer 20 of a type serving two in series, taking at
/// most `volts`, `amperes` and `watts`.
fn limited(volts: f64, amperes: f64, watts: f64) -> Engine {
    let mut engine = laid();
    let mut sent = optimizer_type("P", 2);

    sent["type"]["maxInputVoltage"] = json!(volts);
    sent["type"]["maxInputCurrent"] = json!(amperes);
    sent["type"]["maxInputPower"] = json!(watts);
    apply(&mut engine, &sent).unwrap();
    apply(&mut engine, &attach(&[15, 16], 19)).unwrap();

    engine
}

/// A check as its code, its ids, its figure and its limit.
type Told = (Code, Vec<u64>, Option<f64>, Option<f64>);

/// The optimizers' checks.
fn optimizer_checks(engine: &Engine) -> Vec<Told> {
    let codes = [
        Code::OptimizerOverInputVoltage,
        Code::OptimizerOverInputCurrent,
        Code::OptimizerOverInputPower,
    ];

    engine
        .check()
        .into_iter()
        .filter(|found| codes.contains(&found.code))
        .map(|found| {
            let ids = found.ids.iter().map(|id| id.0).collect();

            (found.code, ids, found.figure, found.limit)
        })
        .collect()
}

/// Two AIKO 440 W in series: 2 × 40.82 V × 1.077 = 87.92628 V open at −10 °C, 13.92 A short,
/// 2 × 34.38 V × 12.8 A = 880.128 W at their peak.
#[test]
fn the_check_warns_of_an_optimizers_modules_over_its_input_limits_beside_their_string() {
    let mut over = limited(87.9, 13.9, 880.1);
    let mut inside = limited(87.93, 13.92, 880.13);

    for engine in [&mut over, &mut inside] {
        apply(engine, &wire(&[15], &json!(18))).unwrap();
    }

    let found = optimizer_checks(&over);
    let figures: Vec<f64> = found.iter().filter_map(|told| told.2).collect();

    assert_eq!(
        found
            .iter()
            .map(|(code, ids, _, limit)| (*code, ids.clone(), *limit))
            .collect::<Vec<_>>(),
        [
            (Code::OptimizerOverInputVoltage, vec![18, 20], Some(87.9)),
            (Code::OptimizerOverInputCurrent, vec![18, 20], Some(13.9)),
            (Code::OptimizerOverInputPower, vec![18, 20], Some(880.1)),
        ]
    );
    for (figure, expected) in figures.iter().zip([87.92628, 13.92, 880.128]) {
        assert!((figure - expected).abs() < 1e-9, "{figure} for {expected}");
    }
    assert_eq!(optimizer_checks(&inside), []);
}

#[test]
fn an_optimizer_on_modules_in_no_string_is_warned_of_by_itself() {
    let engine = limited(87.9, 15.0, 2000.0);

    assert_eq!(
        optimizer_checks(&engine)
            .into_iter()
            .map(|(code, ids, ..)| (code, ids))
            .collect::<Vec<_>>(),
        [(Code::OptimizerOverInputVoltage, vec![20])]
    );
}

#[test]
fn the_core_reads_a_wired_strings_optimized_count_and_its_first_optimized_modules_type() {
    let mut engine = optimized(1);

    apply(&mut engine, &optimizer_type("Q", 1)).unwrap();
    apply(&mut engine, &attach(&[16], 19)).unwrap();
    apply(&mut engine, &attach(&[17], 20)).unwrap();
    apply(&mut engine, &wire(&[17, 15, 16], &json!(18))).unwrap();

    let read = json!(engine.strings());

    assert_eq!(read[0]["optimized"], json!(2));
    assert_eq!(read[0]["optimizerType"], optimizer_datasheet("Q", 1));
}

#[test]
fn the_plant_holds_each_optimizer_with_its_type_and_its_modules_places() {
    let mut engine = optimized(2);

    apply(&mut engine, &attach(&[17, 16], 19)).unwrap();

    let plant = engine.plant();
    let found: Vec<(f64, Vec<usize>)> = plant
        .optimizers
        .iter()
        .map(|held| (held.kind.efficiency, held.modules.clone()))
        .collect();

    // The plant's modules stand in their field's order: 15, 16, 17.
    assert_eq!(found, [(98.8, vec![2, 1])]);
}

/// A string without placed modules keeps the optimized count the core stored with it: the
/// document holds no optimizer for it, and `set` takes none (ADR 34).
#[test]
fn set_takes_no_optimizer_for_a_string() {
    let mut engine = optimized(1);

    assert_eq!(
        apply(&mut engine, &set(18, "optimizerType", &json!(19))),
        refused(Code::WrongKind, &[18])
    );
}
