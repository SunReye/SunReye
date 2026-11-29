//! Openings (ADR 35): windows and doors as wall items, added, read, saved and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its eaves 3 m and its ridge 7 m
//! high: the south wall, edge 8, runs east for 10 m under the eave; the west wall, edge 7, runs
//! south for 8 m under a gable that peaks 4 m along.

use serde_json::{Value, json};

use super::placed;
use crate::{Answer, Code, Engine, Id, Operation, ReadyRoof, Refusal};

pub(super) fn apply(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    engine.apply(&operation(call))
}

pub(super) fn operation(call: &Value) -> Operation {
    serde_json::from_value(call.clone()).unwrap()
}

/// An opening of `kind` on the wall over `edge` of part 2, `offset` metres from its start, with
/// the sizes `sized` names and its kind's usual ones for the rest.
pub(super) fn opening(kind: &str, edge: u64, offset: f64, sized: &Value) -> Value {
    let mut object = json!({"kind": "opening", "opening": kind});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": object,
        "place": {"part": 2, "edge": edge, "offset": offset},
    })
}

/// A window in its usual size on the wall over `edge` of part 2.
pub(super) fn window(edge: u64, offset: f64) -> Value {
    opening("window", edge, offset, &json!({}))
}

/// What the engine reads of the element `id`.
pub(super) fn read(engine: &Engine, id: u64) -> Value {
    json!(engine.read(&[Id(id)]).unwrap().derived[&Id(id)])
}

pub(super) fn refused(code: Code, ids: &[u64]) -> Result<Answer, Refusal> {
    Err(Refusal {
        code,
        ids: ids.iter().copied().map(Id).collect(),
    })
}

#[test]
fn a_window_stands_on_its_wall_in_its_usual_size_and_is_saved_with_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &window(8, 2.0)).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert_eq!(
        json!(answer.changed.derived[&Id(13)]),
        json!({
            "kind": "opening", "opening": "window", "part": 2, "edge": 8, "offset": 2.0,
            "width": 1.2, "height": 1.4, "sill": 0.9, "light": "auto",
            // Its lower corner at the wall's start side, and the way the wall runs.
            "at": [2.0, 0.9, 8.0], "along": [1.0, 0.0],
            "needsNewPlace": false
        })
    );
    assert_eq!(read(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(concat!(
        r#""items":[{"kind":"wall","id":13,"part":2,"edge":8,"offset":2.0,"width":1.2,"#,
        r#""object":{"kind":"opening","opening":"window","height":1.4,"sill":0.9}}]"#
    )));
    // Its building keeps its recipe: an opening is no edit of its shape.
    assert!(saved.contains(r#""recipe":{"generator":"readyRoof""#));
    super::reloads(&engine);
}

#[test]
fn each_kind_has_its_usual_size_and_a_sill_left_out_is_0() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let sizes = |engine: &Engine, id: u64| {
        let read = read(engine, id);

        [&read["width"], &read["height"], &read["sill"]].map(|size| size.as_f64().unwrap())
    };

    apply(&mut engine, &opening("frenchWindow", 8, 0.5, &json!({}))).unwrap();
    apply(&mut engine, &opening("frontDoor", 8, 3.0, &json!({}))).unwrap();
    apply(&mut engine, &opening("garageDoor", 8, 5.0, &json!({}))).unwrap();
    apply(
        &mut engine,
        &opening(
            "window",
            10,
            1.0,
            &json!({"width": 2.0, "height": 1.0, "sill": 0.0}),
        ),
    )
    .unwrap();

    assert_eq!(sizes(&engine, 13), [1.8, 2.2, 0.0]);
    assert_eq!(sizes(&engine, 14), [1.0, 2.1, 0.0]);
    assert_eq!(sizes(&engine, 15), [2.5, 2.1, 0.0]);
    assert_eq!(sizes(&engine, 16), [2.0, 1.0, 0.0]);
    // A sill of 0 is left out of the document, and read as 0 again.
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""object":{"kind":"opening","opening":"frontDoor","height":2.1}}"#)
    );
    super::reloads(&engine);
}

