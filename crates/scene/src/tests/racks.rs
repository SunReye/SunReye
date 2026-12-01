//! Rack fields (ADR 35 *Racks*, #987): rows of modules tilted off a flat roof face, made from
//! their recipe and stored as a roof item with their modules' ids by row and column.
//!
//! The Flachdach of `placed` is level, its walls 10 m along x and 8 m along z from the origin and
//! its face 11 30 cm past them all round, from x −0.3 to 10.3 and z −0.3 to 8.3. Its
//! laying frame runs across east and up north, so an unturned rack faces south. The module type,
//! 12, is 1.134 m by 1.757 m: portrait at 15° a module reaches 1.757 cos 15° = 1.697132 m north
//! and rises 1.757 sin 15° = 0.454745 m.

use serde_json::{Value, json};

use super::module_types::module_type;
use super::openings::{apply, read};
use super::placed;
use super::roof_chimneys::micro;
use crate::{Code, Engine, Id, Kind, ReadyRoof};

/// Why `call` is refused on `engine`.
fn refused(engine: &mut Engine, call: &Value) -> (Code, Vec<Id>) {
    let refusal = apply(engine, call).unwrap_err();

    (refusal.code, refusal.ids)
}

/// A rack field of the usual recipe on face 11 of the Flachdach, about `centre`.
pub(super) fn rack(centre: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": "rackField"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": object,
        "place": {"part": 2, "face": 11, "centre": centre},
    })
}

/// The Flachdach with module type 12.
pub(super) fn flat() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Flachdach);

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    engine
}

#[test]
fn a_rack_field_stands_two_rows_of_four_portrait_modules_by_its_usual_recipe() {
    let mut engine = flat();
    let answer = apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    let ids: Vec<Id> = (13..=21).map(Id).collect();

    assert_eq!((&answer.created, &answer.deleted), (&ids, &vec![]));
    // Four columns 2 cm apart, 4.596 m, and two rows 2.61 m apart, the front's depth and twice
    // its rise, 4.307132 m: each to the centimetre above.
    assert_eq!(
        micro(&read(&engine, 13)),
        json!({
            "kind": "rackField", "part": 2, "face": 11, "centre": [5.0, 4.0],
            "width": 4.6, "length": 4.31, "turn": 0.0, "moduleType": 12, "tilt": 15.0,
            "spacing": 2.61, "orientation": "portrait", "backToBack": false,
            "modules": [[14, 15, 16, 17], [18, 19, 20, 21]],
            "azimuth": 0.0,
            "footing": [[2.7, 3.0, 6.155], [7.3, 3.0, 6.155], [7.3, 3.0, 1.845], [2.7, 3.0, 1.845]],
            "needsNewPlace": false
        })
    );
    assert!(
        engine.save().unwrap().contains(concat!(
            r#"{"kind":"roof","id":13,"part":2,"face":11,"centre":[5.0,4.0],"object":"#,
            r#"{"kind":"rackField","width":4.6,"length":4.31,"moduleType":12,"tilt":15.0,"#,
            r#""spacing":2.61,"modules":[[14,15,16,17],[18,19,20,21]]}}"#
        )),
        "{}",
        engine.save().unwrap()
    );
}

#[test]
fn a_racked_module_stands_tilted_at_its_racks_place_in_its_row_and_column() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    // Row 0, column 1: 1.154 m east of the anchor corner, on the front row; row 1, column 0:
    // 2.61 m north of it.
    let module = |id| {
        let read = micro(&read(&engine, id));

        json!([read["field"], read["corner"], read["across"], read["up"]])
    };
    let up = json!([0.0, 0.454_745, -1.697_132]);

    assert_eq!(
        module(15),
        json!([13, [3.854, 3.02, 6.155], [1.134, 0.0, 0.0], up])
    );
    assert_eq!(
        module(18),
        json!([13, [2.7, 3.02, 3.545], [1.134, 0.0, 0.0], up])
    );
}

#[test]
fn a_racked_module_is_planted_at_its_racks_tilt_facing_its_azimuth() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let plant = engine.plant();

    assert_eq!(plant.modules.len(), 8);
    for module in &plant.modules {
        assert!((module.plane.tilt - 15.0).abs() < 1e-9);
        assert!(module.plane.azimuth.abs() < 1e-9);
    }
}

