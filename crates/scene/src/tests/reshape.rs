//! Reshape (ADR 30, amended 2026-12-02, spec #1031): a generated building made again with another
//! ready roof, or with its ridge turned a quarter, over the same rectangle. On `placed`'s 10 m by
//! 8 m house: building 1, part 2, points 3 to 6, edges 7 to 10 (west, south, east, north), faces
//! from 11.

use serde_json::{Value, json};

use super::lay_row::{tap, typed};
use super::openings::{apply, read, window};
use super::roof_from_lines::faces;
use super::{close, placed, roof};
use crate::{Code, Derived, Engine, Id, Operation, PlaceRoof, ReadyRoof, Refusal, Warning};

fn reshape(engine: &mut Engine, roof: &str) -> Result<crate::Answer, Refusal> {
    apply(
        engine,
        &json!({"op": "reshape", "building": 1, "roof": roof}),
    )
}

fn turn_ridge(engine: &mut Engine) -> Result<crate::Answer, Refusal> {
    apply(
        engine,
        &json!({"op": "reshape", "building": 1, "turnRidge": true}),
    )
}

/// What building 1 looks like, whatever its ids.
fn look(engine: &Engine) -> Vec<(i64, i64, Vec<[i64; 3]>)> {
    faces(&engine.read(&[Id(1)]).unwrap())
}

#[test]
fn a_building_is_made_again_with_another_ready_roof_as_one_undo_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let scene = |engine: &Engine| {
        serde_json::from_str::<Value>(&engine.save().unwrap()).unwrap()["scene"].clone()
    };
    let before = scene(&engine);

    reshape(&mut engine, "walmdach").unwrap();

    assert_eq!(look(&engine), look(&placed(ReadyRoof::Walmdach).0));

    engine.undo().unwrap();

    assert_eq!(scene(&engine), before);
}

#[test]
fn the_roof_a_reshape_makes_is_the_one_its_generator_makes_for_every_ready_roof() {
    // The Satteldach's 45° where the kind takes one pitch, else its top.
    let made = |other: ReadyRoof| {
        let mut engine = Engine::default();
        let by_pitch = PlaceRoof {
            top: 0.0,
            pitch: Some(45.0),
            ..roof(other)
        };

        if engine.apply(&Operation::PlaceRoof(by_pitch)).is_err() {
            engine.apply(&Operation::PlaceRoof(roof(other))).unwrap();
        }

        look(&engine)
    };

    for (name, other) in [
        ("pultdach", ReadyRoof::Pultdach),
        ("flachdach", ReadyRoof::Flachdach),
        ("zeltdach", ReadyRoof::Zeltdach),
        ("mansarddach", ReadyRoof::Mansarddach),
        ("krueppelwalmdach", ReadyRoof::Krueppelwalmdach),
    ] {
        let (mut engine, _) = placed(ReadyRoof::Satteldach);

        reshape(&mut engine, name).unwrap();

        assert_eq!(look(&engine), made(other), "{name}");
    }
}

#[test]
fn a_reshape_keeps_the_outline_the_eave_height_the_name_and_the_colours() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [1], "property": "name", "value": "Haus"}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [2], "property": "roofColour", "value": "#a5452c"}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [2], "property": "wallColour", "value": "#ede3c8"}),
    )
    .unwrap();

    let answer = reshape(&mut engine, "pultdach").unwrap();

    assert!(
        answer.created.iter().all(|id| id.0 > 12),
        "{:?}",
        answer.created
    );

    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let building = &saved["scene"]["buildings"][0];

    assert_eq!(building["name"], json!("Haus"));
    assert_eq!(building["parts"][0]["roofColour"], json!("#a5452c"));
    assert_eq!(building["parts"][0]["wallColour"], json!("#ede3c8"));
    assert_eq!(building["parts"][0]["eaveHeight"], json!(3.0));
    assert_eq!(read(&engine, 2)["eaveHeight"], json!(3.0));
    assert_eq!(
        read(&engine, 3),
        json!({"kind": "point", "x": 0.0, "z": 0.0})
    );
    assert_eq!(
        read(&engine, 5),
        json!({"kind": "point", "x": 10.0, "z": 8.0})
    );
}