#[test]
fn an_opening_without_a_positive_size_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let mut sized = |sizes: Value| apply(&mut engine, &opening("window", 8, 2.0, &sizes));

    for sizes in [
        json!({"width": 0.0}),
        json!({"width": -1.0}),
        json!({"height": 0.0}),
        json!({"sill": -0.1}),
    ] {
        assert_eq!(sized(sizes), refused(Code::InvalidNumber, &[]));
    }

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn an_opening_past_its_walls_ends_is_refused() {
    // The south wall is 10 m long, a window 1.2 m wide.
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &window(8, 8.9)),
        refused(Code::PastWallEnd, &[8])
    );
    assert_eq!(
        apply(&mut engine, &window(8, -0.1)),
        refused(Code::PastWallEnd, &[8])
    );
    assert_eq!(engine.save().unwrap(), before);
    // Up to its end it stands.
    apply(&mut engine, &window(8, 8.8)).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
}

#[test]
fn an_opening_above_its_walls_top_edge_is_refused_under_an_eave_and_under_a_gable() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let tall = |edge: u64, offset: f64, height: f64| {
        opening(
            "window",
            edge,
            offset,
            &json!({"width": 1.0, "height": height, "sill": 1.0}),
        )
    };

    // Under the eave the wall is 3 m high.
    assert_eq!(
        apply(&mut engine, &tall(8, 2.0, 2.1)),
        refused(Code::AboveWallTop, &[8])
    );
    // The gable rises a metre a metre: 1 m along the wall it is 4 m high, in its middle 7 m.
    assert_eq!(
        apply(&mut engine, &tall(7, 1.0, 3.1)),
        refused(Code::AboveWallTop, &[7])
    );
    // Past the ridge the roof falls again: the far corner is what it meets.
    assert_eq!(
        apply(&mut engine, &tall(7, 6.0, 3.1)),
        refused(Code::AboveWallTop, &[7])
    );
    assert_eq!(engine.save().unwrap(), before);

    apply(&mut engine, &tall(8, 2.0, 2.0)).unwrap();
    apply(&mut engine, &tall(7, 1.0, 3.0)).unwrap();
    apply(&mut engine, &tall(7, 6.0, 3.0)).unwrap();
    // Under the ridge it may be 6 m high less the roof's fall to its corners.
    apply(&mut engine, &tall(7, 3.5, 5.5)).unwrap();
    assert!(
        [13, 14, 15, 16]
            .iter()
            .all(|&id| read(&engine, id)["needsNewPlace"] == json!(false))
    );
}

#[test]
fn a_door_off_the_ground_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    for kind in ["frontDoor", "garageDoor"] {
        assert_eq!(
            apply(&mut engine, &opening(kind, 8, 2.0, &json!({"sill": 0.1}))),
            refused(Code::DoorOffGround, &[8])
        );
    }

    assert_eq!(engine.save().unwrap(), before);
    // A French window is a window: it may stand above the floor.
    apply(
        &mut engine,
        &opening("frenchWindow", 8, 2.0, &json!({"sill": 0.5})),
    )
    .unwrap();
}

#[test]
fn an_opening_sharing_wall_with_another_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // From 2 m to 3.2 m along, 0.9 m to 2.3 m up.
    apply(&mut engine, &window(8, 2.0)).unwrap();

    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &window(8, 3.0)),
        refused(Code::OverlappingOpening, &[13])
    );
    assert_eq!(
        apply(&mut engine, &opening("frontDoor", 8, 1.5, &json!({}))),
        refused(Code::OverlappingOpening, &[13])
    );
    assert_eq!(engine.save().unwrap(), before);

    // Side by side, and one above the other, they share none.
    apply(&mut engine, &window(8, 3.2)).unwrap();
    apply(
        &mut engine,
        &opening("window", 8, 2.0, &json!({"height": 0.6, "sill": 2.3})),
    )
    .unwrap();
    // Nor does one in another wall.
    apply(&mut engine, &window(10, 2.0)).unwrap();
}