#[test]
fn a_rack_field_and_its_modules_are_listed_and_saved_and_loaded() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let listed = |engine: &Engine| {
        let elements = engine.elements();
        let field = elements.iter().find(|one| one.id == Id(13)).cloned();
        let modules: Vec<(Id, Option<Id>)> = elements
            .iter()
            .filter(|one| one.kind == Kind::Module)
            .map(|one| (one.id, one.field))
            .collect();

        (field.map(|one| (one.kind, one.part)), modules)
    };
    let before = listed(&engine);
    let saved = engine.save().unwrap();
    let mut loaded = Engine::default();

    loaded.load(&saved).unwrap();

    assert_eq!(before.0, Some((Kind::RackField, Some(Id(2)))));
    assert_eq!(
        before.1,
        (14..=21)
            .map(|id| (Id(id), Some(Id(13))))
            .collect::<Vec<_>>()
    );
    assert_eq!(listed(&loaded), before);
    assert_eq!(loaded.save().unwrap(), saved);
}

#[test]
fn a_rack_field_is_refused_on_a_pitched_face() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    let mut call = rack([5.0, 6.0], &json!({}));

    call["place"]["face"] = json!(11);

    assert_eq!(
        refused(&mut engine, &call),
        (Code::PitchedFace, vec![Id(11)])
    );
}

#[test]
fn a_rack_field_whose_rows_would_touch_is_refused() {
    let mut engine = flat();

    // The front row reaches 1.697 m north: a spacing of 1.6 m stands the next row on it.
    assert_eq!(
        refused(&mut engine, &rack([5.0, 4.0], &json!({"spacing": 1.6}))),
        (Code::RowsTouch, vec![])
    );
}

#[test]
fn a_rack_field_reaching_past_its_faces_setback_is_refused() {
    let mut engine = flat();

    // Its west side at x −0.1, 20 cm off the face's edge, inside its 30 cm setback.
    assert_eq!(
        refused(&mut engine, &rack([2.2, 4.0], &json!({}))),
        (Code::CrossedSetback, vec![Id(11)])
    );
}

#[test]
fn a_rack_field_over_a_roof_item_or_a_module_field_is_refused_naming_it() {
    let mut engine = flat();
    let chimney = json!({
        "op": "add", "object": {"kind": "roofChimney"},
        "place": {"part": 2, "face": 11, "centre": [5.0, 4.0]},
    });

    apply(&mut engine, &chimney).unwrap();
    assert_eq!(
        refused(&mut engine, &rack([5.0, 4.0], &json!({}))),
        (Code::OverlappingRoofItem, vec![Id(13)])
    );

    let mut engine = flat();
    let tap = json!({"op": "layRow", "face": 11, "start": [5.0, 4.0], "end": [5.0, 4.0]});

    apply(&mut engine, &tap).unwrap();
    assert_eq!(
        refused(&mut engine, &rack([5.0, 4.0], &json!({}))),
        (Code::OverlappingModule, vec![Id(14)])
    );
}

#[test]
fn a_module_field_is_refused_over_a_rack_field() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let tap = json!({"op": "layRow", "face": 11, "start": [5.0, 4.0], "end": [5.0, 4.0]});

    assert_eq!(refused(&mut engine, &tap).0, Code::OverlappingRoofItem);
}

#[test]
fn deleting_a_rack_field_takes_its_modules_in_one_undo_step() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(answer.deleted, (13..=21).map(Id).collect::<Vec<_>>());
    assert!(engine.elements().iter().all(|one| one.kind != Kind::Module));

    engine.undo().unwrap();

    assert_eq!(
        engine
            .elements()
            .iter()
            .filter(|one| one.kind == Kind::Module)
            .count(),
        8
    );
}