#[test]
fn a_reshape_keeps_an_edges_overhang_and_an_item_on_a_wall_that_stays() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &json!({"op": "setOverhang", "edge": 8, "overhang": 0.8}),
    )
    .unwrap();

    let item = apply(&mut engine, &window(8, 2.0)).unwrap().created[0];

    reshape(&mut engine, "walmdach").unwrap();

    let moved = read(&engine, item.0);

    assert_eq!(moved["needsNewPlace"], json!(false));
    assert_eq!(moved["edge"], json!(8));
    assert_eq!(moved["offset"], json!(2.0));

    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let side = &saved["scene"]["buildings"][0]["parts"][0]["wallLine"][1];

    assert_eq!(side["edge"], json!(8));
    assert_eq!(side["overhang"], json!(0.8));
}

#[test]
fn an_item_on_a_wall_that_goes_needs_a_new_place() {
    let (mut engine, _) = placed(ReadyRoof::Krueppelwalmdach);
    // The gabled part's first wall: the west gable's short piece, 2 m from the corner.
    let item = apply(
        &mut engine,
        &json!({"op": "addWallItem", "part": 2, "edge": 13, "offset": 0.2, "width": 1.0}),
    )
    .unwrap()
    .created[0];

    assert_eq!(read(&engine, item.0)["needsNewPlace"], json!(false));

    reshape(&mut engine, "satteldach").unwrap();

    assert_eq!(read(&engine, item.0)["needsNewPlace"], json!(true));
}

#[test]
fn a_module_on_a_face_that_goes_is_removed_in_the_same_step_and_the_answer_says_how_many() {
    let mut engine = typed();

    // Face 11 stays a Pultdach's face; face 12, its other slope, goes.
    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();
    apply(&mut engine, &tap(12, [5.0, 1.5])).unwrap();
    apply(&mut engine, &tap(12, [7.0, 1.5])).unwrap();

    let held = |engine: &Engine| super::module_places::modules(engine);
    let before = held(&engine);

    assert_eq!(before.len(), 3, "{before:?}");

    let answer = reshape(&mut engine, "pultdach").unwrap();
    let after = held(&engine);

    assert_eq!(after, [before[0]]);

    let lost: Vec<Id> = before[1..].to_vec();

    assert_eq!(
        answer.warnings,
        [Warning {
            code: Code::ModulesRemoved,
            ids: lost.clone(),
        }]
    );
    assert!(lost.iter().all(|id| answer.deleted.contains(id)));

    engine.undo().unwrap();

    assert_eq!(held(&engine), before, "one step brings them back");
}

#[test]
fn nothing_is_removed_where_every_face_a_module_lies_on_stays() {
    let mut engine = typed();

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    let answer = reshape(&mut engine, "walmdach").unwrap();

    assert!(answer.warnings.is_empty(), "{:?}", answer.warnings);
    assert_eq!(super::module_places::modules(&engine).len(), 1);
}

#[test]
fn a_building_without_generator_arguments_is_refused_with_a_code() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "drawRectangle", "corners": [[0.0, 0.0], [4.0, 3.0]], "eaveHeight": 3.0}),
    )
    .unwrap();

    let before = engine.save().unwrap();

    assert_eq!(
        reshape(&mut engine, "walmdach").unwrap_err(),
        Refusal {
            code: Code::NoReadyRoof,
            ids: vec![Id(1)],
        }
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn an_id_that_is_no_building_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "reshape", "building": 99, "roof": "walmdach"})
        )
        .unwrap_err()
        .code,
        Code::UnknownId
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "reshape", "building": 7, "roof": "walmdach"})
        )
        .unwrap_err()
        .code,
        Code::WrongKind
    );
}

