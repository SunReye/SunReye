//! A rack field's recipe and life (ADR 35 *Racks*, #988): set, back to back, moved, turned and
//! sized, a module left out and brought back, and what the roof does to it. The Flachdach and
//! the usual rack of `racks`: rack 13 about x 5, z 4 holding modules 14 to 21, two rows of four.

use serde_json::{Value, json};

use super::auto_string::{auto, strings};
use super::openings::{apply, read};
use super::racks::{flat, rack, refused};
use super::roof_chimneys::micro;
use super::strings::string;
use super::wiring::wire;
use crate::{Code, Engine, Id};

/// The Flachdach with the usual rack field, 13, about x 5, z 4.
fn racked() -> Engine {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    engine
}

/// The rack field's modules by row and column, as read.
fn grid(engine: &Engine) -> Value {
    read(engine, 13)["modules"].clone()
}

#[test]
fn a_racked_module_deleted_is_a_left_out_place_kept_across_resize_and_brought_back_by_set() {
    let mut engine = racked();
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(answer.deleted, vec![Id(15)]);
    assert_eq!(grid(&engine), json!([[14, null, 16, 17], [18, 19, 20, 21]]));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""modules":[[14,null,16,17],[18,19,20,21]]"#)
    );

    // A column wider: the left-out place stays out, the new column takes 22 and 23.
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 5.8});

    apply(&mut engine, &wider).unwrap();
    assert_eq!(
        grid(&engine),
        json!([[14, null, 16, 17, 22], [18, 19, 20, 21, 23]])
    );

    let back = json!({"op": "set", "ids": [13], "property": "leftOut", "value": null});
    let answer = apply(&mut engine, &back).unwrap();

    assert_eq!(answer.created, vec![Id(24)]);
    assert_eq!(
        grid(&engine),
        json!([[14, 24, 16, 17, 22], [18, 19, 20, 21, 23]])
    );

    let out = json!({"op": "set", "ids": [13], "property": "leftOut", "value": [[1, 0], [0, 4]]});
    let answer = apply(&mut engine, &out).unwrap();

    assert_eq!(answer.deleted, vec![Id(18), Id(22)]);
    assert_eq!(
        grid(&engine),
        json!([[14, 24, 16, 17, null], [null, 19, 20, 21, 23]])
    );
    assert_eq!(
        refused(
            &mut engine,
            &json!({"op": "set", "ids": [13], "property": "leftOut", "value": [[2, 0]]})
        ),
        (Code::InvalidNumber, vec![Id(13)])
    );
}

/// `set` of `property` to `value` on rack field 13.
fn set(property: &str, value: &Value) -> Value {
    json!({"op": "set", "ids": [13], "property": property, "value": value})
}

#[test]
fn a_rack_fields_recipe_is_set_its_modules_made_again_keeping_their_row_and_column() {
    let mut engine = racked();

    // 10°: a row reaches 1.757 cos 10° = 1.730 m, so 4.31 m holds one row 2.61 m apart.
    let answer = apply(&mut engine, &set("tilt", &json!(10.0))).unwrap();

    assert_eq!(answer.deleted, (18..=21).map(Id).collect::<Vec<_>>());
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17]]));
    assert_eq!(read(&engine, 13)["tilt"], json!(10.0));

    let mut engine = racked();
    // Landscape: 1.757 m across, so two columns; a row 1.134 cos 15° deep, two rows.
    let answer = apply(&mut engine, &set("orientation", &json!("landscape"))).unwrap();

    assert_eq!(answer.deleted, [16, 17, 20, 21].map(Id).to_vec());
    assert_eq!(grid(&engine), json!([[14, 15], [18, 19]]));

    let mut engine = racked();

    apply(&mut engine, &super::module_types::module_type("AIKO 440 B")).unwrap();
    apply(&mut engine, &set("moduleType", &json!(22))).unwrap();
    assert_eq!(read(&engine, 13)["moduleType"], json!(22));
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
    apply(&mut engine, &set("spacing", &json!(2.5))).unwrap();
    assert_eq!(read(&engine, 13)["spacing"], json!(2.5));
}