#[test]
fn an_opening_on_no_part_or_no_wall_of_it_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let on = |part: u64, edge: u64| {
        json!({
            "op": "add",
            "object": {"kind": "opening", "opening": "window"},
            "place": {"part": part, "edge": edge, "offset": 2.0},
        })
    };

    assert_eq!(
        apply(&mut engine, &on(99, 8)),
        refused(Code::UnknownId, &[99])
    );
    // A point is no part, and a face no wall.
    assert_eq!(
        apply(&mut engine, &on(3, 8)),
        refused(Code::WrongKind, &[3])
    );
    assert_eq!(
        apply(&mut engine, &on(2, 11)),
        refused(Code::WrongKind, &[11])
    );
    assert_eq!(
        apply(&mut engine, &on(2, 99)),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(engine.save().unwrap(), before);
}

fn needs_new_place(engine: &Engine, id: u64) -> bool {
    read(engine, id)["needsNewPlace"] == json!(true)
}

#[test]
fn an_eave_lowered_under_a_window_goes_through_and_flags_it_until_undone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Up to 2.3 m, under eaves at 3 m.
    apply(&mut engine, &window(8, 2.0)).unwrap();

    let lowered = json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 2.0});
    let answer = apply(&mut engine, &lowered).unwrap();

    // Told in the answer, and on read.
    assert_eq!(
        json!(answer.changed.derived[&Id(13)])["needsNewPlace"],
        json!(true)
    );
    assert!(needs_new_place(&engine, 13));
    super::reloads(&engine);

    let answer = engine.undo().unwrap();

    assert_eq!(
        json!(answer.changed.derived[&Id(13)])["needsNewPlace"],
        json!(false)
    );
    assert!(!needs_new_place(&engine, 13));
}

#[test]
fn of_two_openings_sharing_wall_the_later_one_needs_a_new_place() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();
    apply(&mut engine, &window(8, 5.0)).unwrap();

    // As another writer may have stored them: the second moved onto the first.
    let moved = engine
        .save()
        .unwrap()
        .replace(r#""offset":5.0"#, r#""offset":2.5"#);

    engine.load(&moved).unwrap();

    assert!(!needs_new_place(&engine, 13));
    assert!(needs_new_place(&engine, 14));
    super::reloads(&engine);
}

#[test]
fn an_opening_across_a_split_stays_on_the_start_piece_and_needs_a_new_place() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The south wall: one from 2 m to 3.2 m, one from 5 m.
    apply(&mut engine, &window(8, 2.0)).unwrap();
    apply(&mut engine, &window(8, 5.0)).unwrap();
    // Split 3 m along: point 15, and the end piece is edge 16.
    engine
        .apply(&super::insert_point::inserted(8, 3.0))
        .unwrap();

    let place = |id: u64| {
        let read = read(&engine, id);

        (
            read["edge"].as_u64().unwrap(),
            read["offset"].as_f64().unwrap(),
        )
    };

    assert_eq!((place(13), needs_new_place(&engine, 13)), ((8, 2.0), true));
    assert_eq!(
        (place(14), needs_new_place(&engine, 14)),
        ((16, 2.0), false)
    );
    super::reloads(&engine);
}

#[test]
fn an_opening_whose_wall_is_deleted_is_kept_needing_a_new_place() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();
    // The part goes with its wall line's edge.
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [8]})).unwrap();

    assert!(!answer.deleted.contains(&Id(13)));
    assert_eq!(
        read(&engine, 13),
        json!({
            "kind": "opening", "opening": "window", "part": 2, "edge": 8, "offset": 2.0,
            "width": 1.2, "height": 1.4, "sill": 0.9, "light": "auto",
            "needsNewPlace": true
        })
    );
    super::reloads(&engine);
}

