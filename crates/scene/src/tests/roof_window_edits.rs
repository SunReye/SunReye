//! Moving, turning and copying roof windows (ADR 35), as roof chimneys are: typed, a value that
//! leaves the face or lands on another roof item is refused; dragged, the window stops at the
//! last place that holds. A window is not sized by a handle.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::openings::{apply, operation, read, refused};
use super::roof_chimneys::{chimney, micro};
use super::roof_item_overlaps::existing;
use super::roof_windows::{metre, window, windowed};
use crate::{Code, Id};

fn moved(id: u64, offset: [f64; 2]) -> Value {
    json!({"op": "move", "ids": [id], "offset": offset})
}

fn centre(engine: &crate::Engine, id: u64) -> Value {
    micro(&read(engine, id))["centre"].clone()
}

#[test]
fn a_move_slides_a_window_in_its_face_and_one_undo_takes_it_back() {
    let mut engine = windowed();

    apply(&mut engine, &moved(13, [1.5, 1.0])).unwrap();

    let values = micro(&read(&engine, 13));

    assert_eq!(values["centre"], json!([6.5, 7.0]));
    // It rides the slope down: its pane's lower left corner lies on the roof, 1 m lower.
    assert_eq!(values["footing"][0], json!([6.0, 3.5, 7.5]));
    engine.undo().unwrap();
    assert_eq!(centre(&engine, 13), json!([5.0, 6.0]));
}

#[test]
fn a_move_off_its_face_or_onto_another_roof_item_is_refused_naming_what_is_in_the_way() {
    let mut engine = windowed();

    apply(&mut engine, &chimney(11, [8.0, 6.0], &json!({}))).unwrap();
    apply(&mut engine, &existing(11, [5.0, 7.5])).unwrap();

    let before = engine.save().unwrap();
    let mut refuses = |call: Value, code, ids: &[u64]| {
        assert_eq!(apply(&mut engine, &call), refused(code, ids), "{call}");
        assert_eq!(engine.save().unwrap(), before);
    };

    refuses(moved(13, [0.0, 3.0]), Code::OffFace, &[13, 11]);
    // Onto the chimney, x 7.7 to 8.3; onto the existing PV, z 7 to 8.
    refuses(moved(13, [3.0, 0.0]), Code::OverlappingRoofItem, &[13, 14]);
    refuses(moved(13, [0.0, 1.0]), Code::OverlappingRoofItem, &[13, 15]);
    // It moves alone, and not up a wall.
    refuses(
        json!({"op": "move", "ids": [13, 1], "offset": [1.0, 0.0]}),
        Code::WrongKind,
        &[1],
    );
    refuses(
        json!({"op": "move", "ids": [13], "offset": [1.0, 0.0], "up": 1.0}),
        Code::WrongKind,
        &[13],
    );
}

#[test]
fn a_dragged_window_stops_before_a_roof_item_and_at_its_faces_edge_and_slides_along_them() {
    let mut engine = windowed();

    apply(&mut engine, &chimney(11, [8.0, 6.0], &json!({}))).unwrap();
    engine.begin(&operation(&moved(13, [0.0, 0.0]))).unwrap();

    let mut preview = |offset: [f64; 2]| {
        let answer = engine.preview(&operation(&moved(13, offset))).unwrap();

        micro(&json!(answer.changed.derived[&Id(13)]))
    };

    // East, its right side stops on the chimney's left at x 7.7: its centre at 7.2.
    assert_eq!(preview([2.5, 0.0])["centre"], json!([7.2, 6.0]));
    // Down past the eave at z 8.5 it stops with its lower side on it.
    assert_eq!(preview([0.0, 5.0])["centre"], json!([5.0, 8.0]));
    // Up the chimney's side: it slides along it.
    let slid = preview([3.0, 0.4]);

    assert_eq!(slid["centre"], json!([7.2, 6.4]));
    assert_eq!(slid["needsNewPlace"], json!(false));
    engine.commit().unwrap();
    assert_eq!(centre(&engine, 13), json!([7.2, 6.4]));
}

#[test]
fn a_window_is_turned_in_its_face_about_its_own_centre_and_a_turn_off_its_face_is_refused() {
    let mut engine = windowed();
    let turned =
        |angle: f64| json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": angle});

    apply(&mut engine, &turned(90.0)).unwrap();
    assert_eq!(read(&engine, 13)["turn"], json!(90.0));
    assert_eq!(centre(&engine, 13), json!([5.0, 6.0]));
    apply(&mut engine, &turned(-30.0)).unwrap();
    assert_eq!(read(&engine, 13)["turn"], json!(60.0));

    // Near the eave a turn reaches over it: a 1 m square seen from above, turned 45°, is
    // 0.707 m from its centre at z 7.9 to z 8.607, past the eave at z 8.5.
    let (mut near, _) = super::placed(crate::ReadyRoof::Satteldach);

    apply(&mut near, &window(11, [5.0, 7.9], &metre())).unwrap();

    let before = near.save().unwrap();

    assert_eq!(
        apply(
            &mut near,
            &json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": 45.0})
        ),
        refused(Code::OffFace, &[13, 11])
    );
    assert_eq!(near.save().unwrap(), before);
}