#[test]
fn a_rack_fields_recipe_that_makes_its_rows_touch_is_refused_nothing_changed() {
    let mut engine = racked();
    let saved = engine.save().unwrap();

    assert_eq!(
        refused(&mut engine, &set("spacing", &json!(1.5))),
        (Code::RowsTouch, vec![Id(13)])
    );
    assert_eq!(
        refused(&mut engine, &set("tilt", &json!(90.0))),
        (Code::InvalidNumber, vec![Id(13)])
    );
    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_rack_fields_type_changed_under_a_string_it_shares_with_a_field_is_mixed() {
    let mut engine = racked();

    // Module type 22; a module field, 23, east of the rack, its module 24 wired with racked
    // module 14 into string 25.
    apply(&mut engine, &super::module_types::module_type("AIKO 440 B")).unwrap();
    apply(
        &mut engine,
        &json!({"op": "layRow", "face": 11, "start": [9.0, 4.0], "end": [9.0, 4.0]}),
    )
    .unwrap();
    apply(&mut engine, &json!({"op": "addString", "name": "S1"})).unwrap();
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": [14, 24], "into": 25}),
    )
    .unwrap();

    let saved = engine.save().unwrap();

    assert_eq!(
        refused(&mut engine, &set("moduleType", &json!(22))),
        (Code::MixedModuleType, vec![Id(25)])
    );
    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_rack_field_moves_on_its_face_and_turns_its_rectangle_and_azimuth_its_modules_kept() {
    let mut engine = racked();

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [13], "offset": [0.5, 0.0]}),
    )
    .unwrap();
    assert_eq!(read(&engine, 13)["centre"], json!([5.5, 4.0]));
    assert_eq!(read(&engine, 14)["corner"][0], json!(3.2));

    // A quarter clockwise seen from above: its front, south, faces west.
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [13], "centre": [5.5, 4.0], "angle": 90.0}),
    )
    .unwrap();
    assert_eq!(read(&engine, 13)["turn"], json!(90.0));
    assert_eq!(read(&engine, 13)["azimuth"], json!(90.0));
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
}

#[test]
fn a_rack_field_moved_across_its_setback_or_onto_a_roof_item_is_refused_and_a_drag_keeps_its_last_place()
 {
    let mut engine = racked();

    // East of its front row, 1.004 m off its east end.
    apply(&mut engine, &chimney([8.6, 5.3])).unwrap();

    let moved = |x: f64| json!({"op": "move", "ids": [13], "offset": [x, 0.0]});

    assert_eq!(
        refused(&mut engine, &moved(1.5)),
        (Code::OverlappingRoofItem, vec![Id(13), Id(22)])
    );
    assert_eq!(
        refused(&mut engine, &moved(-3.0)),
        (Code::CrossedSetback, vec![Id(13), Id(11)])
    );

    let to = |x: f64| serde_json::from_value(moved(x)).unwrap();

    engine.begin(&to(0.0)).unwrap();
    engine.preview(&to(0.5)).unwrap();
    assert!(engine.preview(&to(1.5)).is_err());
    engine.commit().unwrap();
    assert_eq!(read(&engine, 13)["centre"], json!([5.5, 4.0]));
}

/// `set` of rack field 13 to back to back, its tilt 15° and its spacing 3.5 m sent with the
/// switch, as a field that had them before it.
fn to_pairs_at_15() -> Value {
    let mut call = set("backToBack", &json!(true));

    call["tilt"] = json!(15.0);
    call["spacing"] = json!(3.5);

    call
}

/// Rack field 13 back to back: spacing 3.5 m holds, across its 4.6 m width, one pair of rows
/// running north along its length, three modules each: 14 to 16 facing west, 22 to 24 east.
fn back_to_back() -> Engine {
    let mut engine = racked();

    apply(&mut engine, &set("spacing", &json!(3.5))).unwrap();
    apply(&mut engine, &to_pairs_at_15()).unwrap();

    engine
}

