//! AC circuits (ADR 34): a name and its micro-inverters in order, naming no device; `wire` puts
//! micro-inverters into one as it puts modules into a string.
//!
//! On `wired`, field 14 holds modules 15, 16 and 17 in a row on face 11, string 18 is "Süd",
//! micro-inverter type 19 serves one module, and micro-inverters 20, 21 and 22 are on modules 15,
//! 16 and 17; the first AC circuit added is 23.

use serde_json::{Value, json};

use super::micro_inverters::micro_inverter_type;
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

    apply(&mut engine, &micro_inverter_type("M", 1)).unwrap();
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
    apply(&mut engine, &micro_inverter_type("N", 1)).unwrap();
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

    apply(&mut engine, &micro_inverter_type("M", 1)).unwrap();

    let answer = apply(&mut engine, &attach(&[15], 19)).unwrap();

    assert_eq!(read(&engine, 15)["microInverter"], json!(20));
    // So a host labels the module with its micro-inverter's circuit at once.
    assert_eq!(json!(answer.changed.derived[&Id(15)]), read(&engine, 15));

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [20]})).unwrap();

    assert_eq!(read(&engine, 15).get("microInverter"), None);
    assert_eq!(json!(answer.changed.derived[&Id(15)]), read(&engine, 15));
}

/// The plant's modules stand in their field's order, 15, 16, 17, and its micro-inverters in id
/// order, 20, 21, 22.
#[test]
fn the_plant_holds_each_micro_inverter_and_circuit_and_answers_their_ac_power() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[22, 20], &json!(23))).unwrap();

    let plant = engine.plant();
    let micro: Vec<(f64, Vec<usize>)> = plant
        .micro_inverters
        .iter()
        .map(|held| (held.kind.ac_rating, held.modules.clone()))
        .collect();
    let circuits: Vec<Vec<usize>> = plant
        .ac_circuits
        .iter()
        .map(|held| held.micro_inverters.clone())
        .collect();

    assert_eq!(
        micro,
        [(800.0, vec![0]), (800.0, vec![1]), (800.0, vec![2])]
    );
    assert_eq!(circuits, [vec![2, 0]]);

    let berlin = sunreye_pv::Location {
        latitude: 52.52,
        longitude: 13.38,
    };
    // 11:00 UTC on 2026-12-21.
    let noon = sunreye_pv::clear_weather(1_797_850_800, berlin);
    let found = sunreye_pv::Plan::compile(&plant).at(berlin, &noon, None);

    let [first, unwired, last] = &found.micro_inverters[..] else {
        panic!("{found:?}");
    };
    assert!(first.ac > 50.0 && last.ac > 50.0, "{found:?}");
    assert_eq!(unwired.ac, 0.0);
    assert!((found.ac_circuits[0] - first.ac - last.ac).abs() < 1e-9);
}

/// A check as its code, its ids, its figure and its limit.
type Told = (Code, Vec<u64>, Option<f64>, Option<f64>);

