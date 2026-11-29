//! Car places (ADR 35 *Car places*): a parking footprint with a device, a colour and a body,
//! added at a ground spot, read with where its car stands, drawn, struck, listed, saved, edited,
//! set and refused.

use serde_json::{Value, json};

use super::obstacles::saved;
use super::openings::{apply, read, refused};
use super::pick::down;
use super::{reloads, sorted};
use crate::{Code, Engine, Finish, Id, Struck};

/// A digest the core names an uploaded body by.
pub(super) const BODY: &str = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";

/// Adds a car place with its middle at `ground`, with the values `given` names and its kind's
/// usual ones for the rest.
pub(super) fn car_place(ground: [f64; 2], given: &Value) -> Value {
    let mut object = json!({"kind": "carPlace"});

    for (name, value) in given.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({"op": "add", "object": object, "place": {"ground": ground}})
}

#[test]
fn a_car_place_added_at_a_ground_spot_is_of_its_usual_size_with_its_middle_there() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &car_place([5.0, 5.0], &json!({}))).unwrap();
    let place = json!({"corner": [3.75, 2.5], "width": 2.5, "length": 5.0, "rotation": 0.0});

    assert_eq!(answer.created, [Id(1)]);
    assert_eq!(read(&engine, 1)["place"], place);
    assert_eq!(
        saved(&engine),
        json!([{"kind": "carPlace", "id": 1, "place": place}])
    );
    reloads(&engine);
}

#[test]
fn a_car_place_keeps_the_device_colour_and_body_given() {
    let mut engine = Engine::default();
    let given = json!({"width": 3.0, "length": 6.0, "device": 4, "colour": "#a1b2c3",
        "body": BODY});

    apply(&mut engine, &car_place([0.0, 0.0], &given)).unwrap();

    assert_eq!(
        saved(&engine)[0]["place"],
        json!({"corner": [-1.5, -3.0], "width": 3.0, "length": 6.0, "rotation": 0.0,
            "device": 4, "colour": "#a1b2c3", "body": BODY})
    );
    reloads(&engine);
}

#[test]
fn its_car_stands_at_its_centre_nose_along_its_minus_z_label_anchor_two_and_a_half_metres_up() {
    let mut engine = Engine::default();

    apply(&mut engine, &car_place([0.0, 0.0], &json!({}))).unwrap();

    assert_eq!(
        read(&engine, 1)["car"],
        json!({"at": [0.0, 0.0, 0.0], "forward": [0.0, -1.0], "label": [0.0, 2.5, 0.0]})
    );

    // Turned a quarter clockwise about its corner, its −z turns to +x.
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [-1.25, -2.5], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(
        read(&engine, 1)["car"],
        json!({"at": [-3.75, 0.0, -1.25], "forward": [1.0, 0.0], "label": [-3.75, 2.5, -1.25]})
    );
}

#[test]
fn a_car_place_without_a_positive_size_another_colour_or_a_body_no_digest_is_refused() {
    let mut engine = Engine::default();

    for (given, code) in [
        (json!({"width": 0.0}), Code::InvalidNumber),
        (json!({"length": -1.0}), Code::InvalidNumber),
        (json!({"colour": "red"}), Code::InvalidColour),
        (json!({"colour": "#12345"}), Code::InvalidColour),
        (json!({"body": "abc"}), Code::InvalidBody),
        (json!({"body": BODY.to_uppercase()}), Code::InvalidBody),
    ] {
        assert_eq!(
            apply(&mut engine, &car_place([0.0, 0.0], &given)),
            refused(code, &[]),
            "{given}"
        );
    }

    assert_eq!(saved(&engine), Value::Null);
}

#[test]
fn a_car_place_is_drawn_flat_over_the_ground_surfaces_struck_and_listed() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &super::ground_surfaces::surface([0.0, 0.0], &json!({})),
    )
    .unwrap();
    apply(&mut engine, &car_place([0.0, 0.0], &json!({}))).unwrap();

    let mesh = &engine.read(&[Id(2)]).unwrap().meshes[&Id(2)];

    assert_eq!(sorted(mesh).first(), Some(&[-1250, 20, -2500]));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Parking]
    );

    let hit = engine.pick(&down(0.0, 0.0)).unwrap().unwrap();

    assert_eq!((hit.id, hit.kind), (Id(2), Struck::CarPlace));
    assert_eq!(
        json!(engine.elements()),
        json!([
            {"id": 1, "kind": "groundSurface", "building": 1},
            {"id": 2, "kind": "carPlace", "building": 2},
        ])
    );
}