#[test]
fn a_rack_field_switched_to_back_to_back_takes_tilt_10_and_a_pair_and_a_maintenance_gap_of_spacing()
{
    let mut engine = racked();

    apply(&mut engine, &set("backToBack", &json!(true))).unwrap();

    // A module reaches 1.757 cos 10° = 1.730 m, a pair 3.461 m, and 30 cm more is 3.761 m:
    // to the centimetre above.
    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["backToBack"], &rack["tilt"], &rack["spacing"]),
        (&json!(true), &json!(10.0), &json!(3.77))
    );

    // One undo step takes all three back.
    engine.undo().unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["backToBack"], &rack["tilt"], &rack["spacing"]),
        (&json!(false), &json!(15.0), &json!(2.61))
    );
}

#[test]
fn a_rack_field_switched_back_to_single_rows_takes_tilt_15_and_the_usual_single_spacing() {
    let mut engine = racked();

    apply(&mut engine, &set("backToBack", &json!(true))).unwrap();
    apply(&mut engine, &set("tilt", &json!(20.0))).unwrap();
    apply(&mut engine, &set("backToBack", &json!(false))).unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["backToBack"], &rack["tilt"], &rack["spacing"]),
        (&json!(false), &json!(15.0), &json!(2.61))
    );
}

#[test]
fn a_tilt_or_spacing_sent_with_the_switch_wins() {
    let mut engine = racked();
    let to_pairs = |extra: Value| {
        let mut call = set("backToBack", &json!(true));

        for (name, value) in extra.as_object().into_iter().flatten() {
            call[name] = value.clone();
        }

        call
    };

    apply(
        &mut engine,
        &to_pairs(json!({"tilt": 15.0, "spacing": 3.5})),
    )
    .unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["tilt"], &rack["spacing"]),
        (&json!(15.0), &json!(3.5))
    );
    engine.undo().unwrap();

    // The spacing alone: the tilt is 10° still, its pair 3.46 m.
    apply(&mut engine, &to_pairs(json!({"spacing": 3.6}))).unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["tilt"], &rack["spacing"]),
        (&json!(10.0), &json!(3.6))
    );
    engine.undo().unwrap();

    // The tilt alone: its spacing is made at that tilt, a pair 3.394 m and 30 cm.
    apply(&mut engine, &to_pairs(json!({"tilt": 15.0}))).unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["tilt"], &rack["spacing"]),
        (&json!(15.0), &json!(3.7))
    );
}

#[test]
fn a_switch_that_leaves_the_field_back_to_back_changes_neither_tilt_nor_spacing() {
    let mut engine = racked();

    apply(&mut engine, &set("backToBack", &json!(true))).unwrap();
    apply(&mut engine, &set("spacing", &json!(4.0))).unwrap();
    apply(&mut engine, &set("backToBack", &json!(true))).unwrap();

    let rack = read(&engine, 13);

    assert_eq!(
        (&rack["tilt"], &rack["spacing"]),
        (&json!(10.0), &json!(4.0))
    );
}

#[test]
fn a_rack_field_back_to_back_whose_pairs_would_touch_is_refused_nothing_changed() {
    let mut engine = racked();

    apply(&mut engine, &set("backToBack", &json!(true))).unwrap();

    // Pairs of 3.461 m: 3.0 m stands the next pair on them.
    assert_eq!(
        refused(&mut engine, &set("spacing", &json!(3.0))),
        (Code::RowsTouch, vec![Id(13)])
    );
    assert_eq!(read(&engine, 13)["spacing"], json!(3.77));
}

#[test]
fn a_rack_field_back_to_back_stands_its_rows_in_pairs_each_module_at_its_own_plane() {
    let mut engine = racked();

    apply(&mut engine, &set("spacing", &json!(3.5))).unwrap();

    let answer = apply(&mut engine, &to_pairs_at_15()).unwrap();

    // Its rows now run along its length, 4.31 m: three modules each.
    assert_eq!(answer.created, [Id(22), Id(23), Id(24)]);
    assert_eq!(answer.deleted, [Id(17)]);
    assert_eq!(read(&engine, 13)["backToBack"], json!(true));
    assert_eq!(grid(&engine), json!([[14, 15, 16], [22, 23, 24]]));

    // The first row from the front left corner north, rising east, its lower left seen from the
    // west its northern end; the second's low edge two depths east of it, rising west to meet
    // the first's top.
    let module = |id| {
        let read = micro(&read(&engine, id));

        json!([read["corner"], read["across"], read["up"]])
    };

    assert_eq!(
        module(14),
        json!([
            [2.7, 3.02, 5.021],
            [0.0, 0.0, 1.134],
            [1.697_132, 0.454_745, 0.0]
        ])
    );
    assert_eq!(
        module(22),
        json!([
            [6.094_263, 3.02, 6.155],
            [0.0, 0.0, -1.134],
            [-1.697_132, 0.454_745, 0.0]
        ])
    );

    let planes: Vec<(f64, f64)> = engine
        .plant()
        .modules
        .iter()
        .map(|module| (module.plane.tilt, module.plane.azimuth))
        .collect();

    assert_eq!(planes, [[(15.0, 90.0); 3], [(15.0, -90.0); 3]].concat());
}

