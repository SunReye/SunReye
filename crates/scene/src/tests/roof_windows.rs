//! Roof windows (ADR 35): flush panes on one roof face, added, read, saved, drawn and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its ridge at z 4 and 7 m high:
//! face 11 falls south at 45° to its eave at z 8.5, and runs from x −0.3 to 10.3; over it the
//! roof is `11 − z` high. A pane's length is measured up the slope, so on this face a pane
//! √2 m long covers 1 m of it seen from above.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::placed;
use super::roof_chimneys::micro;
use crate::{Code, Engine, Id, ReadyRoof};

/// A roof window with the sizes `sized` names, about `centre` on the face `face` of part 2.
pub(super) fn window(face: u64, centre: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": "roofWindow"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": object,
        "place": {"part": 2, "face": face, "centre": centre},
    })
}

/// A pane a metre wide that covers a metre up the south face seen from above.
pub(super) fn metre() -> Value {
    json!({"width": 1.0, "length": SQRT_2})
}

/// A Satteldach with a window 1 m wide and 1 m up it seen from above about x 5, z 6 on its
/// south face: item 13.
pub(super) fn windowed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(11, [5.0, 6.0], &metre())).unwrap();

    engine
}

#[test]
fn a_window_lies_on_its_face_in_its_usual_size_and_is_saved_with_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &window(11, [5.0, 6.0], &metre())).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert_eq!(
        micro(&json!(answer.changed.derived[&Id(13)])),
        json!({
            "kind": "roofWindow", "part": 2, "face": 11, "centre": [5.0, 6.0],
            "width": 1.0, "length": micro(&json!(SQRT_2)), "turn": 0.0,
            // From its lower left, down the slope to the west, round counter-clockwise seen
            // from above: a metre across and a metre up the face seen from above.
            "footing": [[4.5, 4.5, 6.5], [5.5, 4.5, 6.5], [5.5, 5.5, 5.5], [4.5, 5.5, 5.5]],
            "needsNewPlace": false
        })
    );
    assert_eq!(read(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(concat!(
        r#""items":[{"kind":"roof","id":13,"part":2,"face":11,"centre":[5.0,6.0],"#,
        r#""object":{"kind":"roofWindow","width":1.0,"length":1.4142135623730951}}]"#
    )));
    super::reloads(&engine);
}

#[test]
fn a_window_without_sizes_has_its_usual_one() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(11, [5.0, 6.0], &json!({}))).unwrap();

    let values = read(&engine, 13);

    assert_eq!(
        (&values["width"], &values["length"]),
        (&json!(0.78), &json!(1.18))
    );
}

#[test]
fn a_window_is_drawn_as_a_clay_frame_round_a_pane_of_glass_proud_of_its_roof() {
    let engine = windowed();
    let reading = engine.read(&[Id(13)]).unwrap();
    let mesh = &reading.meshes[&Id(13)];
    let heights = |from: usize, to: usize| -> Vec<f64> {
        mesh.positions
            .chunks(3)
            .skip(from)
            .take(to - from)
            .map(|at| {
                // The roof is `11 − z` high under it.
                f64::from(at[1]) - (11.0 - f64::from(at[2]))
            })
            .collect()
    };

    // Four bars of the frame and one pane of glass, each a quad.
    assert_eq!(mesh.indices.len(), 5 * 6);
    assert_eq!(
        json!(mesh.finishes),
        json!([
            {"finish": "frame", "count": 24},
            {"finish": "glass", "count": 6}
        ])
    );
    // Every corner lies above the roof, the glass under the frame: a ray strikes it first.
    assert!(heights(0, 16).iter().all(|height| *height > 0.001));
    assert!(heights(16, 20).iter().all(|height| *height > 0.001));
    assert!(heights(16, 20)[0] < heights(0, 16)[0]);
    // The frame's outer corners are the footing's.
    let xs: Vec<f64> = mesh
        .positions
        .chunks(3)
        .map(|at| f64::from(at[0]))
        .collect();

    assert!(xs.iter().all(|x| (4.5..=5.5).contains(x)));
}