#[test]
fn a_document_with_an_opening_that_could_not_be_added_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    let saved = engine.save().unwrap();
    let load = |from: &str, to: &str| {
        assert!(saved.contains(from));
        Engine::default().load(&saved.replace(from, to))
    };

    assert_eq!(
        load(r#""height":1.4"#, r#""height":0.0"#),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        load(r#""sill":0.9"#, r#""sill":-0.9"#),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        load(r#""sill":0.9"#, r#""sill":0.9,"glazing":3"#),
        refused(Code::UnknownField, &[])
    );
    assert_eq!(
        load(r#""opening":"window""#, r#""opening":"porthole""#),
        refused(Code::MalformedDocument, &[])
    );
    // One above its wall's top is read: it needs a new place.
    engine
        .load(&saved.replace(r#""height":1.4"#, r#""height":5.0"#))
        .unwrap();
    assert!(needs_new_place(&engine, 13));
}

/// An opening of `kind` added in the first free place on a wall of `on`.
pub(super) fn first_free(kind: &str, on: u64, sized: &Value) -> Value {
    let mut call = opening(kind, 0, 0.0, sized);

    call["place"] = json!({"on": on});

    call
}

/// The edge and offset of the opening `id`.
fn place(engine: &Engine, id: u64) -> (u64, f64) {
    let read = read(engine, id);

    (
        read["edge"].as_u64().unwrap(),
        read["offset"].as_f64().unwrap(),
    )
}

#[test]
fn an_opening_added_on_a_part_takes_the_first_free_place_on_a_wall() {
    // The wall line starts with the west wall, 8 m under its gable.
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut add = |kind: &str, on: u64| {
        let answer = apply(&mut engine, &first_free(kind, on, &json!({}))).unwrap();

        place(&engine, answer.created[0].0)
    };

    // Half a metre off the corner, then 20 cm past the one before.
    assert_eq!(add("window", 2), (7, 0.5));
    assert_eq!(add("window", 2), (7, 1.9));
    // On the building its parts' walls are looked through in order.
    assert_eq!(add("frontDoor", 1), (7, 3.3));
    assert_eq!(add("garageDoor", 1), (7, 4.5));
    // What is left of the wall, half a metre off its end, takes no window: the next wall does.
    assert_eq!(add("window", 2), (8, 0.5));
    assert_eq!(read(&engine, 13)["sill"], json!(0.9));
    assert!((13..=17).all(|id| !needs_new_place(&engine, id)));
}

#[test]
fn the_first_free_place_lies_under_the_walls_top_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let tall = json!({"height": 4.5, "sill": 0.0});

    // The gable is 4.5 m high from 1.5 m along.
    apply(&mut engine, &first_free("window", 2, &tall)).unwrap();
    assert_eq!(place(&engine, 13), (7, 1.5));
}

#[test]
fn an_opening_no_wall_has_room_for_is_not_added() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    // No wall is 12 m long, and none 8 m high.
    assert_eq!(
        apply(
            &mut engine,
            &first_free("window", 2, &json!({"width": 12.0}))
        ),
        refused(Code::NoRoom, &[2])
    );
    assert_eq!(
        apply(
            &mut engine,
            &first_free("window", 1, &json!({"height": 8.0}))
        ),
        refused(Code::NoRoom, &[1])
    );
    assert_eq!(
        apply(&mut engine, &first_free("window", 99, &json!({}))),
        refused(Code::UnknownId, &[99])
    );
    // A face has no wall.
    assert_eq!(
        apply(&mut engine, &first_free("window", 11, &json!({}))),
        refused(Code::WrongKind, &[11])
    );
    assert_eq!(engine.save().unwrap(), before);
}

/// An opening of `kind` added at the wall spot `along` metres along the south wall and `height`
/// above its foot.
pub(super) fn at_spot(kind: &str, along: f64, height: f64) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "opening", "opening": kind},
        "place": {"spot": {"part": 2, "wall": 8, "along": along, "height": height}},
    })
}

