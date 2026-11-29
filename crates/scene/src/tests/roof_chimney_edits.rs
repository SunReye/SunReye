//! Moving, turning and sizing roof chimneys (ADR 35): typed, a value that leaves the face is
//! refused; dragged, the chimney stops at its face's edge.

use serde_json::{Value, json};

use super::openings::{apply, operation, read, refused};
use super::roof_chimneys::{chimneyed, micro};
use crate::{Code, Engine};

fn moved(id: u64, offset: [f64; 2]) -> Value {
    json!({"op": "move", "ids": [id], "offset": offset})
}

/// What the engine reads of the item `id`, to a micrometre.
fn values(engine: &Engine, id: u64) -> Value {
    micro(&read(engine, id))
}

#[test]
fn a_move_slides_a_chimney_in_its_face_and_one_undo_takes_it_back() {
    let mut engine = chimneyed();

    apply(&mut engine, &moved(13, [1.5, 1.0])).unwrap();

    let values = values(&engine, 13);

    assert_eq!(values["centre"], json!([6.5, 7.0]));
    // It rides the slope down: its foot lies on the roof, 1 m lower.
    assert_eq!(values["footing"][0], json!([6.2, 3.7, 7.3]));
    assert_eq!(values["top"], json!(5.3));

    engine.undo().unwrap();
    assert_eq!(
        super::roof_chimneys::micro(&read(&engine, 13))["centre"],
        json!([5.0, 6.0])
    );
}

#[test]
fn a_move_off_its_face_is_refused_naming_the_chimney_and_its_face() {
    let mut engine = chimneyed();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &moved(13, [0.0, 3.0])),
        refused(Code::OffFace, &[13, 11])
    );
    assert_eq!(
        apply(&mut engine, &moved(13, [6.0, 0.0])),
        refused(Code::OffFace, &[13, 11])
    );
    assert_eq!(engine.save().unwrap(), before);

    // It moves alone: not with a building, and not up a wall.
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13, 1], "offset": [1.0, 0.0]})
        ),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13], "offset": [1.0, 0.0], "up": 1.0})
        ),
        refused(Code::WrongKind, &[13])
    );
}

#[test]
fn a_dragged_chimney_stops_at_its_faces_edge_and_slides_along_it() {
    let mut engine = chimneyed();

    engine.begin(&operation(&moved(13, [0.0, 0.0]))).unwrap();

    let mut preview = |offset: [f64; 2]| {
        let answer = engine.preview(&operation(&moved(13, offset))).unwrap();

        micro(&json!(answer.changed.derived[&crate::Id(13)]))
    };

    // Past the eave at z 8.5 it stops 30 cm short, its lower side on the eave.
    assert_eq!(preview([0.0, 5.0])["centre"], json!([5.0, 8.2]));
    // Past the ridge and east past the verge: stopped at the ridge, slid along it to the verge.
    let slid = preview([20.0, -5.0]);

    assert_eq!(slid["centre"], json!([10.0, 4.3]));
    assert_eq!(slid["needsNewPlace"], json!(false));
    engine.commit().unwrap();

    assert_eq!(values(&engine, 13)["centre"], json!([10.0, 4.3]));
}

fn turned(id: u64, angle: f64) -> Value {
    json!({"op": "rotate", "ids": [id], "centre": [0.0, 0.0], "angle": angle})
}

/// A roof chimney 1 m wide and 0.4 m deep about `centre` on the face `face` of `roof`, turned
/// `angle` degrees: its footing's plan corners.
fn footprint(roof: crate::ReadyRoof, face: u64, centre: [f64; 2], angle: f64) -> Value {
    let (mut engine, _) = super::placed(roof);
    let sized = json!({"width": 1.0, "depth": 0.4});

    let added = apply(
        &mut engine,
        &super::roof_chimneys::chimney(face, centre, &sized),
    )
    .unwrap();
    let id = added.created[0].0;

    apply(&mut engine, &turned(id, angle)).unwrap();

    let footing = &values(&engine, id)["footing"];

    json!(
        (0..4)
            .map(|nth| [footing[nth][0].clone(), footing[nth][2].clone()])
            .collect::<Vec<_>>()
    )
}

