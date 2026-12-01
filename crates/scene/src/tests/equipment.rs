//! Equipment objects on a wall (ADR 34, 35): an inverter for a device, hung in the first free
//! place on a wall at its kind's usual size, added, read, picked, listed, saved and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z, its eaves 3 m and its ridge 7 m
//! high. Its wall line starts with the west wall, edge 7, which runs south for 8 m along x = 0
//! under a gable; the south wall, edge 8, runs east along z = 8.

use serde_json::{Value, json};

use super::openings::{apply, operation, read, refused, window};
use super::pick::ray;
use super::placed;
use crate::{Code, Engine, Id, ReadyRoof};

/// An inverter for `device` in the first free place on a wall of `on`, as "+" adds it.
pub(super) fn inverter(device: u32, on: u64) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "inverter", "device": device},
        "place": {"on": on},
    })
}

fn close(value: &Value, expected: &[f64]) {
    let values: Vec<f64> = value
        .as_array()
        .unwrap()
        .iter()
        .map(|each| each.as_f64().unwrap())
        .collect();

    assert_eq!(values.len(), expected.len(), "{value}");
    assert!(
        values
            .iter()
            .zip(expected)
            .all(|(one, other)| (one - other).abs() < 1e-9),
        "{value} is not {expected:?}"
    );
}

#[test]
fn an_inverter_hangs_in_the_first_free_place_on_a_wall_at_its_usual_size() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &inverter(7, 1)).unwrap();
    let derived = json!(answer.changed.derived[&Id(13)]);

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert_eq!(
        (&derived["kind"], &derived["equipment"], &derived["device"]),
        (&json!("equipment"), &json!("inverter"), &json!(7))
    );
    assert_eq!((&derived["part"], &derived["edge"]), (&json!(2), &json!(7)));
    // Half a metre off the corner; 50 cm wide, 70 cm high, 20 cm deep.
    assert_eq!(
        [
            &derived["offset"],
            &derived["width"],
            &derived["height"],
            &derived["depth"]
        ],
        [&json!(0.5), &json!(0.5), &json!(0.7), &json!(0.2)]
    );
    // Its middle 1.5 m up, its back 10 cm out of the wall: its back's lower corner at the edge's
    // start side.
    close(&derived["at"], &[-0.1, 1.15, 0.5]);
    close(&derived["along"], &[0.0, 1.0]);
    close(&derived["out"], &[-1.0, 0.0]);
    // Its label's anchor 1 m above the ridge, over its middle.
    close(&derived["label"], &[-0.2, 8.0, 0.75]);
    assert_eq!(derived["needsNewPlace"], json!(false));
    assert!(answer.changed.meshes.contains_key(&Id(13)));
    assert_eq!(read(&engine, 13), derived);
    assert!(engine.save().unwrap().contains(concat!(
        r#"{"kind":"wall","id":13,"part":2,"edge":7,"offset":0.5,"width":0.5,"#,
        r#""object":{"kind":"equipment","equipment":"inverter","device":7}}"#
    )));
    super::reloads(&engine);
}

#[test]
fn on_a_low_wall_an_inverter_hangs_at_half_the_eave() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    engine
        .apply(&super::resize::resize(
            r#""id":1,"handle":"eaveHeight","part":2,"value":2.4"#,
        ))
        .unwrap();
    apply(&mut engine, &inverter(7, 1)).unwrap();

    // Its middle 1.2 m up: 2.4 m ÷ 2.
    close(&read(&engine, 13)["at"], &[-0.1, 0.85, 0.5]);
}

#[test]
fn a_second_inverter_for_one_device_is_refused_naming_the_one_that_stands() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &inverter(7, 1)),
        refused(Code::DevicePlaced, &[13])
    );
    assert_eq!(engine.save().unwrap(), before);
    // Another device's hangs apart from it: 20 cm past it.
    apply(&mut engine, &inverter(8, 1)).unwrap();
    assert_eq!(read(&engine, 14)["offset"], json!(1.2));
}

#[test]
fn an_inverter_is_judged_alone_an_opening_beside_it_is_not_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    // A window across it, 0.9 m to 2.3 m up on the west wall.
    apply(&mut engine, &window(7, 0.2)).unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(false));
}