#[test]
fn a_turned_ridge_runs_along_z_over_the_same_rectangle() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    turn_ridge(&mut engine).unwrap();

    // The rectangle does not move.
    assert_eq!(
        read(&engine, 3),
        json!({"kind": "point", "x": 0.0, "z": 0.0})
    );
    assert_eq!(
        read(&engine, 4),
        json!({"kind": "point", "x": 0.0, "z": 8.0})
    );
    assert_eq!(
        read(&engine, 5),
        json!({"kind": "point", "x": 10.0, "z": 8.0})
    );
    assert_eq!(
        read(&engine, 6),
        json!({"kind": "point", "x": 10.0, "z": 0.0})
    );

    // The eaves are the west and east walls now, at the 45° it had: 5 m up over 5 m in.
    let reading = engine.read(&[Id(1)]).unwrap();
    let pitches: Vec<i64> = faces(&reading).iter().map(|face| face.0).collect();

    assert_eq!(pitches, [45_000_000_000; 2]);

    let (eave, top) = super::heights(&reading, 2);

    close(eave, 3.0);
    close(top, 8.0);
    assert!(engine.save().unwrap().contains(r#""turnedRidge":true"#));
}

#[test]
fn turning_the_ridge_twice_is_the_roof_it_was_and_each_turn_is_one_undo_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let first = look(&engine);

    turn_ridge(&mut engine).unwrap();

    assert_ne!(look(&engine), first);

    turn_ridge(&mut engine).unwrap();

    assert_eq!(look(&engine), first);

    engine.undo().unwrap();

    assert_ne!(look(&engine), first);
}

#[test]
fn a_roof_chosen_after_the_ridge_is_turned_keeps_it_turned() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    turn_ridge(&mut engine).unwrap();
    reshape(&mut engine, "pultdach").unwrap();

    assert!(engine.save().unwrap().contains(r#""turnedRidge":true"#));
    assert_eq!(
        read(&engine, 5),
        json!({"kind": "point", "x": 10.0, "z": 8.0})
    );

    // A Pultdach's high side is the north one; turned, it is the east one, 45° over 10 m.
    let reading = engine.read(&[Id(1)]).unwrap();

    let (eave, top) = super::heights(&reading, 2);

    close(eave, 3.0);
    close(top, 13.0);

    let face = reading
        .derived
        .iter()
        .find(|(_, value)| matches!(value, Derived::Face { .. }));
    let mesh = &reading.meshes[face.unwrap().0];
    let corners = super::sorted(mesh);
    let top = corners.iter().map(|corner| corner[1]).max().unwrap();
    let foot = corners.iter().map(|corner| corner[1]).min().unwrap();

    assert!(
        corners
            .iter()
            .filter(|c| c[1] == top)
            .all(|c| c[0] >= 10_000)
    );
    assert!(corners.iter().filter(|c| c[1] == foot).all(|c| c[0] <= 0));
}

#[test]
fn a_reshape_after_a_resize_works_over_the_resized_rectangle() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "edge", "id": 1, "edge": 9, "value": 2.0}),
    )
    .unwrap();
    reshape(&mut engine, "walmdach").unwrap();

    let mut direct = Engine::default();

    direct
        .apply(&Operation::PlaceRoof(crate::PlaceRoof {
            width: 12.0,
            ..roof(ReadyRoof::Walmdach)
        }))
        .unwrap();

    assert_eq!(look(&engine), look(&direct));
}

#[test]
fn a_window_on_a_wall_that_stays_stays_placed_when_the_roof_splits_into_parts() {
    for (edge, roof) in [
        (8, "sheddach"),
        (10, "versetztesPultdach"),
        (9, "schmetterlingsdach"),
    ] {
        let (mut engine, _) = placed(ReadyRoof::Satteldach);
        let item = apply(&mut engine, &window(edge, 2.0)).unwrap().created[0];

        reshape(&mut engine, roof).unwrap();

        let moved = read(&engine, item.0);

        // The south and north walls run the whole width in each of these roofs' outer parts.
        if edge == 9 {
            assert_eq!(
                moved["needsNewPlace"],
                json!(true),
                "{roof} halves the east wall"
            );
        } else {
            assert_eq!(moved["needsNewPlace"], json!(false), "{roof}: {moved}");
            assert_eq!(moved["offset"], json!(2.0));
        }
    }
}

