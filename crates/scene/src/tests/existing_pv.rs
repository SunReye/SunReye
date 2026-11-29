//! Existing PV (ADR 35): modules that stay, one rectangle on one roof face. The engine holds,
//! checks and draws it; it is read and deleted, and neither moved, turned, sized nor copied.
//!
//! On the Satteldach of `placed`, face 11 falls south at 45°: a field √2 m long on the roof
//! covers 1 m of it seen from above.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::placed;
use super::roof_chimneys::micro;
use super::roof_item_overlaps::existing;
use crate::{Code, Engine, Id, Ray, ReadyRoof};

/// A Satteldach with existing PV a metre square seen from above about x 5, z 6: item 13.
fn field() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &existing(11, [5.0, 6.0])).unwrap();

    engine
}

#[test]
fn existing_pv_lies_on_its_face_and_is_saved_with_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &existing(11, [5.0, 6.0])).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(answer.created, [Id(13)]);
    assert_eq!(
        micro(&json!(answer.changed.derived[&Id(13)])),
        json!({
            "kind": "existingPv", "part": 2, "face": 11, "centre": [5.0, 6.0],
            "width": 1.0, "length": micro(&json!(SQRT_2)),
            "footing": [[4.5, 4.5, 6.5], [5.5, 4.5, 6.5], [5.5, 5.5, 5.5], [4.5, 5.5, 5.5]],
            "needsNewPlace": false
        })
    );
    assert_eq!(read(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(concat!(
        r#""items":[{"kind":"roof","id":13,"part":2,"face":11,"centre":[5.0,6.0],"#,
        r#""object":{"kind":"existingPv","width":1.0,"length":1.4142135623730951}}]"#
    )));
    super::reloads(&engine);
}

#[test]
fn existing_pv_is_drawn_as_one_dark_field_proud_of_its_roof() {
    let engine = field();
    let reading = engine.read(&[Id(13)]).unwrap();
    let mesh = &reading.meshes[&Id(13)];

    assert_eq!(mesh.indices.len(), 6);
    assert_eq!(
        json!(mesh.finishes),
        json!([{"finish": "module", "count": 6}])
    );
    // Its four corners, 2 cm over the roof, which is `11 − z` high there.
    let corners: Vec<[f64; 3]> = mesh
        .positions
        .chunks(3)
        .map(|at| [f64::from(at[0]), f64::from(at[1]), f64::from(at[2])])
        .collect();

    for [_, y, z] in corners {
        assert!((y - (11.0 - z) - 0.02).abs() < 1e-5, "{y} over z {z}");
    }
}

#[test]
fn existing_pv_without_a_positive_size_off_its_face_or_on_no_face_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let sized = |width: f64, length: f64, face: u64, centre: [f64; 2]| -> Value {
        json!({
            "op": "add",
            "object": {"kind": "existingPv", "width": width, "length": length},
            "place": {"part": 2, "face": face, "centre": centre},
        })
    };
    let mut refuses = |call: Value, code, ids: &[u64]| {
        assert_eq!(apply(&mut engine, &call), refused(code, ids), "{call}");
        assert_eq!(engine.save().unwrap(), before);
    };

    refuses(sized(0.0, 1.0, 11, [5.0, 6.0]), Code::InvalidNumber, &[]);
    refuses(sized(1.0, -1.0, 11, [5.0, 6.0]), Code::InvalidNumber, &[]);
    refuses(sized(1.0, SQRT_2, 11, [5.0, 8.3]), Code::OffFace, &[11]);
    refuses(sized(20.0, SQRT_2, 11, [5.0, 6.0]), Code::OffFace, &[11]);
    refuses(sized(1.0, 1.0, 8, [5.0, 6.0]), Code::WrongKind, &[8]);
    refuses(sized(1.0, 1.0, 99, [5.0, 6.0]), Code::UnknownId, &[99]);
}

#[test]
fn existing_pv_is_deleted_in_one_step_and_one_undo_brings_it_back() {
    let mut engine = field();
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(answer.deleted, [Id(13)]);
    assert!(!engine.save().unwrap().contains("existingPv"));
    engine.undo().unwrap();
    assert!(engine.save().unwrap().contains("existingPv"));
}

#[test]
fn existing_pv_is_neither_moved_turned_sized_nor_copied() {
    let mut engine = field();
    let before = engine.save().unwrap();
    let calls = [
        json!({"op": "move", "ids": [13], "offset": [1.0, 0.0]}),
        json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": 10.0}),
        json!({"op": "resize", "id": 13, "handle": "width", "value": 2.0}),
        json!({"op": "resize", "id": 13, "handle": "depth", "value": 2.0}),
        json!({"op": "resize", "id": 13, "handle": "length", "value": 2.0}),
        json!({"op": "resize", "id": 13, "handle": "height", "value": 2.0}),
        json!({"op": "duplicate", "ids": [13]}),
    ];

    for call in calls {
        assert_eq!(
            apply(&mut engine, &call),
            refused(Code::WrongKind, &[13]),
            "{call}"
        );
    }

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_ray_strikes_existing_pv_before_the_roof_under_it_and_it_is_listed_as_such() {
    let engine = field();
    let down = Ray {
        origin: [5.0, 20.0, 6.0],
        direction: [0.0, -1.0, 0.0],
    };
    let hit = engine.pick(&down).unwrap().unwrap();

    assert_eq!(
        micro(&json!(hit)),
        json!({"id": 13, "kind": "existingPv", "building": 1, "part": 2, "at": [5.0, 5.02, 6.0]})
    );
    assert!(
        json!(engine.elements())
            .as_array()
            .unwrap()
            .contains(&json!({
                "id": 13, "kind": "existingPv", "building": 1, "part": 2
            }))
    );
}

#[test]
fn existing_pv_follows_its_face_and_needs_a_new_place_where_its_face_goes() {
    let mut engine = field();

    apply(
        &mut engine,
        &json!({"op": "setPitch", "face": 11, "pitch": 30.0}),
    )
    .unwrap();

    let values = micro(&read(&engine, 13));
    let rise = 30_f64.to_radians().tan();

    // Its foot rides the new pitch; its length on the roof now covers `√2 · cos 30°` seen from
    // above, so its lower side stands at z 6 + 0.612…
    let lower = 6.0 + SQRT_2 * 30_f64.to_radians().cos() / 2.0;

    assert_eq!(
        values["footing"][0][2],
        json!(micro(&json!(lower))),
        "{values}"
    );
    assert_eq!(
        values["footing"][0][1],
        json!(micro(&json!(3.0 + (8.0 - lower) * rise)))
    );
    assert_eq!(values["needsNewPlace"], json!(false));

    apply(&mut engine, &json!({"op": "delete", "ids": [11]})).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert!(!engine.read(&[Id(13)]).unwrap().meshes.contains_key(&Id(13)));
    super::reloads(&engine);
}
