//! Balconies (ADR 35): a slab out from a wall at a height, with a railing on its three free
//! sides, as a wall item: added, read, saved and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its eaves 3 m and its ridge 7 m
//! high: the south wall, edge 8, runs east for 10 m along z = 8 under the eave; the west wall,
//! edge 7, runs south for 8 m under a gable that peaks 4 m along.

use serde_json::{Value, json};

use super::openings::{apply, opening, read, refused, window};
use super::placed;
use crate::{Code, Engine, Id, ReadyRoof};

/// A balcony on the wall over `edge` of part 2, `offset` metres from its start, with the sizes
/// `sized` names and the usual ones for the rest.
pub(super) fn balcony(edge: u64, offset: f64, sized: &Value) -> Value {
    let mut object = json!({"kind": "balcony"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": object,
        "place": {"part": 2, "edge": edge, "offset": offset},
    })
}

#[test]
fn a_balcony_stands_on_its_wall_in_its_usual_size_and_is_saved_with_its_kind() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(answer.created, vec![Id(13)]);
    assert_eq!(
        json!(answer.changed.derived[&Id(13)]),
        json!({
            "kind": "balcony", "part": 2, "edge": 8, "offset": 2.0,
            "width": 3.0, "floor": 2.8, "depth": 1.2, "railing": 1.0,
            // Its floor's corner on the wall at the wall's start side, the way the wall runs
            // and the way out of it.
            "at": [2.0, 2.8, 8.0], "along": [1.0, 0.0], "out": [0.0, 1.0],
            "needsNewPlace": false
        })
    );
    assert_eq!(read(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(concat!(
        r#""items":[{"kind":"wall","id":13,"part":2,"edge":8,"offset":2.0,"width":3.0,"#,
        r#""object":{"kind":"balcony","floor":2.8,"depth":1.2,"railing":1.0}}]"#
    )));
    assert!(saved.contains(r#""recipe":{"generator":"readyRoof""#));
    super::reloads(&engine);
}

#[test]
fn a_balcony_without_a_positive_width_depth_or_floor_or_with_a_railing_under_0_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    for sized in [
        json!({"width": 0.0}),
        json!({"depth": 0.0}),
        json!({"floor": 0.0}),
        json!({"floor": -1.0}),
        json!({"railing": -0.1}),
    ] {
        assert_eq!(
            apply(&mut engine, &balcony(8, 2.0, &sized)),
            refused(Code::InvalidNumber, &[]),
            "{sized}"
        );
    }

    assert_eq!(engine.save().unwrap(), before);
    // A railing of 0 is none: the slab alone.
    apply(&mut engine, &balcony(8, 2.0, &json!({"railing": 0.0}))).unwrap();
}

#[test]
fn a_balcony_past_its_wall_s_ends_or_with_its_floor_above_its_top_edge_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        apply(&mut engine, &balcony(8, 7.5, &json!({}))),
        refused(Code::PastWallEnd, &[8])
    );
    assert_eq!(
        apply(&mut engine, &balcony(8, -0.5, &json!({}))),
        refused(Code::PastWallEnd, &[8])
    );
    // The eave is 3 m up; its railing may rise past it, out of the wall.
    assert_eq!(
        apply(&mut engine, &balcony(8, 2.0, &json!({"floor": 3.1}))),
        refused(Code::AboveWallTop, &[8])
    );
    apply(&mut engine, &balcony(8, 2.0, &json!({"floor": 3.0}))).unwrap();
    // Under the gable the west wall is 5 m high at its middle.
    apply(&mut engine, &balcony(7, 2.5, &json!({"floor": 4.5}))).unwrap();
}

#[test]
fn a_balcony_is_not_added_on_an_open_part() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    super::set::set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(
        apply(&mut engine, &balcony(8, 2.0, &json!({}))),
        refused(Code::OpenPart, &[2])
    );
}

