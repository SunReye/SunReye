//! Obstacles edited (ADR 35, ADR 31): moved, turned, sized, deleted and duplicated, alone or with
//! buildings as one group in one step.

use serde_json::json;

use super::obstacles::{obstacle, saved, standing};
use super::openings::{apply, operation, refused};
use super::{placed, reloads};
use crate::{Code, Id, ReadyRoof};

#[test]
fn a_moved_obstacle_carries_its_corner_or_centre() {
    let mut engine = standing("box", [0.0, 0.0]);

    apply(&mut engine, &obstacle("tree", [5.0, 5.0], &json!({}))).unwrap();

    let answer = apply(
        &mut engine,
        &json!({"op": "move", "ids": [1, 2], "offset": [1.0, -2.0]}),
    )
    .unwrap();

    assert_eq!(answer.changed.derived.len(), 2);
    assert_eq!(saved(&engine)[0]["obstacle"]["corner"], json!([-1.0, -2.5]));
    assert_eq!(saved(&engine)[1]["obstacle"]["centre"], json!([6.0, 3.0]));
}

#[test]
fn obstacles_and_buildings_move_as_one_group_in_one_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &obstacle("box", [20.0, 0.0], &json!({}))).unwrap();

    let before = engine.save().unwrap();

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1, 13], "offset": [1.0, 0.0]}),
    )
    .unwrap();

    assert_eq!(saved(&engine)[0]["obstacle"]["corner"], json!([19.0, -0.5]));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#"{"id":3,"x":1.0,"z":0.0}"#)
    );

    engine.undo().unwrap();

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn obstacles_and_buildings_turn_as_one_group_in_one_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &obstacle("box", [20.0, 0.0], &json!({}))).unwrap();

    let before = engine.save().unwrap();

    // A quarter turn about the origin: (x, z) goes to (-z, x).
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1, 13], "centre": [0.0, 0.0], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(
        saved(&engine)[0]["obstacle"],
        json!({"kind": "box", "corner": [0.5, 18.0], "width": 4.0, "depth": 1.0, "height": 2.0,
            "rotation": 90.0})
    );
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#"{"id":4,"x":-8.0,"z":0.0}"#)
    );

    engine.undo().unwrap();

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn an_obstacle_moved_with_an_opening_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &super::openings::window(8, 2.0)).unwrap();
    apply(&mut engine, &obstacle("box", [20.0, 0.0], &json!({}))).unwrap();

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13, 14], "offset": [1.0, 0.0]})
        ),
        refused(Code::WrongKind, &[14])
    );
}

#[test]
fn a_turned_box_turns_its_corner_about_the_centre_and_adds_to_its_rotation() {
    let mut engine = standing("box", [0.0, 0.0]);

    // About its middle: its corner from the north-west to the north-east.
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [0.0, 0.0], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(
        saved(&engine)[0]["obstacle"],
        json!({"kind": "box", "corner": [0.5, -2.0], "width": 4.0, "depth": 1.0, "height": 2.0,
            "rotation": 90.0})
    );
    assert_eq!(
        json!(engine.read(&[Id(1)]).unwrap().derived[&Id(1)])["along"],
        json!([0.0, 1.0])
    );

    // Stored from 0 to under 360.
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [0.0, 0.0], "angle": -180.0}),
    )
    .unwrap();

    assert_eq!(saved(&engine)[0]["obstacle"]["rotation"], json!(270.0));
    reloads(&engine);
}

#[test]
fn a_tree_turned_in_a_group_goes_round_its_centre_and_has_no_heading() {
    let mut engine = standing("tree", [2.0, 0.0]);

    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [0.0, 0.0], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(
        saved(&engine)[0]["obstacle"],
        json!({"kind": "tree", "crown": "broadleaf", "centre": [0.0, 2.0], "radius": 2.0,
            "height": 8.0})
    );
}