#[test]
fn a_window_added_at_the_wall_spot_has_its_middle_under_the_pointer() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut add = |kind: &str, along: f64, height: f64| {
        let answer = apply(&mut engine, &at_spot(kind, along, height)).unwrap();
        let read = read(&engine, answer.created[0].0);

        [&read["offset"], &read["sill"]].map(|value| value.as_f64().unwrap())
    };
    let near = |[offset, sill]: [f64; 2], to: [f64; 2]| {
        super::close(offset, to[0]);
        super::close(sill, to[1]);
    };

    // 1.2 m wide and 1.4 m high about the spot.
    near(add("window", 5.0, 1.5), [4.4, 0.8]);
    // Where the eave would cut it at the pointer's height, at its usual sill.
    near(add("window", 7.0, 2.8), [6.4, 0.9]);
    // Low on the wall it stands on the floor.
    near(add("window", 9.0, 0.3), [8.4, 0.0]);
    // By the wall's end it is kept on the wall.
    near(add("window", 0.2, 1.5), [0.0, 0.8]);
}

#[test]
fn a_door_added_at_the_wall_spot_stands_on_the_ground_under_the_pointer() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &at_spot("frontDoor", 5.0, 1.5)).unwrap();
    apply(&mut engine, &at_spot("frenchWindow", 8.0, 1.5)).unwrap();

    assert_eq!(place(&engine, 13), (8, 4.5));
    assert_eq!(read(&engine, 13)["sill"], json!(0.0));
    assert_eq!(place(&engine, 14), (8, 7.1));
    assert_eq!(read(&engine, 14)["sill"], json!(0.0));
}

#[test]
fn an_opening_that_does_not_fit_at_the_wall_spot_is_not_added_and_never_moved_to_fit() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // From 4.4 m to 5.6 m along.
    apply(&mut engine, &at_spot("window", 5.0, 1.5)).unwrap();

    let before = engine.save().unwrap();

    // Over the other at the pointer's height, though the wall is free beside it.
    assert_eq!(
        apply(&mut engine, &at_spot("window", 6.0, 1.5)),
        refused(Code::OverlappingOpening, &[13])
    );
    assert_eq!(
        apply(&mut engine, &at_spot("frontDoor", 4.0, 1.0)),
        refused(Code::OverlappingOpening, &[13])
    );

    // A wall too short for it.
    let mut wide = at_spot("window", 5.0, 1.5);

    wide["object"]["width"] = json!(10.5);
    assert_eq!(apply(&mut engine, &wide), refused(Code::PastWallEnd, &[8]));
    assert_eq!(engine.save().unwrap(), before);
}

/// An opening on the wall over `edge` of part `part`.
fn on_part(kind: &str, part: u64, edge: u64, offset: f64, sized: &Value) -> Value {
    let mut call = opening(kind, edge, offset, sized);

    call["place"]["part"] = json!(part);

    call
}

/// The Satteldach with a Schleppgaube on its south face: part 13, its west cheek edge 18, its
/// front edge 19, its back edge 21. The face lies 4 m up under its front, 2 m wide at z = 7, and
/// 6 m up under its back; its roof rises from 5 m over its front to meet the face there.
fn dormered() -> Engine {
    let placing = super::place_dormer::dormer(crate::ReadyDormer::Schleppgaube, None);
    let (engine, answer) = super::place_dormer::on_a_satteldach(placing);

    answer.unwrap();

    engine
}