#[test]
fn a_balcony_whose_slab_crosses_an_opening_is_refused_and_an_opening_across_its_slab_too() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The window from 2 m to 3.2 m along, 0.9 m to 2.3 m up.
    apply(&mut engine, &window(8, 2.0)).unwrap();

    // Its slab from 2.2 m to 2.4 m crosses the window's top.
    assert_eq!(
        apply(&mut engine, &balcony(8, 1.0, &json!({"floor": 2.4}))),
        refused(Code::OverlappingOpening, &[13])
    );
    // Its slab from 0.7 m to 0.9 m: the window stands behind it on its floor.
    apply(&mut engine, &balcony(8, 1.0, &json!({"floor": 0.9}))).unwrap();
    // A slab from 2.3 m up lies over the window.
    apply(&mut engine, &balcony(8, 1.0, &json!({"floor": 2.5}))).unwrap();

    // Balcony 16 at 2.8 m on the south wall's east half; a window from 1.5 m to 2.9 m under it
    // crosses its slab, and one from 0.9 m does not.
    apply(&mut engine, &balcony(8, 6.0, &json!({}))).unwrap();
    assert_eq!(
        apply(
            &mut engine,
            &opening("window", 8, 7.0, &json!({"sill": 1.5}))
        ),
        refused(Code::OverlappingBalcony, &[16])
    );
    apply(
        &mut engine,
        &opening("window", 8, 7.0, &json!({"height": 1.2})),
    )
    .unwrap();
    // A French window, its sill at the floor, stands behind it.
    apply(&mut engine, &opening("frenchWindow", 7, 4.0, &json!({}))).unwrap();
    super::reloads(&engine);
}

#[test]
fn balconies_stack_and_one_overlapping_another_between_slab_underside_and_railing_top_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // From 2.6 m to 3.8 m up, 2 m to 5 m along.
    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    // From 0.8 m to 2 m: under it.
    apply(&mut engine, &balcony(8, 3.0, &json!({"floor": 1.0}))).unwrap();
    // From 2 m to 3.2 m: on the railing below, its own reaching into the slab above.
    assert_eq!(
        apply(&mut engine, &balcony(8, 4.0, &json!({"floor": 2.2}))),
        refused(Code::OverlappingBalcony, &[13])
    );
    // Side by side they share no wall.
    apply(&mut engine, &balcony(8, 5.0, &json!({"width": 2.0}))).unwrap();
    super::reloads(&engine);
}

#[test]
fn a_geometry_edit_that_leaves_a_balcony_breaking_its_rule_flags_it_needing_a_new_place() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    // The eaves lowered under its floor: the edit goes through, the balcony needs a new place.
    let lowered = json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 2.5});

    apply(&mut engine, &lowered).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));

    engine.undo().unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));

    // Its part marked open: no wall stands for it.
    super::set::set(&mut engine, &[2], "open", Some("true")).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(engine.read(&[Id(13)]).unwrap().meshes.len(), 0);
}

#[test]
fn a_balcony_added_at_a_wall_spot_has_its_middle_there_and_a_floor_its_wall_holds() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let at = |along: f64, height: f64| {
        json!({
            "op": "add",
            "object": {"kind": "balcony"},
            "place": {"spot": {"part": 2, "wall": 8, "along": along, "height": height}},
        })
    };

    let at_wall = |wall: u64, along: f64| {
        json!({
            "op": "add",
            "object": {"kind": "balcony"},
            "place": {"spot": {"part": 2, "wall": wall, "along": along, "height": 1.0}},
        })
    };

    // The finger's height does not raise it. The wall is 3 m high: its railing stays under the
    // top edge, its floor 2 m up (#953).
    apply(&mut engine, &at(5.0, 0.5)).unwrap();
    assert_eq!(
        [&read(&engine, 13)["offset"], &read(&engine, 13)["floor"]],
        [&json!(3.5), &json!(2.0)]
    );
    // Near the wall's end it is kept on the wall.
    apply(&mut engine, &at(9.5, 1.0)).unwrap();
    assert_eq!(read(&engine, 14)["offset"], json!(7.0));

    // Over a window it is refused, never moved along.
    engine.undo().unwrap();
    engine.undo().unwrap();
    apply(
        &mut engine,
        &opening("window", 8, 4.0, &json!({"sill": 1.5, "height": 1.3})),
    )
    .unwrap();
    assert_eq!(
        apply(&mut engine, &at(5.0, 1.0)),
        refused(Code::OverlappingOpening, &[15])
    );

    // On the west gable, its edge 3.75 m high at the balcony's near end: as high as keeps the
    // railing under it, down to the decimetre.
    let gable = apply(&mut engine, &at_wall(7, 2.25)).unwrap();
    assert_eq!(
        json!(gable.changed.derived[&gable.created[0]])["floor"],
        json!(2.7)
    );
}