#[test]
fn a_window_without_a_positive_size_off_its_face_or_on_no_face_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let mut refuses = |call: Value, code, ids: &[u64]| {
        assert_eq!(apply(&mut engine, &call), refused(code, ids), "{call}");
        assert_eq!(engine.save().unwrap(), before);
    };

    for sized in [json!({"width": 0.0}), json!({"length": -1.0})] {
        refuses(window(11, [5.0, 6.0], &sized), Code::InvalidNumber, &[]);
    }

    // The pane reaches past the eave at z 8.5, past the verge at x 10.3, over the ridge.
    refuses(window(11, [5.0, 8.3], &metre()), Code::OffFace, &[11]);
    refuses(window(11, [10.0, 6.0], &metre()), Code::OffFace, &[11]);
    refuses(window(11, [5.0, 4.4], &metre()), Code::OffFace, &[11]);
    // A face that is no roof face of the part, and one that is none at all.
    refuses(window(8, [5.0, 6.0], &metre()), Code::WrongKind, &[8]);
    refuses(window(99, [5.0, 6.0], &metre()), Code::UnknownId, &[99]);
}

#[test]
fn a_window_added_on_a_face_takes_the_free_place_nearest_its_middle() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let on = |face: u64| {
        json!({"op": "add", "object": {"kind": "roofWindow", "width": 1.0, "length": SQRT_2},
               "place": {"on": face}})
    };

    apply(&mut engine, &on(11)).unwrap();
    assert_eq!(micro(&read(&engine, 13))["centre"], json!([5.0, 6.25]));

    // The next keeps 20 cm off it, as a roof chimney does: lower down the slope.
    apply(&mut engine, &on(11)).unwrap();
    assert_eq!(micro(&read(&engine, 14))["centre"], json!([5.0, 7.45]));

    // A wall takes none.
    assert_eq!(apply(&mut engine, &on(8)), refused(Code::WrongKind, &[8]));
}

#[test]
fn a_ray_strikes_a_window_before_the_roof_under_it_and_it_is_listed_as_one() {
    let engine = windowed();
    let down = crate::Ray {
        origin: [5.0, 20.0, 6.0],
        direction: [0.0, -1.0, 0.0],
    };
    let hit = engine.pick(&down).unwrap().unwrap();

    // Its frame is 3 cm proud of the roof, `11 − z` high there; the glass in the middle 1.5 cm.
    assert_eq!(
        micro(&json!(hit)),
        json!({"id": 13, "kind": "roofItem", "building": 1, "part": 2, "at": [5.0, 5.015, 6.0]})
    );
    assert!(
        json!(engine.elements())
            .as_array()
            .unwrap()
            .contains(&json!({
                "id": 13, "kind": "roofWindow", "building": 1, "part": 2
            }))
    );
}

#[test]
fn a_document_with_a_window_without_a_size_or_with_a_field_it_has_not_is_refused() {
    let saved = windowed().save().unwrap();
    let mut loaded = Engine::default();
    let flat = saved.replace(r#""length":1.4142135623730951"#, r#""length":0.0"#);
    let unknown = saved.replace(r#""width":1.0"#, r#""width":1.0,"depth":1.0"#);

    assert_eq!(
        loaded.load(&flat).map(|_| ()),
        Err(crate::Refusal {
            code: Code::InvalidNumber,
            ids: vec![Id(13)]
        })
    );
    assert!(loaded.load(&unknown).is_err());
}

#[test]
fn a_turned_window_keeps_its_size_on_the_roof_and_only_its_up_is_foreshortened() {
    let mut engine = windowed();

    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": 90.0}),
    )
    .unwrap();

    // 1 m by √2 m on the roof, turned a quarter: √2 m across the slope, and 1 m up the roof,
    // which seen from above on this 45° face is 0.707 m. From its own lower left.
    assert_eq!(
        micro(&read(&engine, 13))["footing"],
        json!([
            [4.292_893, 5.353_553, 5.646_447],
            [4.292_893, 4.646_447, 6.353_553],
            [5.707_107, 4.646_447, 6.353_553],
            [5.707_107, 5.353_553, 5.646_447]
        ])
    );

    // Its width then runs down the slope: its right side goes, so a pane 1 m wider has its middle
    // half a metre along its own across, which seen from above is 0.35 m toward the eave.
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 13, "handle": "width", "value": 2.0}),
    )
    .unwrap();
    assert_eq!(micro(&read(&engine, 13))["centre"], json!([5.0, 6.353_553]));
}
