//! The kinds of equipment object beside the inverter (ADR 34, 35, #978): a battery, a meter and a
//! wallbox hang on a wall by the inverter's rule, each at its own usual size and drawn apart.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its eaves 3 m and its ridge 7 m
//! high; its wall line starts with the west wall, edge 7, along x = 0 from z = 0.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::pick::ray;
use super::placed;
use crate::{Code, Engine, Finish, Id, ReadyRoof};

/// An object of `kind` for `device` in the first free place on a wall of building 1.
fn equipment(kind: &str, device: u32) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": kind, "device": device},
        "place": {"on": 1},
    })
}

/// Its size and what its mesh is drawn as, run by run.
fn look(engine: &mut Engine, kind: &str, device: u32) -> (Value, Vec<Finish>) {
    let answer = apply(engine, &equipment(kind, device)).unwrap();
    let id = answer.created[0];
    let derived = json!(answer.changed.derived[&id]);
    let finishes = answer.changed.meshes[&id]
        .finishes
        .iter()
        .map(|run| run.finish)
        .collect();

    (
        json!([
            derived["equipment"],
            derived["width"],
            derived["height"],
            derived["depth"]
        ]),
        finishes,
    )
}

#[test]
fn a_battery_a_meter_and_a_wallbox_hang_at_their_usual_sizes_each_drawn_apart() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let looks = [
        look(&mut engine, "inverter", 1),
        look(&mut engine, "battery", 2),
        look(&mut engine, "meter", 3),
        look(&mut engine, "wallbox", 4),
    ];

    assert_eq!(
        looks
            .iter()
            .map(|(size, _)| size.clone())
            .collect::<Vec<_>>(),
        [
            json!(["inverter", 0.5, 0.7, 0.2]),
            json!(["battery", 0.6, 1.0, 0.25]),
            json!(["meter", 0.3, 0.45, 0.15]),
            json!(["wallbox", 0.3, 0.4, 0.15]),
        ]
    );
    assert_eq!(
        looks.map(|(_, finishes)| finishes),
        [
            vec![Finish::Leaf],
            vec![Finish::Frame],
            vec![Finish::Leaf, Finish::Glass],
            vec![Finish::Frame, Finish::Glass],
        ]
    );
    // Each by the inverter's rule: its middle 1.5 m up.
    let battery = read(&engine, 14);

    assert!(
        (battery["at"][1].as_f64().unwrap() - 1.0).abs() < 1e-9,
        "{battery}"
    );
}

#[test]
fn a_hybrid_s_device_takes_an_inverter_and_a_battery_and_a_second_of_either_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &equipment("inverter", 7)).unwrap();
    apply(&mut engine, &equipment("battery", 7)).unwrap();

    assert_eq!(
        apply(&mut engine, &equipment("battery", 7)),
        refused(Code::DevicePlaced, &[14])
    );
    assert_eq!(
        apply(&mut engine, &equipment("inverter", 7)),
        refused(Code::DevicePlaced, &[13])
    );
}

#[test]
fn each_kind_is_struck_and_listed_by_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for (device, kind) in [(2, "battery"), (3, "meter"), (4, "wallbox")] {
        apply(&mut engine, &equipment(kind, device)).unwrap();
    }

    // The battery hangs 0.5 m to 1.1 m along the west wall, 1 m to 2 m up, 10 to 35 cm out.
    let hit = engine
        .pick(&ray([-5.0, 1.5, 0.8], [1.0, 0.0, 0.0]))
        .unwrap()
        .unwrap();
    let listed: Vec<Value> = engine
        .elements()
        .into_iter()
        .filter(|element| [13, 14, 15].contains(&element.id.0))
        .map(|element| json!([element.kind, element.device]))
        .collect();

    assert_eq!((json!(hit.kind), hit.id), (json!("battery"), Id(13)));
    assert_eq!(
        listed,
        [
            json!(["battery", 2]),
            json!(["meter", 3]),
            json!(["wallbox", 4])
        ]
    );
}

#[test]
fn a_document_with_one_of_each_kind_saves_and_loads() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for (device, kind) in [
        (1, "inverter"),
        (1, "battery"),
        (3, "meter"),
        (4, "wallbox"),
    ] {
        apply(&mut engine, &equipment(kind, device)).unwrap();
    }

    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""equipment":"wallbox","device":4"#)
    );
    super::reloads(&engine);
}

#[test]
fn a_wallbox_and_a_car_place_may_name_one_loadpoint_and_neither_changes_the_other() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let parked = super::car_places::car_place([20.0, 20.0], &json!({"device": 11}));

    apply(&mut engine, &parked).unwrap();
    let place = read(&engine, 13);

    apply(&mut engine, &equipment("wallbox", 11)).unwrap();
    assert_eq!(read(&engine, 13), place);
    apply(&mut engine, &json!({"op": "delete", "ids": [14]})).unwrap();
    assert_eq!(read(&engine, 13), place);
}