#[test]
fn racked_modules_and_their_field_are_refused_what_waits_for_988() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let saved = engine.save().unwrap();

    for (call, id) in [
        (json!({"op": "move", "ids": [15], "offset": [0.5, 0.0]}), 15),
        (
            json!({"op": "rotate", "ids": [15], "centre": [3.0, 6.0], "angle": 90.0}),
            15,
        ),
        (json!({"op": "delete", "ids": [15]}), 15),
        (json!({"op": "duplicate", "ids": [13]}), 13),
        // Moving and turning the rack field itself wait for #988.
        (json!({"op": "move", "ids": [13], "offset": [0.5, 0.0]}), 13),
        (
            json!({"op": "rotate", "ids": [13], "centre": [5.0, 4.0], "angle": 10.0}),
            13,
        ),
    ] {
        assert_eq!(
            refused(&mut engine, &call),
            (Code::WrongKind, vec![Id(id)]),
            "{call}"
        );
    }

    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_document_whose_rack_field_is_not_its_recipes_is_refused_on_load() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let saved = engine.save().unwrap();
    let load = |from: &str, to: &str| {
        assert!(saved.contains(from), "{from}");

        let refusal = Engine::default()
            .load(&saved.replace(from, to))
            .unwrap_err();

        (refusal.code, refusal.ids)
    };

    // A module left out of its grid, or one too many.
    assert_eq!(
        load("[[14,15,16,17],", "[[14,15,16],"),
        (Code::MalformedDocument, vec![Id(13)])
    );
    // Back to back is not built yet.
    assert_eq!(
        load(r#""spacing":2.61,"#, r#""spacing":2.61,"backToBack":true,"#),
        (Code::InvalidNumber, vec![Id(13)])
    );
    // Rows that touch could not have been added.
    assert_eq!(
        load(r#""spacing":2.61,"#, r#""spacing":1.6,"#).0,
        Code::MalformedDocument
    );
}

#[test]
fn a_copied_building_carries_its_rack_field_with_new_ids_and_a_copied_part_leaves_it() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let racks = |engine: &Engine| {
        let elements = engine.elements();

        elements
            .iter()
            .filter(|one| one.kind == Kind::RackField)
            .count()
    };
    let copied = apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})).unwrap();
    let modules = |engine: &Engine| {
        let elements = engine.elements();

        elements
            .iter()
            .filter(|one| one.kind == Kind::Module)
            .count()
    };

    assert_eq!((racks(&engine), modules(&engine)), (2, 16));
    assert!(copied.created.len() > 9);
    Engine::default().load(&engine.save().unwrap()).unwrap();

    engine.undo().unwrap();
    apply(&mut engine, &json!({"op": "duplicate", "ids": [2]})).unwrap();

    assert_eq!((racks(&engine), modules(&engine)), (1, 8));
}

#[test]
fn a_rack_field_sized_wider_gains_a_column_its_anchor_corner_and_its_modules_staying() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    // 5.8 m holds five columns of 1.154 m less the last gap, 5.75 m.
    let answer = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 5.8}),
    )
    .unwrap();
    let read = micro(&read(&engine, 13));

    assert_eq!(answer.created, [Id(22), Id(23)]);
    assert_eq!(
        read["modules"],
        json!([[14, 15, 16, 17, 22], [18, 19, 20, 21, 23]])
    );
    assert_eq!(read["footing"][0], json!([2.7, 3.0, 6.155]));
    assert_eq!(read["centre"], json!([5.6, 4.0]));
}

#[test]
fn a_rack_field_sized_narrower_loses_its_last_column_from_its_strings() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    apply(&mut engine, &super::strings::string("Süd")).unwrap();
    apply(
        &mut engine,
        &super::wiring::wire(&[14, 15, 16, 17], &json!(22)),
    )
    .unwrap();

    let answer = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 3.5}),
    )
    .unwrap();

    assert_eq!(answer.deleted, [Id(17), Id(21)]);
    assert_eq!(read(&engine, 22)["modules"], json!([14, 15, 16]));
}