#[test]
fn a_rack_field_back_to_back_is_auto_strung_a_string_a_side_and_strung_by_hand_across_both() {
    let mut engine = back_to_back();
    let answer = apply(&mut engine, &auto(13)).unwrap();

    assert_eq!(answer.created, [Id(25), Id(26)]);
    assert_eq!(
        strings(&engine),
        [
            json!(["String 1", null, null, [14, 15, 16]]),
            json!(["String 2", null, null, [24, 23, 22]]),
        ]
    );

    engine.undo().unwrap();
    apply(&mut engine, &string("Across")).unwrap();
    apply(&mut engine, &wire(&[16, 24], &json!(27))).unwrap();

    // Allowed; its plane its first module's, west, each module reckoned at its own.
    let listed = json!(engine.strings());

    assert_eq!(listed[0]["count"], json!(2));
    assert_eq!(listed[0]["azimuth"].as_f64(), Some(90.0));
    super::reloads(&engine);
}

/// A 0.6 m chimney about `centre` on the Flachdach's face.
fn chimney(centre: [f64; 2]) -> Value {
    super::roof_chimneys::chimney(11, centre, &json!({}))
}

#[test]
fn a_roof_item_put_onto_a_rack_field_leaves_out_the_modules_it_covers_in_one_undo_step() {
    let mut engine = racked();

    // Between the rows, 3.545 m to 4.458 m north of the front: it covers none.
    apply(&mut engine, &chimney([4.4, 4.0])).unwrap();
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
    engine.undo().unwrap();

    // Over module 15, x 3.854 m to 4.988 m.
    let answer = apply(&mut engine, &chimney([4.4, 5.3])).unwrap();

    // 22 was taken by the chimney undone.
    assert_eq!(answer.created, [Id(23)]);
    assert_eq!(answer.deleted, [Id(15)]);
    assert_eq!(grid(&engine), json!([[14, null, 16, 17], [18, 19, 20, 21]]));
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    assert_eq!(engine.unplaced().unwrap(), []);

    // Brought back under the chimney, it would stand on it.
    assert_eq!(
        refused(&mut engine, &set("leftOut", &Value::Null)),
        (Code::OverlappingRoofItem, vec![Id(13), Id(23)])
    );

    engine.undo().unwrap();

    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
}

#[test]
fn a_rack_field_its_face_no_longer_holds_needs_a_new_place_and_is_named_for_a_save_to_refuse() {
    let mut engine = racked();

    assert_eq!(engine.unplaced().unwrap(), []);

    // A setback of 3 m reaches past its front at z 6.155.
    let setback = json!({"op": "set", "ids": [11], "property": "setback", "value": 3.0});

    apply(&mut engine, &setback).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(engine.unplaced().unwrap(), [Id(13)]);
    engine.undo().unwrap();

    // The face cut back past its east end at x 7.3.
    let smaller = json!({"op": "movePoint", "point": 5, "to": [6.0, 8.0]});

    apply(&mut engine, &smaller).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
    engine.undo().unwrap();

    // Its part deleted, its face with it.
    apply(&mut engine, &json!({"op": "delete", "ids": [2]})).unwrap();
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    engine.undo().unwrap();

    // Its face pitched, as a document may have it.
    let saved = engine.save().unwrap();
    let level = r#"{"id":11,"pitch":0.0,"height":3.0}"#;

    assert!(saved.contains(level), "{saved}");

    let mut pitched = Engine::default();

    pitched
        .load(&saved.replace(level, r#"{"id":11,"pitch":20.0,"baseEdge":8}"#))
        .unwrap();
    assert_eq!(read(&pitched, 13)["needsNewPlace"], json!(true));
    assert_eq!(pitched.unplaced().unwrap(), [Id(13)]);
}

#[test]
fn a_rack_field_sized_onto_a_roof_item_is_refused_naming_it() {
    let mut engine = racked();

    apply(&mut engine, &chimney([8.6, 5.3])).unwrap();

    // Six columns reach x 9.604: the fifth and sixth stand on the chimney.
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 7.0});

    assert_eq!(
        refused(&mut engine, &wider),
        (Code::OverlappingRoofItem, vec![Id(13), Id(22)])
    );
    assert_eq!(grid(&engine), json!([[14, 15, 16, 17], [18, 19, 20, 21]]));
}