#[test]
fn an_inverter_past_its_walls_end_is_refused_and_it_is_never_resized() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let at = |offset: f64| {
        json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
            "place": {"part": 2, "edge": 8, "offset": offset},
        })
    };

    // The south wall is 10 m long.
    assert_eq!(
        apply(&mut engine, &at(9.6)),
        refused(Code::PastWallEnd, &[8])
    );
    apply(&mut engine, &at(9.5)).unwrap();
    let before = engine.save().unwrap();

    assert_eq!(
        engine.apply(&super::resize::resize(
            r#""id":13,"handle":"width","value":0.8"#
        )),
        refused(Code::WrongKind, &[13])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn delete_removes_an_inverter_and_one_step_undoes_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let bare = engine.save().unwrap();

    apply(&mut engine, &inverter(7, 1)).unwrap();
    let hung = engine.save().unwrap();
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(answer.deleted, vec![Id(13)]);
    assert_eq!(
        engine.save().unwrap(),
        bare.replace(r#""nextId":13"#, r#""nextId":14"#)
    );
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), hung);
}

#[test]
fn a_copy_of_its_building_or_part_leaves_an_inverter_out_and_it_is_not_copied_alone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "duplicate", "ids": [13]})),
        refused(Code::WrongKind, &[13])
    );

    for ids in [json!([1]), json!([2])] {
        let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": ids})).unwrap();
        let inverters = engine
            .elements()
            .into_iter()
            .filter(|element| element.kind == crate::Kind::Inverter)
            .count();

        assert_eq!(inverters, 1, "{ids}: {:?}", answer.created);
        engine.undo().unwrap();
    }
}

#[test]
fn an_inverter_shades_nothing() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    let shading = engine.shading().unwrap();

    assert!(shading.faces.iter().all(|face| face.id != Id(13)));
}

#[test]
fn a_ray_strikes_an_inverter_and_the_elements_list_it_with_its_device() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    // From the west, at its middle.
    let hit = engine
        .pick(&ray([-5.0, 1.5, 0.75], [1.0, 0.0, 0.0]))
        .unwrap()
        .unwrap();
    let listed = engine
        .elements()
        .into_iter()
        .find(|element| element.id == Id(13))
        .unwrap();

    assert_eq!(
        (json!(hit.kind), hit.id, hit.part, hit.building),
        (json!("inverter"), Id(13), Id(2), Id(1))
    );
    assert_eq!(
        json!(listed),
        json!({"id": 13, "kind": "inverter", "building": 1, "part": 2, "device": 7})
    );
}

#[test]
fn a_document_with_two_inverters_for_one_device_is_refused_and_one_reads_its_kind_s_width() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    apply(&mut engine, &inverter(8, 1)).unwrap();
    let saved = engine.save().unwrap();
    let mut loaded = Engine::default();

    assert_eq!(
        loaded
            .load(&saved.replace(r#""device":8"#, r#""device":7"#))
            .map(|_| ()),
        Err(crate::Refusal {
            code: Code::DevicePlaced,
            ids: vec![Id(14)]
        })
    );
    // Its width is its kind's, whatever was stored: a size changed later opens every document.
    loaded
        .load(&saved.replace(r#""offset":1.2,"width":0.5"#, r#""offset":1.2,"width":0.6"#))
        .unwrap();
    assert_eq!(read(&loaded, 14)["width"], json!(0.5));
    assert_eq!(
        loaded
            .load(&saved.replace(r#""equipment":"inverter""#, r#""equipment":"toaster""#))
            .map(|_| ()),
        Err(crate::Refusal {
            code: Code::MalformedDocument,
            ids: vec![]
        })
    );
}

/// An inverter for device 7 on the south wall (edge 8, 10 m long) `offset` metres along: 13.
fn south(offset: f64) -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
            "place": {"part": 2, "edge": 8, "offset": offset},
        }),
    )
    .unwrap();

    engine
}

fn moved(offset: [f64; 2], up: f64) -> Value {
    json!({"op": "move", "ids": [13], "offset": offset, "up": up})
}

#[test]
fn a_move_slides_an_inverter_along_its_wall_only_and_one_undo_takes_it_back() {
    let mut engine = south(2.0);
    let hung = engine.save().unwrap();
    let height = read(&engine, 13)["at"][1].as_f64().unwrap();
    // The south wall runs east: what goes north moves it nowhere, and it goes up no wall.
    let answer = apply(&mut engine, &moved([1.5, 4.0], 0.7)).unwrap();
    let derived = json!(answer.changed.derived[&Id(13)]);

    assert_eq!(derived["offset"], json!(3.5));
    assert_eq!(derived["at"][1], json!(height));
    assert_eq!(answer.changed.derived.keys().collect::<Vec<_>>(), [&Id(13)]);
    assert!(answer.changed.meshes.contains_key(&Id(13)));
    super::reloads(&engine);
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), hung);
}

