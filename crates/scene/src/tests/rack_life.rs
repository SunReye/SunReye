//! A rack field's recipe and life (ADR 35 *Racks*, #988): set, back to back, moved, turned and
//! sized, a module left out and brought back, and what the roof does to it. The Flachdach and
//! the usual rack of `racks`: rack 13 about x 5, z 4 holding modules 14 to 21, two rows of four.

use serde_json::{Value, json};

use super::openings::{apply, read};
use super::racks::{flat, rack, refused};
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
    let chimney = json!({
        "op": "add", "object": {"kind": "roofChimney"},
        "place": {"part": 2, "face": 11, "centre": [8.6, 4.0]},
    });

    apply(&mut engine, &chimney).unwrap();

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