#[test]
fn a_rack_fields_recipe_changed_keeps_the_strings_of_the_places_that_stay() {
    let mut engine = racked();

    apply(&mut engine, &string("Rack")).unwrap();
    apply(&mut engine, &wire(&[14, 15, 18], &json!(22))).unwrap();

    // Spacing 3.5 m holds one row: 18 goes, and leaves its string.
    let answer = apply(&mut engine, &set("spacing", &json!(3.5))).unwrap();

    assert_eq!(answer.deleted, [Id(18), Id(19), Id(20), Id(21)]);
    assert_eq!(read(&engine, 22)["modules"], json!([14, 15]));
    assert_eq!(read(&engine, 14)["string"], json!(22));
    super::reloads(&engine);
}

#[test]
fn a_rack_field_turned_across_its_setback_is_refused_where_it_stood() {
    let mut engine = racked();
    let west = json!({"op": "move", "ids": [13], "offset": [-2.0, 0.0]});

    // About x 3: 4.6 m wide from x 0.7. An eighth of a turn swings its corners 3.15 m out,
    // past the setback at x 0.
    apply(&mut engine, &west).unwrap();

    let turned = json!({"op": "rotate", "ids": [13], "centre": [3.0, 4.0], "angle": 45.0});

    assert_eq!(
        refused(&mut engine, &turned),
        (Code::CrossedSetback, vec![Id(13), Id(11)])
    );
    assert_eq!(read(&engine, 13)["turn"], json!(0.0));
}

#[test]
fn a_rack_fields_recipe_changed_and_its_size_keep_the_micro_inverters_of_the_places_that_stay() {
    let mut engine = racked();

    // Type 22; the micro-inverter on 14, 23, and one on 18, 24.
    apply(
        &mut engine,
        &super::micro_inverters::micro_inverter_type("M1", 1),
    )
    .unwrap();
    for module in [14, 18] {
        apply(
            &mut engine,
            &json!({"op": "attach", "ids": [module], "type": 22}),
        )
        .unwrap();
    }

    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 5.8});

    apply(&mut engine, &wider).unwrap();
    assert_eq!(read(&engine, 14)["microInverter"], json!(23));

    // Spacing 3.5 m holds one row: 18 goes, and its micro-inverter with it.
    let answer = apply(&mut engine, &set("spacing", &json!(3.5))).unwrap();

    assert!(answer.deleted.contains(&Id(18)));
    assert_eq!(read(&engine, 14)["microInverter"], json!(23));
    super::reloads(&engine);
}

#[test]
fn a_rack_field_back_to_back_sized_wider_gains_a_pair_its_modules_and_left_out_places_staying() {
    let mut engine = back_to_back();

    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    let corner = |engine: &Engine| micro(&read(engine, 14))["corner"].clone();
    let before = corner(&engine);

    // 6.9 m holds a second pair 3.5 m east of the first.
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 6.9});
    let answer = apply(&mut engine, &wider).unwrap();

    assert_eq!(answer.created.len(), 6);
    assert_eq!(corner(&engine), before);
    assert_eq!(
        grid(&engine),
        json!([[14, null, 16], [22, 23, 24], [25, 26, 27], [28, 29, 30]])
    );
}

