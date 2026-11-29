//! Roof chimneys (ADR 35): upright boxes on one roof face, added, read, saved and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its ridge at z 4 and 7 m high:
//! face 11 falls south at 45° to its eave at z 8.5, 2.5 m high, and runs from x −0.3 to 10.3;
//! face 12 falls north. Over face 11 the roof is `11 − z` high.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::placed;
use crate::{Code, Engine, Id, ReadyRoof};

/// A roof chimney with the sizes `sized` names, about `centre` on the face `face` of part 2.
pub(super) fn chimney(face: u64, centre: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": "roofChimney"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": object,
        "place": {"part": 2, "face": face, "centre": centre},
    })
}

/// A Satteldach with a chimney in its usual size about x 5, z 6 on its south face: item 13.
pub(super) fn chimneyed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &chimney(11, [5.0, 6.0], &json!({}))).unwrap();

    engine
}

/// Rounded to a micrometre, so that what is worked out compares with what is written.
pub(super) fn micro(value: &Value) -> Value {
    match value {
        Value::Number(number) if number.is_f64() => {
            let rounded = (number.as_f64().unwrap() * 1e6).round() / 1e6;

            json!(rounded + 0.0)
        }
        Value::Array(values) => Value::Array(values.iter().map(micro).collect()),
        Value::Object(fields) => Value::Object(
            fields
                .iter()
                .map(|(name, value)| (name.clone(), micro(value)))
                .collect(),
        ),
        Value::Number(_) | Value::Null | Value::Bool(_) | Value::String(_) => value.clone(),
    }
}