/// The micro-inverters' and the circuits' checks.
fn circuit_checks(engine: &Engine) -> Vec<Told> {
    let codes = [
        Code::MicroInverterOverInputVoltage,
        Code::MicroInverterOverInputCurrent,
        Code::MicroInverterUnderStartVoltage,
        Code::MicroInverterUnderWindow,
        Code::MicroInverterOverWindow,
        Code::MicroInverterOnNoCircuit,
        Code::OverCircuitCount,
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

/// The AIKO 440 W's 13.92 A short-circuit current is over the type's 13 A: each micro-inverter
/// is warned of, beside its circuit where it is on one.
#[test]
fn the_check_warns_of_a_micro_inverters_modules_beside_its_circuit_and_of_one_on_none() {
    let mut engine = garage();

    apply(&mut engine, &wire(&[21], &json!(23))).unwrap();

    let found = circuit_checks(&engine);
    let current = |ids: Vec<u64>| {
        (
            Code::MicroInverterOverInputCurrent,
            ids,
            Some(13.92),
            Some(13.0),
        )
    };
    let none = |id: u64| (Code::MicroInverterOnNoCircuit, vec![id], None, None);

    assert_eq!(
        found,
        [
            current(vec![20]),
            none(20),
            current(vec![23, 21]),
            current(vec![22]),
            none(22),
        ]
    );
    assert!(engine.check().iter().all(|found| found.device.is_none()));
}

/// `laid` with micro-inverters of a type that may be two to a circuit and takes 14 A, on its
/// three modules, the first `count` of them on circuit 23.
fn counted(count: usize) -> Engine {
    let mut engine = laid();
    let mut sent = micro_inverter_type("M", 1);

    sent["type"]["maxOnCircuit"] = json!(2);
    sent["type"]["inputs"][0]["maxCurrent"] = json!(14.0);
    apply(&mut engine, &sent).unwrap();
    apply(&mut engine, &attach(&[15, 16, 17], 19)).unwrap();
    apply(&mut engine, &circuit("Garage")).unwrap();
    apply(&mut engine, &wire(&[20, 21, 22][..count], &json!(23))).unwrap();

    engine
}

#[test]
fn a_circuit_holding_more_than_its_micro_inverters_allow_is_warned_of_just_past_it() {
    assert_eq!(
        circuit_checks(&counted(3)),
        [(Code::OverCircuitCount, vec![23], Some(3.0), Some(2.0))]
    );
    assert_eq!(
        circuit_checks(&counted(2)),
        [(Code::MicroInverterOnNoCircuit, vec![22], None, None)]
    );
}

/// A micro-inverter type serving one module whose input is `input`.
fn micro_of(input: &Value) -> Value {
    let mut sent = micro_inverter_type("M", 1);

    sent["type"]["inputs"] = json!([input]);

    sent
}

/// The AIKO 440 W: 40.82 V open, 34.38 V at its peak, −0.22 %/K: 43.96314 V open at −10 °C,
/// 37.02726 V at its peak there and 30.97638 V at a 70 °C cell. Micro-inverter 21, of type 19,
/// takes a window of 31 to 37 V and 43.9 V at most; 22, of type 20, starts at 44 V.
#[test]
fn the_check_tells_a_micro_inverters_voltage_start_and_window_with_their_figures() {
    let mut engine = laid();
    let narrow = json!({
        "mpptMinVoltage": 31.0, "mpptMaxVoltage": 37.0, "startVoltage": 22.0,
        "maxVoltage": 43.9, "maxCurrent": 14.0
    });
    let late = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 44.0,
        "maxVoltage": 65.0, "maxCurrent": 14.0
    });

    apply(&mut engine, &micro_of(&narrow)).unwrap();
    apply(&mut engine, &micro_of(&late)).unwrap();
    apply(&mut engine, &attach(&[15], 19)).unwrap();
    apply(&mut engine, &attach(&[16], 20)).unwrap();

    let found: Vec<Told> = circuit_checks(&engine)
        .into_iter()
        .filter(|(code, ..)| *code != Code::MicroInverterOnNoCircuit)
        .collect();
    let expected = [
        (Code::MicroInverterOverInputVoltage, 21, 43.963_14, 43.9),
        (Code::MicroInverterUnderWindow, 21, 30.976_38, 31.0),
        (Code::MicroInverterOverWindow, 21, 37.027_26, 37.0),
        (Code::MicroInverterUnderStartVoltage, 22, 43.963_14, 44.0),
    ];

    assert_eq!(found.len(), expected.len(), "{found:?}");
    for ((code, ids, figure, limit), (want, id, volts, at)) in found.into_iter().zip(expected) {
        assert_eq!((code, ids, limit), (want, vec![id], Some(at)));
        assert!(
            (figure.unwrap() - volts).abs() < 1e-9,
            "{code:?}: {figure:?}"
        );
    }
}
