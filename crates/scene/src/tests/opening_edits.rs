//! Moving and sizing openings (ADR 35): typed, a value that breaks a rule is refused; dragged,
//! the opening is kept on its wall and under its top edge.

use serde_json::{Value, json};

use super::openings::{apply, opening, operation, read, refused, window};
use super::placed;
use crate::{Code, Engine, Id, Move, Operation, ReadyRoof};

/// A Satteldach with a window from 2 m to 3.2 m along its south wall, 0.9 m to 2.3 m up: item 13.
fn windowed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    engine
}

fn moved(id: u64, offset: [f64; 2], up: f64) -> Value {
    json!({"op": "move", "ids": [id], "offset": offset, "up": up})
}

fn sized(id: u64, handle: &str, value: f64) -> Value {
    json!({"op": "resize", "id": id, "handle": handle, "value": value})
}

/// The offset, width, height and sill of the opening `id`.
fn sizes(engine: &Engine, id: u64) -> [f64; 4] {
    let read = read(engine, id);

    ["offset", "width", "height", "sill"].map(|size| read[size].as_f64().unwrap())
}

fn near(sizes: [f64; 4], to: [f64; 4]) {
    for (size, to) in sizes.into_iter().zip(to) {
        super::close(size, to);
    }
}

#[test]
fn a_move_takes_an_opening_along_its_wall_and_a_window_up_it() {
    let mut engine = windowed();

    // The south wall runs east: what goes north or south moves it nowhere.
    apply(&mut engine, &moved(13, [1.5, 4.0], 0.0)).unwrap();
    near(sizes(&engine, 13), [3.5, 1.2, 1.4, 0.9]);

    let answer = apply(&mut engine, &moved(13, [0.0, 0.0], 0.5)).unwrap();

    near(sizes(&engine, 13), [3.5, 1.2, 1.4, 1.4]);
    // Its mesh and its values are told: nothing else changed.
    assert_eq!(answer.changed.derived.keys().collect::<Vec<_>>(), [&Id(13)]);

    // The west wall runs south.
    apply(&mut engine, &window(7, 2.0)).unwrap();
    apply(&mut engine, &moved(14, [3.0, 1.0], 0.0)).unwrap();
    near(sizes(&engine, 14), [3.0, 1.2, 1.4, 0.9]);

    // One undo step each.
    engine.undo().unwrap();
    near(sizes(&engine, 14), [2.0, 1.2, 1.4, 0.9]);
}

#[test]
fn a_move_that_breaks_a_rule_is_refused_naming_the_opening_and_what_is_in_its_way() {
    let mut engine = windowed();

    apply(&mut engine, &window(8, 5.0)).unwrap();
    apply(&mut engine, &opening("frontDoor", 8, 7.0, &json!({}))).unwrap();

    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &moved(14, [4.0, 0.0], 0.0)),
        refused(Code::PastWallEnd, &[14, 8])
    );
    assert_eq!(
        apply(&mut engine, &moved(13, [0.0, 0.0], 0.8)),
        refused(Code::AboveWallTop, &[13, 8])
    );
    assert_eq!(
        apply(&mut engine, &moved(15, [0.0, 0.0], 0.1)),
        refused(Code::DoorOffGround, &[15, 8])
    );
    assert_eq!(
        apply(&mut engine, &moved(13, [2.5, 0.0], 0.0)),
        refused(Code::OverlappingOpening, &[13, 14])
    );
    // No number of a document, but one a native host can pass.
    assert_eq!(
        engine.apply(&Operation::Move(Move {
            ids: vec![Id(13)],
            offset: [f64::NAN, 0.0],
            up: 0.0,
        })),
        refused(Code::InvalidNumber, &[])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn openings_move_alone_and_only_they_go_up() {
    let mut engine = windowed();
    let before = engine.save().unwrap();

    // A building goes along the ground only.
    assert_eq!(
        apply(&mut engine, &moved(1, [1.0, 0.0], 1.0)),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13, 1], "offset": [1.0, 0.0]})
        ),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(&mut engine, &moved(99, [1.0, 0.0], 1.0)),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dragged_opening_stops_at_its_walls_ends_and_under_its_top_edge() {
    let mut engine = windowed();

    engine
        .begin(&operation(&moved(13, [0.0, 0.0], 0.0)))
        .unwrap();

    let mut preview = |offset: [f64; 2], up: f64| {
        let answer = engine.preview(&operation(&moved(13, offset, up))).unwrap();

        json!(answer.changed.derived[&Id(13)])
    };

    // The wall is 10 m long and 3 m high.
    assert_eq!(preview([20.0, 0.0], 0.0)["offset"], json!(8.8));
    assert_eq!(preview([-20.0, 0.0], 0.0)["offset"], json!(0.0));
    super::close(preview([0.0, 0.0], 5.0)["sill"].as_f64().unwrap(), 1.6);
    assert_eq!(preview([0.0, 0.0], -5.0)["sill"], json!(0.0));
    assert_eq!(preview([1.0, 0.0], 0.0)["needsNewPlace"], json!(false));
    engine.commit().unwrap();

    // Each preview ran on the scene from before the drag: the last one is what is kept.
    near(sizes(&engine, 13), [3.0, 1.2, 1.4, 0.9]);
    // The drag is one undo step.
    engine.undo().unwrap();
    near(sizes(&engine, 13), [2.0, 1.2, 1.4, 0.9]);
}