#[test]
fn a_car_place_is_sized_by_its_width_and_length_from_its_corner() {
    let mut engine = Engine::default();

    apply(&mut engine, &car_place([0.0, 0.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 1, "value": 3.0}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "length", "id": 1, "value": 6.0}),
    )
    .unwrap();

    assert_eq!(
        saved(&engine)[0]["place"],
        json!({"corner": [-1.25, -2.5], "width": 3.0, "length": 6.0, "rotation": 0.0})
    );

    for handle in ["depth", "height"] {
        assert_eq!(
            apply(
                &mut engine,
                &json!({"op": "resize", "handle": handle, "id": 1, "value": 1.0})
            ),
            refused(Code::WrongKind, &[1])
        );
    }
}

/// Sets `property` of `ids` to `value`.
fn set(ids: &[u64], property: &str, value: &Value) -> Value {
    json!({"op": "set", "ids": ids, "property": property, "value": value})
}

#[test]
fn a_car_places_device_colour_and_body_are_set_in_one_step_each() {
    let mut engine = Engine::default();

    apply(&mut engine, &car_place([0.0, 0.0], &json!({}))).unwrap();
    apply(&mut engine, &car_place([9.0, 0.0], &json!({}))).unwrap();

    apply(&mut engine, &set(&[1, 2], "device", &json!(7))).unwrap();
    apply(&mut engine, &set(&[1], "colour", &json!("#336699"))).unwrap();
    let answer = apply(&mut engine, &set(&[2], "body", &json!(BODY))).unwrap();

    assert_eq!(
        answer.changed.derived[&Id(2)],
        engine.read(&[Id(2)]).unwrap().derived[&Id(2)]
    );
    assert_eq!(saved(&engine)[0]["place"]["device"], json!(7));
    assert_eq!(saved(&engine)[0]["place"]["colour"], json!("#336699"));
    assert_eq!(saved(&engine)[1]["place"]["body"], json!(BODY));

    engine.undo().unwrap();

    assert_eq!(saved(&engine)[1]["place"].get("body"), None);
}

#[test]
fn a_car_place_takes_no_other_colour_no_body_that_is_no_digest_and_nothing_it_has_not() {
    let mut engine = Engine::default();

    apply(&mut engine, &car_place([0.0, 0.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &super::ground_surfaces::surface([9.0, 0.0], &json!({})),
    )
    .unwrap();

    assert_eq!(
        apply(&mut engine, &set(&[1], "colour", &json!("blue"))),
        refused(Code::InvalidColour, &[1])
    );
    assert_eq!(
        apply(&mut engine, &set(&[1], "body", &json!("cafe"))),
        refused(Code::InvalidBody, &[1])
    );
    assert_eq!(
        apply(&mut engine, &set(&[2], "device", &json!(3))),
        refused(Code::WrongKind, &[2])
    );
    assert_eq!(
        apply(&mut engine, &set(&[1], "name", &json!("Carport"))),
        refused(Code::WrongKind, &[1])
    );
}

#[test]
fn a_document_with_a_car_place_that_could_not_have_been_added_is_refused() {
    let mut engine = Engine::default();
    let document = |place: &Value| {
        json!({
            "version": 1, "nextId": 2,
            "scene": {"buildings": [], "ground": [{"kind": "carPlace", "id": 1, "place": place}]},
        })
        .to_string()
    };
    let place = |extra: Value| {
        let mut place = json!({"corner": [0.0, 0.0], "width": 2.5, "length": 5.0,
            "rotation": 0.0});

        for (name, value) in extra.as_object().into_iter().flatten() {
            place[name] = value.clone();
        }

        place
    };

    assert_eq!(
        engine.load(&document(&place(json!({"colour": "#zzzzzz"})))),
        refused(Code::InvalidColour, &[1])
    );
    assert_eq!(
        engine.load(&document(&place(json!({"body": "0"})))),
        refused(Code::InvalidBody, &[1])
    );
    assert_eq!(
        engine.load(&document(&place(json!({"length": 0.0})))),
        refused(Code::InvalidNumber, &[1])
    );
}
