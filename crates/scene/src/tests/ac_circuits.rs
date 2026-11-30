//! AC circuits (ADR 34): a name and its micro-inverters in order, naming no device; `wire` puts
//! micro-inverters into one as it puts modules into a string.
//!
//! On `wired`, field 14 holds modules 15, 16 and 17 in a row on face 11, string 18 is "Süd",
//! micro-inverter type 19 serves one module, and micro-inverters 20, 21 and 22 are on modules 15,
//! 16 and 17; the first AC circuit added is 23.

use serde_json::{Value, json};

use super::micro_inverters::micro_type;
use super::openings::{apply, read, refused};
use super::optimizers::attach;
use super::strings::set;
use super::wiring::{laid, unwire, wire};
use crate::{Code, Engine, Id, Kind, Ray};

fn circuit(name: &str) -> Value {
    json!({"op": "addAcCircuit", "name": name})
}

/// `laid` with a micro-inverter on each of its modules.
fn wired() -> Engine {
    let mut engine = laid();

    apply(&mut engine, &micro_type("M", 1)).unwrap();
    apply(&mut engine, &attach(&[15, 16, 17], 19)).unwrap();

    engine
}

/// `wired` with AC circuit 23, "Garage".
fn garage() -> Engine {
    let mut engine = wired();

    apply(&mut engine, &circuit("Garage")).unwrap();

    engine
}

#[test]
fn an_ac_circuit_added_is_a_name_listed_read_saved_and_undone_as_one_step() {
    let mut engine = wired();
    let answer = apply(&mut engine, &circuit("Garage")).unwrap();

    assert_eq!(answer.created, [Id(23)]);
    assert_eq!(
        read(&engine, 23),
        json!({"kind": "acCircuit", "name": "Garage", "microInverters": []})
    );

    let listed = engine.elements().into_iter().find(|one| one.id == Id(23));

    assert_eq!(
        listed.map(|one| (one.kind, one.name, one.building)),
        Some((Kind::AcCircuit, Some("Garage".into()), Id(23)))
    );
    super::reloads(&engine);

    engine.undo().unwrap();

    assert!(engine.read(&[Id(23)]).is_err());
    assert_eq!(
        apply(&mut engine, &circuit("")),
        refused(Code::InvalidName, &[])
    );
}

#[test]
fn an_ac_circuit_is_renamed_by_set_as_one_step_never_to_no_name() {
    let mut engine = garage();

    apply(&mut engine, &set(23, "name", &json!("Carport"))).unwrap();

    assert_eq!(read(&engine, 23)["name"], json!("Carport"));
    assert_eq!(
        apply(&mut engine, &set(23, "name", &json!(null))),
        refused(Code::InvalidName, &[23])
    );
    // A circuit names no device.
    assert_eq!(
        apply(&mut engine, &set(23, "device", &json!(1))),
        refused(Code::WrongKind, &[23])
    );

    engine.undo().unwrap();

    assert_eq!(read(&engine, 23)["name"], json!("Garage"));
}

#[test]
fn micro_inverters_wired_take_the_places_after_the_circuits_last_in_the_order_given() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[21], &json!(23))).unwrap();

    apply(&mut engine, &wire(&[22, 20, 22], &json!(23))).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([21, 22, 20]));
    assert_eq!(read(&engine, 20)["acCircuit"], json!(23));
    super::reloads(&engine);

    // One already in it moves to its end.
    apply(&mut engine, &wire(&[21], &json!(23))).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([22, 20, 21]));

    engine.undo().unwrap();
    engine.undo().unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([21]));
    assert_eq!(read(&engine, 20).get("acCircuit"), None);
}

#[test]
fn micro_inverters_wired_into_a_new_circuit_make_one_which_the_answer_names_and_leave_their_old() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[20, 21], &json!(23))).unwrap();

    let answer = apply(&mut engine, &wire(&[21, 22], &json!("new"))).unwrap();

    assert_eq!(answer.created, [Id(24)]);
    assert_eq!(
        read(&engine, 24),
        json!({"kind": "acCircuit", "name": "AC 2", "microInverters": [21, 22]})
    );
    assert_eq!(read(&engine, 23)["microInverters"], json!([20]));
}

#[test]
fn micro_inverters_of_different_types_share_one_circuit() {
    let mut engine = garage();

    apply(&mut engine, &json!({"op": "delete", "ids": [22]})).unwrap();
    apply(&mut engine, &micro_type("N", 1)).unwrap();
    apply(&mut engine, &attach(&[17], 24)).unwrap();
    apply(&mut engine, &wire(&[20, 25], &json!(23))).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([20, 25]));
}