#[test]
fn duplicate_copies_a_window_to_its_right_else_nearest_its_faces_middle_else_nowhere() {
    let mut engine = windowed();
    let duplicated = |ids: &[u64]| json!({"op": "duplicate", "ids": ids});
    let answer = apply(&mut engine, &duplicated(&[13])).unwrap();

    // 20 cm clear to its right, a metre wide: 1.2 m on, its size with it.
    assert_eq!(answer.created, [Id(14)]);
    assert_eq!(centre(&engine, 14), json!([6.2, 6.0]));
    assert_eq!(micro(&read(&engine, 14))["width"], json!(1.0));

    // A face it fills takes none.
    let (mut full, _) = super::placed(crate::ReadyRoof::Satteldach);
    let wide = json!({"width": 10.5, "length": 5.0});

    apply(&mut full, &window(11, [5.0, 6.25], &wide)).unwrap();
    assert_eq!(
        apply(&mut full, &duplicated(&[13])),
        refused(Code::NoRoom, &[11])
    );
}

fn sized(handle: &str, value: f64) -> Value {
    json!({"op": "resize", "id": 13, "handle": handle, "value": value})
}

#[test]
fn a_window_is_sized_by_its_width_and_its_length_keeping_its_left_and_its_lower_side() {
    let mut engine = windowed();

    apply(&mut engine, &sized("width", 2.0)).unwrap();

    let wide = micro(&read(&engine, 13));

    // Its right side went 1 m: its centre 50 cm, its left side still at x 4.5.
    assert_eq!(
        (&wide["width"], &wide["centre"]),
        (&json!(2.0), &json!([5.5, 6.0]))
    );
    assert_eq!(wide["footing"][0], json!([4.5, 4.5, 6.5]));

    apply(&mut engine, &sized("length", 2.0 * SQRT_2)).unwrap();

    let long = micro(&read(&engine, 13));

    // Its upper side went up the slope, a metre seen from above: its lower side still at z 6.5.
    assert_eq!(long["length"], json!(micro(&json!(2.0 * SQRT_2))));
    assert_eq!(long["centre"], json!([5.5, 5.5]));
    assert_eq!(long["footing"][0], json!([4.5, 4.5, 6.5]));
    engine.undo().unwrap();
    assert_eq!(centre(&engine, 13), json!([5.5, 6.0]));
}

#[test]
fn a_size_that_leaves_the_face_or_lands_on_another_roof_item_or_is_none_is_refused() {
    let mut engine = windowed();

    apply(&mut engine, &chimney(11, [8.0, 6.0], &json!({}))).unwrap();

    let before = engine.save().unwrap();
    let mut refuses = |call: Value, code, ids: &[u64]| {
        assert_eq!(apply(&mut engine, &call), refused(code, ids), "{call}");
        assert_eq!(engine.save().unwrap(), before);
    };

    refuses(sized("width", 20.0), Code::OffFace, &[13, 11]);
    // The chimney's box starts at x 7.7: a window from 4.5 may be 3.2 m wide, not 3.3.
    refuses(sized("width", 3.3), Code::OverlappingRoofItem, &[13, 14]);
    refuses(sized("width", 0.0), Code::InvalidNumber, &[13]);
    refuses(sized("length", -1.0), Code::InvalidNumber, &[13]);
    // A window has no depth or height, and a chimney no length.
    refuses(sized("depth", 2.0), Code::WrongKind, &[13]);
    refuses(sized("height", 2.0), Code::WrongKind, &[13]);

    let long = json!({"op": "resize", "id": 14, "handle": "length", "value": 2.0});

    refuses(long, Code::WrongKind, &[14]);
}

#[test]
fn a_dragged_size_stops_before_a_roof_item_and_the_faces_edge_and_never_under_10_cm() {
    let mut engine = windowed();

    apply(&mut engine, &chimney(11, [8.0, 6.0], &json!({}))).unwrap();
    engine.begin(&operation(&sized("width", 1.0))).unwrap();

    let mut preview = |handle: &str, value: f64| {
        let answer = engine.preview(&operation(&sized(handle, value))).unwrap();

        micro(&json!(answer.changed.derived[&Id(13)]))
    };

    assert_eq!(preview("width", 6.0)["width"], json!(3.2));
    assert_eq!(preview("width", 0.0)["width"], json!(0.1));
    // Up the slope its upper side stops at the ridge: z 4 from z 6.5 is 2.5 m seen from above,
    // 2.5·√2 on the roof.
    assert_eq!(
        preview("length", 20.0)["length"],
        json!(micro(&json!(2.5 * SQRT_2)))
    );
    engine.commit().unwrap();
}

#[test]
fn a_window_follows_its_face_through_a_pitch_and_is_flagged_where_the_face_no_longer_holds_it() {
    let mut engine = windowed();

    apply(
        &mut engine,
        &json!({"op": "setPitch", "face": 11, "pitch": 30.0}),
    )
    .unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));

    // The east wall pulled in 5.5 m leaves the pane, x 4.5 to 5.5, past the verge at x 4.8.
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "edge", "edge": 9, "value": -5.5}),
    )
    .unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "edge", "edge": 9, "value": 5.5}),
    )
    .unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    super::reloads(&engine);
}