#[test]
fn a_balcony_added_on_a_building_takes_the_first_free_place_on_its_walls() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let on = json!({"op": "add", "object": {"kind": "balcony"}, "place": {"on": 1}});

    // The west wall first, half a metre off its start, where the gable's edge is 3.5 m high
    // at its near end: its railing stays under it (#953).
    apply(&mut engine, &on).unwrap();
    assert_eq!(
        [
            &read(&engine, 13)["edge"],
            &read(&engine, 13)["offset"],
            &read(&engine, 13)["floor"]
        ],
        [&json!(7), &json!(0.5), &json!(2.5)]
    );
    // The next 20 cm on, beside it, under the gable's peak: its usual 2.8 m.
    apply(&mut engine, &on).unwrap();
    assert_eq!(
        [&read(&engine, 14)["offset"], &read(&engine, 14)["floor"]],
        [&json!(3.7), &json!(2.8)]
    );
}

#[test]
fn a_balcony_whose_lowered_slab_would_cross_a_window_keeps_the_usual_floor_over_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let spot = json!({"spot": {"part": 2, "wall": 8, "along": 5.0, "height": 1.0}});

    // A window in its usual size, 0.9 m to 2.3 m up, under the balcony's middle: a slab at 2 m
    // would cross it, one at 2.8 m stands over it.
    apply(&mut engine, &opening("window", 8, 4.0, &json!({}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "balcony"}, "place": spot}),
    )
    .unwrap();

    assert_eq!(read(&engine, 14)["floor"], json!(2.8));
}

#[test]
fn a_balcony_sent_with_a_floor_keeps_it_wherever_it_is_added() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let spot = json!({"spot": {"part": 2, "wall": 8, "along": 5.0, "height": 1.0}});

    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "balcony", "floor": 2.8}, "place": spot}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "balcony", "floor": 2.6}, "place": {"on": 1}}),
    )
    .unwrap();
    // Placed where it was asked for, its floor the usual one.
    apply(&mut engine, &balcony(10, 2.0, &json!({}))).unwrap();

    assert_eq!(read(&engine, 13)["floor"], json!(2.8));
    assert_eq!(read(&engine, 14)["floor"], json!(2.6));
    assert_eq!(read(&engine, 15)["floor"], json!(2.8));
}

fn moved(id: u64, offset: [f64; 2], up: f64) -> Value {
    json!({"op": "move", "ids": [id], "offset": offset, "up": up})
}

fn sized(id: u64, handle: &str, value: f64) -> Value {
    json!({"op": "resize", "id": id, "handle": handle, "value": value})
}

/// Its offset, width, floor, depth and railing.
fn sizes(engine: &Engine, id: u64) -> [f64; 5] {
    let read = read(engine, id);

    // To the micrometre.
    ["offset", "width", "floor", "depth", "railing"]
        .map(|name| (read[name].as_f64().unwrap() * 1e6).round() / 1e6)
}

#[test]
fn a_balcony_moves_along_its_wall_and_up_and_down_it_and_is_sized_by_its_handles() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    // Along the wall as far as the offset goes that way: across it, nothing.
    apply(&mut engine, &moved(13, [1.0, 3.0], -0.8)).unwrap();
    assert_eq!(sizes(&engine, 13), [3.0, 3.0, 2.0, 1.2, 1.0]);

    apply(&mut engine, &sized(13, "width", 2.5)).unwrap();
    apply(&mut engine, &sized(13, "depth", 1.5)).unwrap();
    apply(&mut engine, &sized(13, "railing", 1.1)).unwrap();
    apply(&mut engine, &sized(13, "floor", 2.5)).unwrap();
    assert_eq!(sizes(&engine, 13), [3.0, 2.5, 2.5, 1.5, 1.1]);
    super::reloads(&engine);
}