#[test]
fn a_rack_field_on_a_face_that_goes_needs_a_new_place_and_is_not_counted_as_removed() {
    let mut engine = super::racks::flat();

    apply(&mut engine, &super::racks::rack([5.0, 4.0], &json!({}))).unwrap();

    let answer = reshape(&mut engine, "satteldach").unwrap();

    // A rack is a roof item: kept, as an item on a face that went, and its modules with it.
    assert!(answer.warnings.is_empty(), "{:?}", answer.warnings);
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 15)["kind"], json!("module"));
}

#[test]
fn a_turned_building_keeps_its_points_and_their_ids_when_its_ridge_turns() {
    let mut engine = Engine::default();

    engine
        .apply(&Operation::PlaceRoof(crate::PlaceRoof {
            turn: 30.0,
            ..roof(ReadyRoof::Satteldach)
        }))
        .unwrap();

    let points = |engine: &Engine| (3..=6).map(|id| read(engine, id)).collect::<Vec<_>>();
    let before = points(&engine);

    turn_ridge(&mut engine).unwrap();

    assert_eq!(points(&engine), before);
    assert!(engine.save().unwrap().contains(r#""turnedRidge":true"#));
}

#[test]
fn a_module_on_a_flat_roof_is_not_carried_onto_a_parapets_top() {
    let mut engine = super::racks::flat();

    apply(&mut engine, &tap(11, [5.0, 4.0])).unwrap();

    let before = super::module_places::modules(&engine);
    let answer = reshape(&mut engine, "flachdachMitAttika").unwrap();

    assert_eq!(before.len(), 1);
    assert_eq!(super::module_places::modules(&engine), []);
    assert_eq!(
        answer.warnings,
        [Warning {
            code: Code::ModulesRemoved,
            ids: before,
        }]
    );
}

#[test]
fn a_reshape_keeps_the_pitch_its_roof_had_where_it_had_one() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "pitch": 35}),
    )
    .unwrap();

    for roof in ["pultdach", "walmdach", "satteldach"] {
        reshape(&mut engine, roof).unwrap();

        for face in faces(&engine.read(&[Id(1)]).unwrap()) {
            assert_eq!(face.0, 35_000_000_000, "{roof}");
        }
    }

    turn_ridge(&mut engine).unwrap();

    for face in faces(&engine.read(&[Id(1)]).unwrap()) {
        assert_eq!(face.0, 35_000_000_000);
    }
}

#[test]
fn a_roof_of_several_pitches_keeps_its_top_into_another() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "placeRoof", "roof": "mansarddach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
    )
    .unwrap();

    reshape(&mut engine, "satteldach").unwrap();

    let (_, top) = super::heights(&engine.read(&[Id(1)]).unwrap(), 2);

    close(top, 7.0);
}

#[test]
fn a_flat_building_with_no_top_is_given_a_roof_of_35_degrees() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "placeRoof", "roof": "flachdach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3}),
    )
    .unwrap();

    reshape(&mut engine, "satteldach").unwrap();

    let reading = engine.read(&[Id(1)]).unwrap();

    assert_eq!(
        faces(&reading)
            .iter()
            .map(|face| face.0)
            .collect::<Vec<_>>(),
        [35_000_000_000; 2]
    );

    // A kind of two pitches takes the top 35° over its shorter side gives.
    reshape(&mut engine, "mansarddach").unwrap();

    assert_eq!(faces(&engine.read(&[Id(1)]).unwrap()).len(), 4);
}

#[test]
fn a_pitch_typed_on_a_building_with_a_turned_ridge_makes_every_face_that_pitch() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    turn_ridge(&mut engine).unwrap();

    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "roofPitch", "id": 1, "value": 35.0}),
    )
    .unwrap();

    for value in engine.read(&[Id(1)]).unwrap().derived.values() {
        if let Derived::Face { pitch, .. } = value {
            close(*pitch, 35.0);
        }
    }
    assert!(engine.save().unwrap().contains(r#""turnedRidge":true"#));
}