#[test]
fn a_window_dragged_towards_a_gables_eave_slides_down_under_the_roof() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let high = opening(
        "window",
        7,
        3.5,
        &json!({"width": 1.0, "height": 1.0, "sill": 2.5}),
    );

    apply(&mut engine, &high).unwrap();
    engine
        .begin(&operation(&moved(13, [0.0, 0.0], 0.0)))
        .unwrap();
    // The west wall runs south: to its start, where the gable is 3 m high.
    engine
        .preview(&operation(&moved(13, [0.0, -9.0], 0.0)))
        .unwrap();
    engine.commit().unwrap();

    near(sizes(&engine, 13), [0.0, 1.0, 1.0, 2.0]);
}

#[test]
fn a_dragged_door_stays_on_the_ground() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &opening("frontDoor", 8, 2.0, &json!({}))).unwrap();
    engine
        .begin(&operation(&moved(13, [1.0, 0.0], 0.7)))
        .unwrap();
    engine.commit().unwrap();

    near(sizes(&engine, 13), [3.0, 1.0, 2.1, 0.0]);
}

#[test]
fn a_drag_onto_another_opening_keeps_the_last_valid_place() {
    let mut engine = windowed();

    apply(&mut engine, &window(8, 5.0)).unwrap();
    engine
        .begin(&operation(&moved(13, [0.0, 0.0], 0.0)))
        .unwrap();
    engine
        .preview(&operation(&moved(13, [1.5, 0.0], 0.0)))
        .unwrap();

    assert_eq!(
        engine.preview(&operation(&moved(13, [2.5, 0.0], 0.0))),
        refused(Code::OverlappingOpening, &[13, 14])
    );
    engine.commit().unwrap();
    near(sizes(&engine, 13), [3.5, 1.2, 1.4, 0.9]);
}

#[test]
fn resize_sizes_an_openings_width_height_and_sill() {
    let mut engine = windowed();

    apply(&mut engine, &sized(13, "width", 2.0)).unwrap();
    apply(&mut engine, &sized(13, "height", 1.0)).unwrap();
    apply(&mut engine, &sized(13, "sill", 1.5)).unwrap();

    // Its near end stays where it is.
    assert_eq!(sizes(&engine, 13), [2.0, 2.0, 1.0, 1.5]);
    engine.undo().unwrap();
    assert_eq!(sizes(&engine, 13), [2.0, 2.0, 1.0, 0.9]);
    super::reloads(&engine);
}

#[test]
fn a_typed_size_that_breaks_a_rule_is_refused() {
    let mut engine = windowed();

    apply(&mut engine, &window(8, 5.0)).unwrap();
    apply(&mut engine, &opening("garageDoor", 10, 2.0, &json!({}))).unwrap();

    let before = engine.save().unwrap();
    let mut resize =
        |id: u64, handle: &str, value: f64| apply(&mut engine, &sized(id, handle, value));

    assert_eq!(
        resize(13, "width", 0.0),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        resize(13, "height", -1.0),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        resize(14, "width", 5.5),
        refused(Code::PastWallEnd, &[14, 8])
    );
    assert_eq!(
        resize(13, "height", 2.2),
        refused(Code::AboveWallTop, &[13, 8])
    );
    assert_eq!(
        resize(13, "sill", 1.7),
        refused(Code::AboveWallTop, &[13, 8])
    );
    assert_eq!(
        resize(15, "sill", 0.2),
        refused(Code::DoorOffGround, &[15, 10])
    );
    assert_eq!(
        resize(13, "width", 3.5),
        refused(Code::OverlappingOpening, &[13, 14])
    );
    assert_eq!(resize(99, "width", 1.0), refused(Code::UnknownId, &[99]));
    // A building has no width of its own to type.
    assert_eq!(resize(1, "width", 1.0), refused(Code::WrongKind, &[1]));
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dragged_size_is_kept_on_the_wall_under_its_top_edge_and_no_smaller_than_40_cm() {
    let mut engine = windowed();
    let mut dragged = |handle: &str, values: [f64; 2]| {
        engine.begin(&operation(&sized(13, handle, 1.0))).unwrap();

        let reached = values.map(|value| {
            let answer = engine
                .preview(&operation(&sized(13, handle, value)))
                .unwrap();

            json!(answer.changed.derived[&Id(13)])[handle]
                .as_f64()
                .unwrap()
        });

        engine.cancel().unwrap();

        reached
    };
    let near = |reached: [f64; 2], to: [f64; 2]| {
        super::close(reached[0], to[0]);
        super::close(reached[1], to[1]);
    };

    // From 2 m along a wall of 10 m; from 0.9 m up a wall of 3 m.
    near(dragged("width", [20.0, 0.1]), [8.0, 0.4]);
    near(dragged("height", [9.0, -3.0]), [2.1, 0.4]);
    near(dragged("sill", [9.0, -3.0]), [1.6, 0.0]);
}