#[test]
fn a_window_stands_in_a_dormers_walls_its_sill_from_the_walls_foot() {
    let mut engine = dormered();
    let small = |sill: f64| json!({"width": 0.4, "height": 0.4, "sill": sill});

    // The front, from (4, 7) east: its foot lies on the face, 4 m up.
    let front = apply(&mut engine, &on_part("window", 13, 19, 0.5, &small(0.2))).unwrap();
    let id = front.created[0];

    assert_eq!(read(&engine, id.0)["at"], json!([4.5, 4.2, 7.0]));
    // The west cheek runs down the face from (4, 5): its foot falls a metre a metre, its top
    // half as fast. The window stands on the foot where that is highest under it.
    let cheek = apply(&mut engine, &on_part("window", 13, 18, 1.3, &small(0.0))).unwrap();
    let at = read(&engine, cheek.created[0].0)["at"].clone();

    super::close(at[0].as_f64().unwrap(), 4.0);
    super::close(at[1].as_f64().unwrap(), 4.7);
    super::close(at[2].as_f64().unwrap(), 6.3);
    assert!(!needs_new_place(&engine, id.0));
    assert!(!needs_new_place(&engine, cheek.created[0].0));

    // The front wall is a metre high; nearer the cheek's start it is lower than the window.
    assert_eq!(
        apply(
            &mut engine,
            &on_part(
                "window",
                13,
                19,
                1.2,
                &json!({"width": 0.4, "height": 0.9, "sill": 0.2})
            )
        ),
        refused(Code::AboveWallTop, &[19])
    );
    assert_eq!(
        apply(&mut engine, &on_part("window", 13, 18, 0.2, &small(0.0))),
        refused(Code::AboveWallTop, &[18])
    );
    // At its back the dormer has no wall.
    assert_eq!(
        apply(&mut engine, &on_part("window", 13, 21, 0.5, &small(0.0))),
        refused(Code::AboveWallTop, &[21])
    );
}

#[test]
fn a_door_stands_only_in_a_wall_whose_foot_is_on_the_ground() {
    let mut engine = dormered();
    let low = json!({"width": 0.8, "height": 0.8});

    assert_eq!(
        apply(&mut engine, &on_part("frontDoor", 13, 19, 0.5, &low)),
        refused(Code::DoorOffGround, &[19])
    );

    // A Flachdach whose part stands 2.5 m up, its walls 3 m high from there.
    let (flat, _) = placed(ReadyRoof::Flachdach);
    let saved = super::standing::standing(&flat.save().unwrap(), 2, r#"{"height":2.5}"#);

    engine.load(&saved).unwrap();
    assert_eq!(
        apply(&mut engine, &opening("garageDoor", 8, 2.0, &json!({}))),
        refused(Code::DoorOffGround, &[8])
    );
    // A window does, its sill from the wall's foot.
    apply(&mut engine, &window(8, 2.0)).unwrap();
    assert_eq!(read(&engine, 12)["at"], json!([2.0, 3.4, 8.0]));
}

#[test]
fn the_first_free_place_on_a_dormer_is_in_a_wall_high_enough() {
    let mut engine = dormered();
    let small = json!({"width": 0.8, "height": 0.5, "sill": 0.1});

    // Its walls are 2 m long: none has room for a usual window half a metre off its corners.
    assert_eq!(
        apply(&mut engine, &first_free("window", 13, &json!({}))),
        refused(Code::NoRoom, &[13])
    );
    // The cheek is too low where a small one would stand: the front takes it.
    let answer = apply(&mut engine, &first_free("window", 13, &small)).unwrap();

    assert_eq!(place(&engine, answer.created[0].0), (19, 0.5));
    // A door goes in no wall of a dormer.
    assert_eq!(
        apply(
            &mut engine,
            &first_free("frontDoor", 13, &json!({"width": 0.8, "height": 0.8}))
        ),
        refused(Code::NoRoom, &[13])
    );
}

#[test]
fn a_copied_building_takes_its_openings_along_and_a_deleted_opening_goes_alone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    let copied = apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})).unwrap();
    let copy = *copied.created.last().unwrap();

    assert_eq!(read(&engine, copy.0)["kind"], json!("opening"));
    assert!(!needs_new_place(&engine, copy.0));

    let deleted = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(deleted.deleted, [Id(13)]);
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""recipe":{"generator":"readyRoof""#)
    );
}