#[test]
fn a_rack_field_resized_over_sixty_previews_stands_where_the_last_left_it() {
    let mut engine = flat();

    // Its front at z 7.655, so its back may reach z 0, the setback north.
    apply(&mut engine, &rack([5.0, 5.5], &json!({}))).unwrap();

    let resize = |value: f64| {
        super::openings::operation(
            &json!({"op": "resize", "handle": "length", "id": 13, "value": value}),
        )
    };

    engine.begin(&resize(4.31)).unwrap();

    for step in 1..=60 {
        engine
            .preview(&resize(4.31 + f64::from(step) * 0.05))
            .unwrap();
    }

    engine.commit().unwrap();

    // 7.01 m back holds a third row 2.61 m behind the second.
    assert_eq!(
        micro(&read(&engine, 13))["modules"]
            .as_array()
            .unwrap()
            .len(),
        3
    );

    engine.undo().unwrap();

    assert_eq!(
        micro(&read(&engine, 13))["modules"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
}

/// A Flachdach 60 m by 100 m, its face 11, with module type 12.
pub(super) fn wide() -> Engine {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({
            "op": "placeRoof", "roof": "flachdach", "corner": [0, 0], "width": 60, "depth": 100,
            "eaveHeight": 3, "top": 7
        }),
    )
    .unwrap();
    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    engine
}

/// Metres a rack of `columns` by `rows` portrait modules at 15° takes, a millimetre over.
fn sized(columns: f64, rows: f64) -> Value {
    json!({
        "width": columns.mul_add(1.154, -0.02) + 0.001,
        "length": (rows - 1.0).mul_add(2.61, 1.697_132) + 0.001,
    })
}

#[test]
fn a_rack_field_holds_at_most_512_modules_and_one_over_is_refused_before_any_id_is_drawn() {
    let mut engine = wide();
    let saved = engine.save().unwrap();

    for over in [sized(33.0, 16.0), json!({"width": 1e6, "length": 1e6})] {
        assert_eq!(
            refused(&mut engine, &rack([30.0, 50.0], &over)),
            (Code::TooManyModules, vec![]),
            "{over}"
        );
    }

    assert_eq!(engine.save().unwrap(), saved);

    let added = apply(&mut engine, &rack([30.0, 50.0], &sized(32.0, 16.0))).unwrap();

    assert_eq!(added.created.len(), 1 + 512);

    let saved = engine.save().unwrap();
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 33.0f64.mul_add(1.154, -0.02) + 0.001});

    assert_eq!(
        refused(&mut engine, &wider),
        (Code::TooManyModules, vec![Id(13)])
    );
    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_rack_field_over_a_roof_window_or_existing_pv_is_refused_naming_it() {
    for object in [
        json!({"kind": "roofWindow"}),
        json!({"kind": "existingPv", "width": 2.0, "length": 2.0}),
    ] {
        let mut engine = flat();
        let item = json!({
            "op": "add", "object": object,
            "place": {"part": 2, "face": 11, "centre": [5.0, 4.0]},
        });

        apply(&mut engine, &item).unwrap();
        assert_eq!(
            refused(&mut engine, &rack([5.0, 4.0], &json!({}))),
            (Code::OverlappingRoofItem, vec![Id(13)]),
            "{object}"
        );
    }
}

#[test]
fn a_rack_fields_type_is_in_use_and_a_wired_rack_deleted_leaves_no_string_or_device_its_modules() {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();
    assert_eq!(
        refused(&mut engine, &json!({"op": "delete", "ids": [12]})),
        (Code::TypeInUse, vec![Id(13)])
    );

    // String 22 holds modules 14 and 15; an optimizer type, 23, serves 16 alone.
    apply(&mut engine, &json!({"op": "addString", "name": "S1"})).unwrap();
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": [14, 15], "into": 22}),
    )
    .unwrap();
    apply(&mut engine, &super::optimizers::optimizer_type("P1", 1)).unwrap();
    apply(&mut engine, &super::optimizers::attach(&[16], 23)).unwrap();

    let wired = engine.save().unwrap();

    assert!(
        wired.contains(r#""optimizers":[{"#) && wired.contains("[14,15]"),
        "{wired}"
    );

    apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    let saved = engine.save().unwrap();

    assert!(
        !["14", "15", "16"]
            .iter()
            .any(|id| saved.contains(&format!("[{id}"))),
        "{saved}"
    );
    assert!(!saved.contains(r#""optimizers":[{"#), "{saved}");

    let mut loaded = Engine::default();

    loaded.load(&saved).unwrap();
    assert_eq!(loaded.save().unwrap(), saved);
}