#[test]
fn a_chimney_turns_clockwise_about_its_centre_seen_from_above_with_its_eave_below() {
    use crate::ReadyRoof::{Flachdach, Satteldach};

    // On the south face its width runs east, its lower left to the south-west; a quarter turn
    // clockwise sets its width running south.
    assert_eq!(
        footprint(Satteldach, 11, [5.0, 6.0], 0.0),
        json!([[4.5, 6.2], [5.5, 6.2], [5.5, 5.8], [4.5, 5.8]])
    );
    assert_eq!(
        footprint(Satteldach, 11, [5.0, 6.0], 90.0),
        json!([[4.8, 5.5], [4.8, 6.5], [5.2, 6.5], [5.2, 5.5]])
    );
    // On the north face, seen with its eave below, across runs west; turned, north.
    assert_eq!(
        footprint(Satteldach, 12, [5.0, 2.0], 0.0),
        json!([[5.5, 1.8], [4.5, 1.8], [4.5, 2.2], [5.5, 2.2]])
    );
    assert_eq!(
        footprint(Satteldach, 12, [5.0, 2.0], 90.0),
        json!([[5.2, 2.5], [5.2, 1.5], [4.8, 1.5], [4.8, 2.5]])
    );
    // A level face's frame is its laying frame's: across along its longest edges, which run
    // along x, east; up to their left, north.
    assert_eq!(
        footprint(Flachdach, 11, [5.0, 4.0], 0.0),
        json!([[4.5, 4.2], [5.5, 4.2], [5.5, 3.8], [4.5, 3.8]])
    );
}

#[test]
fn a_turn_that_would_leave_the_face_is_refused_and_one_undo_takes_a_turn_back() {
    let mut engine = super::roof_chimneys::chimneyed();
    let wide = json!({"width": 3.0, "depth": 0.4});

    apply(
        &mut engine,
        &super::roof_chimneys::chimney(11, [5.0, 8.0], &wide),
    )
    .unwrap();

    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &turned(14, 90.0)),
        refused(Code::OffFace, &[14, 11])
    );
    assert_eq!(engine.save().unwrap(), before);

    apply(&mut engine, &turned(13, 30.0)).unwrap();
    assert_eq!(values(&engine, 13)["turn"], json!(30.0));
    assert!(engine.save().unwrap().contains(r#""turn":30.0"#));
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
}

fn sized(id: u64, handle: &str, value: f64) -> Value {
    json!({"op": "resize", "id": id, "handle": handle, "value": value})
}

#[test]
fn resize_widens_a_chimney_to_its_right_deepens_it_up_the_slope_and_raises_its_top() {
    let mut engine = super::roof_chimneys::chimneyed();

    apply(&mut engine, &sized(13, "width", 1.0)).unwrap();
    assert_eq!(values(&engine, 13)["centre"], json!([5.2, 6.0]));
    apply(&mut engine, &sized(13, "depth", 1.0)).unwrap();
    assert_eq!(values(&engine, 13)["centre"], json!([5.2, 5.8]));
    apply(&mut engine, &sized(13, "height", 2.0)).unwrap();

    let values = values(&engine, 13);

    assert_eq!(
        [
            &values["width"],
            &values["depth"],
            &values["height"],
            &values["top"]
        ],
        [&json!(1.0), &json!(1.0), &json!(2.0), &json!(7.7)]
    );
}

#[test]
fn a_typed_size_off_the_face_or_not_positive_is_refused_and_a_dragged_one_stops_at_the_edge() {
    let mut engine = super::roof_chimneys::chimneyed();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &sized(13, "width", 12.0)),
        refused(Code::OffFace, &[13, 11])
    );
    assert_eq!(
        apply(&mut engine, &sized(13, "depth", 0.0)),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        apply(&mut engine, &sized(13, "height", -1.0)),
        refused(Code::InvalidNumber, &[13])
    );
    // A chimney has none of the handles of a wall item's or an obstacle's own.
    for handle in ["sill", "railing", "floor", "radius", "length"] {
        assert_eq!(
            apply(&mut engine, &sized(13, handle, 1.0)),
            refused(Code::WrongKind, &[13]),
            "{handle}"
        );
    }
    assert_eq!(engine.save().unwrap(), before);

    engine.begin(&operation(&sized(13, "width", 0.6))).unwrap();

    let mut preview = |value: f64| {
        let answer = engine
            .preview(&operation(&sized(13, "width", value)))
            .unwrap();

        micro(&json!(answer.changed.derived[&crate::Id(13)]))
    };

    // Its left side stays at x 4.7; the verge stops its right at 10.3.
    assert_eq!(preview(20.0)["width"], json!(5.6));
    // Never under 10 cm.
    assert_eq!(preview(-3.0)["width"], json!(0.1));
    engine.commit().unwrap();
}