#[test]
fn a_chimney_stands_on_its_face_in_its_usual_size_and_is_saved_with_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &chimney(11, [5.0, 6.0], &json!({}))).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert_eq!(
        micro(&json!(answer.changed.derived[&Id(13)])),
        json!({
            "kind": "roofChimney", "part": 2, "face": 11, "centre": [5.0, 6.0],
            "width": 0.6, "depth": 0.6, "height": 1.0, "turn": 0.0,
            // From its lower left, down the slope to the west, round counter-clockwise seen
            // from above; its top level, 1 m over where its upper side meets the roof.
            "footing": [[4.7, 4.7, 6.3], [5.3, 4.7, 6.3], [5.3, 5.3, 5.7], [4.7, 5.3, 5.7]],
            "top": 6.3,
            "needsNewPlace": false
        })
    );
    assert_eq!(read(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(concat!(
        r#""items":[{"kind":"roof","id":13,"part":2,"face":11,"centre":[5.0,6.0],"#,
        r#""object":{"kind":"roofChimney","width":0.6,"depth":0.6,"height":1.0}}]"#
    )));
    // Its building keeps its recipe: a chimney is no edit of its shape.
    assert!(saved.contains(r#""recipe":{"generator":"readyRoof""#));
    super::reloads(&engine);
}

#[test]
fn a_chimney_is_drawn_as_an_upright_box_of_clay_with_a_level_top() {
    let engine = chimneyed();
    let reading = engine.read(&[Id(13)]).unwrap();
    let mesh = &reading.meshes[&Id(13)];

    // Four sides and a lid, each a quad.
    assert_eq!(mesh.indices.len(), 5 * 6);
    assert_eq!(
        json!(mesh.finishes),
        json!([{"finish": "frame", "count": 30}])
    );
    assert_eq!(mesh.tint, None);
    assert_eq!(
        super::sorted(mesh),
        super::sorted(&crate::Mesh {
            positions: [
                // The sides: each from its foot on the roof up to the lid.
                [4.7, 4.7, 6.3],
                [5.3, 4.7, 6.3],
                [5.3, 6.3, 6.3],
                [4.7, 6.3, 6.3],
                [5.3, 4.7, 6.3],
                [5.3, 5.3, 5.7],
                [5.3, 6.3, 5.7],
                [5.3, 6.3, 6.3],
                [5.3, 5.3, 5.7],
                [4.7, 5.3, 5.7],
                [4.7, 6.3, 5.7],
                [5.3, 6.3, 5.7],
                [4.7, 5.3, 5.7],
                [4.7, 4.7, 6.3],
                [4.7, 6.3, 6.3],
                [4.7, 6.3, 5.7],
                [4.7, 6.3, 6.3],
                [5.3, 6.3, 6.3],
                [5.3, 6.3, 5.7],
                [4.7, 6.3, 5.7],
            ]
            .iter()
            .flatten()
            .map(|&at: &f64| {
                #[expect(clippy::cast_possible_truncation, reason = "a test's metres")]
                let at = at as f32;

                at
            })
            .collect(),
            ..crate::Mesh::default()
        })
    );
}

#[test]
fn a_chimney_without_a_positive_size_off_its_face_or_on_no_face_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let mut refuses = |call: Value, code, ids: &[u64]| {
        assert_eq!(apply(&mut engine, &call), refused(code, ids), "{call}");
        assert_eq!(engine.save().unwrap(), before);
    };

    for sized in [
        json!({"width": 0.0}),
        json!({"depth": -0.6}),
        json!({"height": 0.0}),
    ] {
        refuses(chimney(11, [5.0, 6.0], &sized), Code::InvalidNumber, &[]);
    }

    // Its footprint reaches past the eave at z 8.5, past the verge at x 10.3, over the ridge.
    refuses(chimney(11, [5.0, 8.4], &json!({})), Code::OffFace, &[11]);
    refuses(chimney(11, [10.2, 6.0], &json!({})), Code::OffFace, &[11]);
    refuses(chimney(11, [5.0, 4.1], &json!({})), Code::OffFace, &[11]);
    // A face that is no roof face of the part, and one that is none at all.
    refuses(chimney(8, [5.0, 6.0], &json!({})), Code::WrongKind, &[8]);
    refuses(chimney(99, [5.0, 6.0], &json!({})), Code::UnknownId, &[99]);
}

fn centre(engine: &Engine, id: u64) -> [f64; 2] {
    let centre = &read(engine, id)["centre"];

    [0, 1].map(|at| (centre[at].as_f64().unwrap() * 1e6).round() / 1e6 + 0.0)
}

#[test]
fn a_chimney_added_on_a_face_takes_the_free_place_nearest_its_middle() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let on =
        |face: u64| json!({"op": "add", "object": {"kind": "roofChimney"}, "place": {"on": face}});

    // The south face's middle, seen from above: x 5, z 6.25.
    apply(&mut engine, &on(11)).unwrap();
    assert_eq!(centre(&engine, 13), [5.0, 6.25]);

    // The next keeps 20 cm off it: as near, it goes lower down the slope, then further left.
    apply(&mut engine, &on(11)).unwrap();
    assert_eq!(centre(&engine, 14), [5.0, 7.05]);

    // A wall, a part and a face too small take none.
    let before = engine.save().unwrap();

    assert_eq!(apply(&mut engine, &on(8)), refused(Code::WrongKind, &[8]));
    assert_eq!(apply(&mut engine, &on(2)), refused(Code::WrongKind, &[2]));

    let flat =
        json!({"op": "add", "object": {"kind": "roofChimney", "depth": 0.0}, "place": {"on": 11}});

    assert_eq!(apply(&mut engine, &flat), refused(Code::InvalidNumber, &[]));

    let huge =
        json!({"op": "add", "object": {"kind": "roofChimney", "width": 20.0}, "place": {"on": 11}});

    assert_eq!(apply(&mut engine, &huge), refused(Code::NoRoom, &[11]));
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_chimney_takes_no_wall_and_an_opening_no_face() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let on_wall = json!({
        "op": "add", "object": {"kind": "roofChimney"},
        "place": {"part": 2, "edge": 8, "offset": 2.0},
    });
    let on_face = json!({
        "op": "add", "object": {"kind": "opening", "opening": "window"},
        "place": {"part": 2, "face": 11, "centre": [5.0, 6.0]},
    });

    assert_eq!(apply(&mut engine, &on_wall), refused(Code::WrongKind, &[8]));
    assert_eq!(
        apply(&mut engine, &on_face),
        refused(Code::WrongKind, &[11])
    );
}