#[test]
fn a_call_mixing_modules_and_micro_inverters_or_the_wrong_wiring_is_refused() {
    let mut engine = garage();

    apply(&mut engine, &json!({"op": "delete", "ids": [22]})).unwrap();

    assert_eq!(
        apply(&mut engine, &wire(&[20, 17], &json!(23))),
        refused(Code::WrongKind, &[17])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[17, 20], &json!(18))),
        refused(Code::WrongKind, &[20])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[20], &json!(18))),
        refused(Code::WrongKind, &[18])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[17], &json!(23))),
        refused(Code::WrongKind, &[23])
    );
    assert_eq!(
        apply(&mut engine, &unwire(&[20, 17])),
        refused(Code::WrongKind, &[17])
    );
    assert_eq!(
        apply(&mut engine, &wire(&[20], &json!(99))),
        refused(Code::UnknownId, &[99])
    );
}

#[test]
fn micro_inverters_unwired_leave_their_circuit_which_closes_up_as_one_step() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[20, 21, 22], &json!(23))).unwrap();
    apply(&mut engine, &unwire(&[21])).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([20, 22]));
    assert_eq!(read(&engine, 21).get("acCircuit"), None);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([20, 21, 22]));
}

#[test]
fn an_ac_circuit_deleted_unwires_its_micro_inverters_as_one_step() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[20, 21], &json!(23))).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [23]})).unwrap();

    assert_eq!(answer.deleted, [Id(23)]);
    assert_eq!(read(&engine, 20).get("acCircuit"), None);
    assert_eq!(read(&engine, 20)["kind"], json!("microInverter"));

    engine.undo().unwrap();

    assert_eq!(read(&engine, 21)["acCircuit"], json!(23));
}

#[test]
fn a_micro_inverter_removed_leaves_its_circuit_which_closes_up() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[20, 21, 22], &json!(23))).unwrap();
    apply(&mut engine, &json!({"op": "delete", "ids": [21]})).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([20, 22]));

    // A module deleted takes its micro-inverter, and so its place in the circuit.
    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([22]));

    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "field", "id": 14, "side": "right", "value": -1.1}),
    )
    .unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([]));
    super::reloads(&engine);

    engine.undo().unwrap();
    engine.undo().unwrap();

    assert_eq!(read(&engine, 23)["microInverters"], json!([20, 22]));
}

#[test]
fn a_ray_on_a_module_names_its_micro_inverters_circuit() {
    let mut engine = garage();
    // Straight down onto module 15.
    let ray = Ray {
        origin: [2.0, 20.0, 6.5],
        direction: [0.0, -1.0, 0.0],
    };

    assert_eq!(engine.pick(&ray).unwrap().unwrap().ac_circuit, None);

    apply(&mut engine, &wire(&[20], &json!(23))).unwrap();

    let hit = engine.pick(&ray).unwrap().unwrap();

    assert_eq!(
        (hit.id, hit.micro_inverter, hit.ac_circuit),
        (Id(15), Some(Id(20)), Some(Id(23)))
    );
}

/// `engine` saved, `from` replaced by `to`, as another build might have written it.
fn edited(engine: &Engine, from: &str, to: &str) -> String {
    let saved = engine.save().unwrap();

    assert!(saved.contains(from), "{saved}");

    saved.replace(from, to)
}

#[test]
fn loading_refuses_a_micro_inverter_on_two_circuits_or_one_the_document_lacks() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[20], &json!(23))).unwrap();
    apply(&mut engine, &wire(&[21], &json!("new"))).unwrap();

    let twice = edited(
        &engine,
        r#""microInverters":[21]"#,
        r#""microInverters":[20]"#,
    );
    let again = edited(
        &engine,
        r#""microInverters":[21]"#,
        r#""microInverters":[21,21]"#,
    );
    let unknown = edited(
        &engine,
        r#""microInverters":[21]"#,
        r#""microInverters":[16]"#,
    );
    let unnamed = edited(&engine, r#""name":"Garage""#, r#""name":"""#);

    assert_eq!(
        Engine::default().load(&twice).unwrap_err().code,
        Code::DuplicateId
    );
    assert_eq!(
        Engine::default().load(&again).unwrap_err().code,
        Code::DuplicateId
    );
    assert_eq!(
        Engine::default().load(&unknown).unwrap_err().code,
        Code::UnknownId
    );
    assert_eq!(
        Engine::default().load(&unnamed).unwrap_err().code,
        Code::InvalidName
    );
}

#[test]
fn a_module_reads_its_micro_inverter_and_the_answer_that_attaches_it_carries_it() {
    let mut engine = laid();

    apply(&mut engine, &micro_type("M", 1)).unwrap();

    let answer = apply(&mut engine, &attach(&[15], 19)).unwrap();

    assert_eq!(read(&engine, 15)["microInverter"], json!(20));
    // So a host labels the module with its micro-inverter's circuit at once.
    assert_eq!(json!(answer.changed.derived[&Id(15)]), read(&engine, 15));

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [20]})).unwrap();

    assert_eq!(read(&engine, 15).get("microInverter"), None);
    assert_eq!(json!(answer.changed.derived[&Id(15)]), read(&engine, 15));
}