#[test]
fn a_move_past_its_walls_end_is_refused_naming_it_and_the_wall_and_changes_nothing() {
    let mut engine = south(2.0);
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &moved([8.0, 0.0], 0.0)),
        refused(Code::PastWallEnd, &[13, 8])
    );
    assert_eq!(
        apply(&mut engine, &moved([-2.5, 0.0], 0.0)),
        refused(Code::PastWallEnd, &[13, 8])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dragged_inverter_stops_at_its_walls_ends_and_a_cancel_leaves_the_document_byte_identical() {
    let mut engine = south(2.0);
    let before = engine.save().unwrap();

    engine.begin(&operation(&moved([0.0, 0.0], 0.0))).unwrap();

    let mut preview = |offset: f64| {
        let answer = engine
            .preview(&operation(&moved([offset, 0.0], 0.0)))
            .unwrap();

        json!(answer.changed.derived[&Id(13)])
    };

    assert_eq!(preview(20.0)["offset"], json!(9.5));
    assert_eq!(preview(-20.0)["offset"], json!(0.0));
    assert_eq!(preview(1.0)["offset"], json!(3.0));
    engine.cancel().unwrap();
    assert_eq!(engine.save().unwrap(), before);
    assert_eq!(read(&engine, 13)["offset"], json!(2.0));

    engine.begin(&operation(&moved([0.0, 0.0], 0.0))).unwrap();
    engine.preview(&operation(&moved([1.0, 0.0], 0.0))).unwrap();
    engine.commit().unwrap();
    assert_eq!(read(&engine, 13)["offset"], json!(3.0));
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn an_inverter_cannot_be_turned_or_sized() {
    let mut engine = south(2.0);
    let before = engine.save().unwrap();

    for handle in ["width", "height", "sill", "depth"] {
        assert_eq!(
            engine.apply(&operation(
                &json!({"op": "resize", "id": 13, "handle": handle, "value": 1.0})
            )),
            refused(Code::WrongKind, &[13])
        );
    }

    let turned = engine.apply(&operation(
        &json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": 45.0}),
    ));

    assert!(turned.is_err(), "{turned:?}");
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_split_edge_keeps_an_inverters_offset_on_the_piece_it_stands_on() {
    let mut engine = south(5.0);
    // The south wall split 4 m along: point 14, and the end piece is edge 15.
    engine
        .apply(&super::insert_point::inserted(8, 4.0))
        .unwrap();
    let derived = read(&engine, 13);

    assert_eq!(
        (&derived["edge"], &derived["offset"]),
        (&json!(15), &json!(1.0))
    );
    assert_eq!(derived["needsNewPlace"], json!(false));
    super::reloads(&engine);
}

#[test]
fn an_inverter_across_a_split_needs_a_new_place_and_save_does_not_refuse_it() {
    let mut engine = south(3.8);

    engine
        .apply(&super::insert_point::inserted(8, 4.0))
        .unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert!(engine.save().is_ok());
    assert_eq!(engine.unplaced().unwrap(), Vec::<Id>::new());
    super::reloads(&engine);
}

#[test]
fn a_deleted_point_adds_the_kept_edges_length_to_an_inverter_that_stood_on_the_other() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The south wall in two pieces: edge 8 for 4 m, then edge 14.
    engine
        .apply(&super::insert_point::inserted(8, 4.0))
        .unwrap();
    for (device, edge, offset) in [(7, 8, 1.0), (8, 14, 2.0)] {
        apply(
            &mut engine,
            &json!({
                "op": "add",
                "object": {"kind": "equipment", "equipment": "inverter", "device": device},
                "place": {"part": 2, "edge": edge, "offset": offset},
            }),
        )
        .unwrap();
    }

    engine.apply(&super::delete_point::deleted(13)).unwrap();

    assert_eq!(read(&engine, 16)["edge"], json!(8));
    assert_eq!(read(&engine, 16)["offset"], json!(6.0));
    assert_eq!(read(&engine, 16)["needsNewPlace"], json!(false));
    super::reloads(&engine);
}

#[test]
fn an_inverter_whose_wall_or_part_is_deleted_is_kept_and_needs_a_new_place() {
    let mut engine = south(2.0);
    let answer = engine
        .apply(&operation(&json!({"op": "delete", "ids": [8]})))
        .unwrap();

    // The wall goes, and with it the part.
    assert!(answer.deleted.contains(&Id(2)) && !answer.deleted.contains(&Id(13)));
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 13)["at"], json!(null));
    assert!(engine.save().is_ok());
    super::reloads(&engine);
}