#[test]
fn an_obstacles_sizes_are_resized_by_its_handles_its_corner_or_centre_kept() {
    let mut engine = standing("box", [0.0, 0.0]);
    let resize = |handle: &str, value: f64| json!({"op": "resize", "id": 1, "handle": handle, "value": value});

    for (handle, value) in [("width", 6.0), ("depth", 2.0), ("height", 3.0)] {
        apply(&mut engine, &resize(handle, value)).unwrap();
    }

    assert_eq!(
        saved(&engine)[0]["obstacle"],
        json!({"kind": "box", "corner": [-2.0, -0.5], "width": 6.0, "depth": 2.0, "height": 3.0,
            "rotation": 0.0})
    );
    assert_eq!(
        apply(&mut engine, &resize("radius", 1.0)),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(&mut engine, &resize("width", 0.0)),
        refused(Code::InvalidNumber, &[1])
    );

    let mut hedge = standing("hedge", [0.0, 0.0]);

    apply(&mut hedge, &resize("length", 10.0)).unwrap();
    assert_eq!(saved(&hedge)[0]["obstacle"]["length"], json!(10.0));
    assert_eq!(
        apply(&mut hedge, &resize("width", 1.0)),
        refused(Code::WrongKind, &[1])
    );

    let mut tree = standing("tree", [0.0, 0.0]);

    apply(&mut tree, &resize("radius", 3.0)).unwrap();
    assert_eq!(saved(&tree)[0]["obstacle"]["centre"], json!([0.0, 0.0]));
    // Its crown would reach the ground.
    assert_eq!(
        apply(&mut tree, &resize("height", 6.0)),
        refused(Code::CrownOnGround, &[1])
    );
}

#[test]
fn a_dragged_size_that_breaks_the_rule_keeps_the_last_valid_one() {
    let mut engine = standing("cylinder", [0.0, 0.0]);
    let resize = |value: f64| {
        operation(&json!({"op": "resize", "id": 1, "handle": "radius", "value": value}))
    };

    engine.begin(&resize(0.5)).unwrap();
    assert!(engine.preview(&resize(-1.0)).is_err());
    engine.commit().unwrap();

    assert_eq!(saved(&engine)[0]["obstacle"]["radius"], json!(0.5));
}

#[test]
fn a_deleted_obstacle_goes_and_comes_back_with_undo() {
    let mut engine = standing("hedge", [0.0, 0.0]);
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert_eq!(answer.deleted, [Id(1)]);
    assert_eq!(saved(&engine), serde_json::Value::Null);

    let back = engine.undo().unwrap();

    assert_eq!(back.created, [Id(1)]);
    assert!(back.changed.meshes.contains_key(&Id(1)));
}

#[test]
fn a_duplicated_obstacle_stands_a_metre_east_past_its_original() {
    let mut engine = standing("box", [0.0, 0.0]);

    apply(&mut engine, &obstacle("cylinder", [10.0, 0.0], &json!({}))).unwrap();

    let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": [1, 2]})).unwrap();

    // Together they reach from x = -2 to 10.3: their copies 13.3 m east.
    assert_eq!(answer.created, [Id(3), Id(4)]);
    assert_eq!(saved(&engine)[2]["id"], json!(3));
    assert_eq!(saved(&engine)[2]["obstacle"]["corner"], json!([11.3, -0.5]));
    assert_eq!(saved(&engine)[3]["obstacle"]["centre"], json!([23.3, 0.0]));
}

#[test]
fn an_obstacle_duplicated_with_a_building_stands_past_both() {
    let (mut engine, _) = placed(ReadyRoof::Flachdach);

    // Building 1 holds ids 1 to 11: the box is 12.
    apply(&mut engine, &obstacle("box", [12.0, 4.0], &json!({}))).unwrap();

    let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": [1, 12]})).unwrap();

    // From x = 0 to 14: 15 m east, the box's copy numbered after the building's.
    assert_eq!(answer.created, (13..25).map(Id).collect::<Vec<_>>());
    assert_eq!(saved(&engine)[1]["id"], json!(24));
    assert_eq!(saved(&engine)[1]["obstacle"]["corner"], json!([25.0, 3.5]));
}