#[test]
fn a_rack_field_turned_onto_a_roof_item_or_moved_onto_a_module_field_is_refused() {
    let mut engine = racked();

    // East of it, clear of x 7.3; an eighth of a turn either way swings a corner to x 8.15.
    apply(&mut engine, &chimney([7.9, 4.0])).unwrap();

    for angle in [45.0, -45.0] {
        let turned = json!({"op": "rotate", "ids": [13], "centre": [5.0, 4.0], "angle": angle});

        assert_eq!(
            refused(&mut engine, &turned),
            (Code::OverlappingRoofItem, vec![Id(13), Id(22)])
        );
    }

    let mut engine = racked();
    let tap = json!({"op": "layRow", "face": 11, "start": [9.0, 5.3], "end": [9.0, 5.3]});

    apply(&mut engine, &tap).unwrap();

    let moved = json!({"op": "move", "ids": [13], "offset": [1.5, 0.0]});

    assert_eq!(refused(&mut engine, &moved).0, Code::OverlappingModule);
    assert_eq!(read(&engine, 13)["centre"], json!([5.0, 4.0]));
}

/// The Flachdach with a dormer, part 30, standing on face 11 over x 7.45 to 8.45 and z 3 to 5:
/// a document, as no operation stands a part on a level face. Module type 40, rack 41.
fn dormered() -> Engine {
    let (host, _) = super::placed(crate::ReadyRoof::Flachdach);
    let mut saved: Value = serde_json::from_str(&host.save().unwrap()).unwrap();
    let building = &mut saved["scene"]["buildings"][0];
    let walls = [[7.45, 3.0], [7.45, 5.0], [8.45, 5.0], [8.45, 3.0]];

    for (nth, [x, z]) in (0..).zip(walls) {
        building["points"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id": 31 + nth, "x": x, "z": z}));
        building["edges"]
            .as_array_mut()
            .unwrap()
            .push(json!({"id": 35 + nth, "from": 31 + nth, "to": 31 + (nth + 1) % 4}));
    }

    building["parts"].as_array_mut().unwrap().push(json!({
        "id": 30,
        "standing": {"face": 11},
        "wallLine": (35..39).map(|edge| json!({"edge": edge, "overhang": 0.0})).collect::<Vec<_>>(),
        "eaveHeight": 1.0,
        "faces": [{"id": 39, "pitch": 20.0, "baseEdge": 36}],
    }));
    saved["nextId"] = 40.into();

    let mut engine = Engine::default();

    engine.load(&saved.to_string()).unwrap();
    apply(&mut engine, &super::module_types::module_type("AIKO 440")).unwrap();

    engine
}

#[test]
fn a_racked_module_nearer_a_dormers_wall_line_than_the_setback_is_refused_naming_the_dormer() {
    let mut engine = dormered();

    // About x 5 the east column ends at x 7.298, 15 cm off the wall line, inside the 30 cm setback;
    // about x 4.8 it ends at 7.098, 35 cm off.
    assert_eq!(
        refused(&mut engine, &rack([5.0, 4.0], &json!({}))),
        (Code::CrossedSetback, vec![Id(30)])
    );
    apply(&mut engine, &rack([4.8, 4.0], &json!({}))).unwrap();
}

#[test]
fn a_rack_field_moved_within_a_dormers_setback_is_refused_naming_it_and_the_dormer() {
    let mut engine = dormered();

    apply(&mut engine, &rack([4.8, 4.0], &json!({}))).unwrap();

    // 4.8 + 0.2: the east column's end, 7.298 m, stands 15 cm off the wall line.
    let east = json!({"op": "move", "ids": [41], "offset": [0.2, 0.0]});

    assert_eq!(
        refused(&mut engine, &east),
        (Code::CrossedSetback, vec![Id(41), Id(30)])
    );
    assert_eq!(read(&engine, 41)["centre"], json!([4.8, 4.0]));
}

#[test]
fn a_tilt_or_spacing_sent_with_the_switch_that_is_no_number_for_a_rack_is_refused() {
    let mut engine = racked();

    for (name, value) in [("spacing", -1.0), ("spacing", 0.0), ("tilt", 90.0)] {
        let mut call = set("backToBack", &json!(true));

        call[name] = json!(value);
        assert_eq!(
            refused(&mut engine, &call),
            (Code::InvalidNumber, vec![Id(13)])
        );
    }

    assert_eq!(read(&engine, 13)["backToBack"], json!(false));
}