#[test]
fn a_balcony_has_no_height_or_sill_and_an_opening_no_depth_railing_or_floor() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();
    apply(&mut engine, &window(10, 2.0)).unwrap();

    for handle in ["height", "sill"] {
        assert_eq!(
            apply(&mut engine, &sized(13, handle, 1.0)),
            refused(Code::WrongKind, &[13])
        );
    }

    for handle in ["depth", "railing", "floor"] {
        assert_eq!(
            apply(&mut engine, &sized(14, handle, 1.0)),
            refused(Code::WrongKind, &[14])
        );
    }
}

#[test]
fn a_typed_balcony_size_that_breaks_its_rule_is_refused_naming_it_first() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    assert_eq!(
        apply(&mut engine, &sized(13, "floor", 3.2)),
        refused(Code::AboveWallTop, &[13, 8])
    );
    assert_eq!(
        apply(&mut engine, &sized(13, "depth", 0.0)),
        refused(Code::InvalidNumber, &[13])
    );
    assert_eq!(
        apply(&mut engine, &sized(13, "width", 9.0)),
        refused(Code::PastWallEnd, &[13, 8])
    );
}

#[test]
fn a_dragged_balcony_stops_at_its_wall_s_ends_and_its_floor_under_the_top_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();
    engine
        .begin(&super::openings::operation(&moved(13, [0.0, 0.0], 0.0)))
        .unwrap();

    let mut preview = |offset: [f64; 2], up: f64| {
        let answer = engine
            .preview(&super::openings::operation(&moved(13, offset, up)))
            .unwrap();

        json!(answer.changed.derived[&Id(13)])
    };

    assert_eq!(preview([20.0, 0.0], 0.0)["offset"], json!(7.0));
    assert_eq!(preview([-20.0, 0.0], 0.0)["offset"], json!(0.0));
    super::close(preview([0.0, 0.0], 5.0)["floor"].as_f64().unwrap(), 3.0);
    // Its slab stays off the ground.
    super::close(preview([0.0, 0.0], -5.0)["floor"].as_f64().unwrap(), 0.2);
    engine.commit().unwrap();
}

fn duplicated(ids: &[u64]) -> Value {
    json!({"op": "duplicate", "ids": ids})
}

#[test]
fn a_duplicated_balcony_takes_the_first_free_place_to_its_right_on_its_wall() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &balcony(8, 1.0, &json!({"width": 2.0, "railing": 0.9})),
    )
    .unwrap();

    // From 1 m to 3 m: the copy 20 cm on, its sizes the same.
    let answer = apply(&mut engine, &duplicated(&[13])).unwrap();

    assert_eq!(answer.created, vec![Id(14)]);
    assert_eq!(sizes(&engine, 14), [3.2, 2.0, 2.8, 1.2, 0.9]);
    // A window in the way to its right: past it.
    apply(
        &mut engine,
        &opening("window", 8, 5.3, &json!({"sill": 2.0, "height": 0.9})),
    )
    .unwrap();
    apply(&mut engine, &duplicated(&[14])).unwrap();
    assert_eq!(sizes(&engine, 16)[0], 6.7);
    super::reloads(&engine);
}

#[test]
fn a_duplicate_with_no_room_to_the_right_takes_the_first_free_place_and_none_without_room() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Near the south wall's east end.
    apply(&mut engine, &balcony(8, 6.5, &json!({}))).unwrap();
    apply(&mut engine, &duplicated(&[13])).unwrap();
    assert_eq!(sizes(&engine, 14)[0], 0.5);

    // The wall full: nothing is copied, and why is said.
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &duplicated(&[13])),
        refused(Code::NoRoom, &[13])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_balcony_is_duplicated_alone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 1.0, &json!({}))).unwrap();

    assert_eq!(
        apply(&mut engine, &duplicated(&[13, 1])),
        refused(Code::WrongKind, &[1])
    );
}

#[test]
fn a_dragged_slide_leaves_a_balcony_s_sizes_as_they_were() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Shallower than a drag may size it, and without a railing.
    apply(
        &mut engine,
        &balcony(8, 2.0, &json!({"depth": 0.3, "railing": 0.0})),
    )
    .unwrap();
    engine
        .begin(&super::openings::operation(&moved(13, [1.0, 0.0], 0.0)))
        .unwrap();
    engine.commit().unwrap();

    assert_eq!(sizes(&engine, 13), [3.0, 3.0, 2.8, 0.3, 0.0]);
}
