//! A rack field on the ground (ADR 35 *Racks*, #990): the usual recipe inside an outline of its
//! own, beside the other ground items, with no setback. Its modules read, draw, pick, wire, save
//! and load as a roof rack's.
//!
//! On `racks::flat`, the Flachdach reaches 10 m east and 8 m south of the origin, module type 12
//! is 1.134 m by 1.757 m, and a ground rack at [20, 4] is the usual 4.6 m by 4.31 m: rack 13 with
//! modules 14 to 17 in its front row and 18 to 21 behind it. Its rows face south.

use serde_json::{Value, json};

use super::openings::{apply, read};
use super::racks::flat;
use super::roof_chimneys::micro;
use crate::{Engine, Id, Kind};

/// A rack field of the usual recipe on the ground, its middle at `at`.
fn ground(at: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": "rackField"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({"op": "add", "object": object, "place": {"ground": at}})
}

/// The Flachdach with a rack field on the ground at [20, 4].
fn standing() -> Engine {
    let mut engine = flat();

    apply(&mut engine, &ground([20.0, 4.0], &json!({}))).unwrap();

    engine
}

#[test]
fn a_rack_field_stands_on_the_ground_by_the_usual_recipe_and_reads_without_a_face() {
    let mut engine = flat();
    let answer = apply(&mut engine, &ground([20.0, 4.0], &json!({}))).unwrap();
    let ids: Vec<Id> = (13..=21).map(Id).collect();

    assert_eq!((&answer.created, &answer.deleted), (&ids, &vec![]));
    assert_eq!(
        micro(&read(&engine, 13)),
        json!({
            "kind": "rackField", "centre": [20.0, 4.0],
            "width": 4.6, "length": 4.31, "turn": 0.0, "moduleType": 12, "tilt": 15.0,
            "spacing": 2.61, "orientation": "portrait", "backToBack": false,
            "modules": [[14, 15, 16, 17], [18, 19, 20, 21]],
            "azimuth": 0.0,
            "footing": [[17.7, 0.0, 6.155], [22.3, 0.0, 6.155], [22.3, 0.0, 1.845], [17.7, 0.0, 1.845]],
            "needsNewPlace": false
        })
    );
}

#[test]
fn a_ground_racks_modules_stand_tilted_on_the_ground_in_their_row_and_column() {
    let engine = standing();
    let module = |id| {
        let read = micro(&read(&engine, id));

        json!([
            read["field"],
            read["corner"],
            read["across"],
            read["up"],
            read["needsNewPlace"]
        ])
    };
    let up = json!([0.0, 0.454_745, -1.697_132]);

    assert_eq!(
        module(15),
        json!([13, [18.854, 0.02, 6.155], [1.134, 0.0, 0.0], up, false])
    );
    assert_eq!(
        module(18),
        json!([13, [17.7, 0.02, 3.545], [1.134, 0.0, 0.0], up, false])
    );
}

#[test]
fn a_ground_rack_and_its_modules_are_listed_planted_saved_and_loaded() {
    let engine = standing();
    let elements = engine.elements();
    let own = elements.iter().find(|one| one.id == Id(13)).unwrap();
    let modules = elements.iter().filter(|one| one.kind == Kind::Module);

    assert_eq!((own.kind, own.part), (Kind::RackField, None));
    assert_eq!(modules.clone().count(), 8);
    assert!(modules.into_iter().all(|one| one.field == Some(Id(13))));

    let plant = engine.plant();

    assert_eq!(plant.modules.len(), 8);
    assert!(plant.modules.iter().all(|module| {
        (module.plane.tilt - 15.0).abs() < 1e-9 && module.plane.azimuth.abs() < 1e-9
    }));
    super::reloads(&engine);

    let saved = engine.save().unwrap();

    assert!(
        saved.contains(concat!(
            r#"{"kind":"rackField","id":13,"centre":[20.0,4.0],"rack":{"width":4.6,"#,
            r#""length":4.31,"moduleType":12,"tilt":15.0,"spacing":2.61,"#,
            r#""modules":[[14,15,16,17],[18,19,20,21]]}}"#
        )),
        "{saved}"
    );
}
