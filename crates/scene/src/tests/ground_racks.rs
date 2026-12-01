//! A rack field on the ground (ADR 35 *Racks*, #990): the usual recipe inside an outline of its
//! own, beside the other ground items, with no setback. Its modules read, draw, pick, wire, save
//! and load as a roof rack's.
//!
//! On `racks::flat`, the Flachdach reaches 10 m east and 8 m south of the origin, module type 12
//! is 1.134 m by 1.757 m, and a ground rack at [20, 4] is the usual 4.6 m by 4.31 m: rack 13 with
//! modules 14 to 17 in its front row and 18 to 21 behind it. Its rows face south.

use serde_json::{Value, json};

use super::openings::{apply, read};
use super::pick::down;
use super::racks::flat;
use super::roof_chimneys::micro;
use crate::{Code, Engine, Id, Kind, Struck};

/// A rack field of the usual recipe on the ground, its middle at `at`.
fn ground(at: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": "rackField"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({"op": "add", "object": object, "place": {"ground": at}})
}

/// The Flachdach with a rack field on the ground at [20, 4].
fn standing() -> Engine {
    let mut engine = flat();

    apply(&mut engine, &ground([20.0, 4.0], &json!({}))).unwrap();

    engine
}

#[test]
fn a_rack_field_stands_on_the_ground_by_the_usual_recipe_and_reads_without_a_face() {
    let mut engine = flat();
    let answer = apply(&mut engine, &ground([20.0, 4.0], &json!({}))).unwrap();
    let ids: Vec<Id> = (13..=21).map(Id).collect();

    assert_eq!((&answer.created, &answer.deleted), (&ids, &vec![]));
    assert_eq!(
        micro(&read(&engine, 13)),
        json!({
            "kind": "rackField", "centre": [20.0, 4.0],
            "width": 4.6, "length": 4.31, "turn": 0.0, "moduleType": 12, "tilt": 15.0,
            "spacing": 2.61, "orientation": "portrait", "backToBack": false,
            "modules": [[14, 15, 16, 17], [18, 19, 20, 21]],
            "azimuth": 0.0,
            "footing": [[17.7, 0.0, 6.155], [22.3, 0.0, 6.155], [22.3, 0.0, 1.845], [17.7, 0.0, 1.845]],
            "needsNewPlace": false
        })
    );
}

#[test]
fn a_ground_racks_modules_stand_tilted_on_the_ground_in_their_row_and_column() {
    let engine = standing();
    let module = |id| {
        let read = micro(&read(&engine, id));

        json!([
            read["field"],
            read["corner"],
            read["across"],
            read["up"],
            read["needsNewPlace"]
        ])
    };
    let up = json!([0.0, 0.454_745, -1.697_132]);

    assert_eq!(
        module(15),
        json!([13, [18.854, 0.02, 6.155], [1.134, 0.0, 0.0], up, false])
    );
    assert_eq!(
        module(18),
        json!([13, [17.7, 0.02, 3.545], [1.134, 0.0, 0.0], up, false])
    );
}

#[test]
fn a_ground_rack_and_its_modules_are_listed_planted_saved_and_loaded() {
    let engine = standing();
    let elements = engine.elements();
    let own = elements.iter().find(|one| one.id == Id(13)).unwrap();
    let modules = elements.iter().filter(|one| one.kind == Kind::Module);

    assert_eq!((own.kind, own.part), (Kind::RackField, None));
    assert_eq!(modules.clone().count(), 8);
    assert!(modules.into_iter().all(|one| one.field == Some(Id(13))));

    let plant = engine.plant();

    assert_eq!(plant.modules.len(), 8);
    assert!(plant.modules.iter().all(|module| {
        (module.plane.tilt - 15.0).abs() < 1e-9 && module.plane.azimuth.abs() < 1e-9
    }));
    super::reloads(&engine);

    let saved = engine.save().unwrap();

    assert!(
        saved.contains(concat!(
            r#"{"kind":"rackField","id":13,"centre":[20.0,4.0],"rack":{"width":4.6,"#,
            r#""length":4.31,"moduleType":12,"tilt":15.0,"spacing":2.61,"#,
            r#""modules":[[14,15,16,17],[18,19,20,21]]}}"#
        )),
        "{saved}"
    );
}

#[test]
fn a_ground_rack_is_refused_inside_a_buildings_wall_line_with_rows_that_touch_and_past_the_cap() {
    let mut engine = flat();
    let refused = |engine: &mut Engine, call: &Value| {
        let refusal = apply(engine, call).unwrap_err();

        (refusal.code, refusal.ids)
    };

    // Its middle inside the house, named, and a rack against its wall, clear of it by a sliver.
    assert_eq!(
        refused(&mut engine, &ground([5.0, 4.0], &json!({}))),
        (Code::InsideBuilding, vec![Id(1)])
    );
    assert_eq!(
        refused(&mut engine, &ground([20.0, 4.0], &json!({"spacing": 1.0}))),
        (Code::RowsTouch, vec![])
    );
    assert_eq!(
        refused(&mut engine, &ground([20.0, 4.0], &json!({"width": 0.5}))),
        (Code::NoRoom, vec![])
    );
    // Over 512 modules, refused before an id is drawn for one.
    assert_eq!(
        refused(
            &mut engine,
            &ground([40.0, 4.0], &json!({"width": 60.0, "length": 60.0}))
        ),
        (Code::TooManyModules, vec![])
    );
    assert_eq!(
        engine
            .elements()
            .iter()
            .filter(|one| one.kind == Kind::Module)
            .count(),
        0
    );

    let answer = apply(&mut engine, &ground([20.0, 4.0], &json!({}))).unwrap();

    assert_eq!(answer.created.first(), Some(&Id(13)));
}

#[test]
fn a_ground_rack_added_near_a_point_inside_a_house_takes_the_nearest_free_ground() {
    let mut engine = flat();

    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "rackField"}, "place": {"near": [5.0, 4.0]}}),
    )
    .unwrap();

    let rack = read(&engine, 13);
    let at: [f64; 2] = serde_json::from_value(rack["centre"].clone()).unwrap();
    let z = |corner: usize| rack["footing"][corner][2].as_f64().unwrap();

    assert_eq!(rack["needsNewPlace"], json!(false));
    // North or south of the house, whose roof reaches from z −0.3 to 8.3.
    assert!(z(0).min(z(2)) > 8.3 || z(0).max(z(2)) < -0.3, "{rack}");
    assert!((at[0] - 5.0).abs() < 1e-9, "{rack}");
}

#[test]
fn a_ground_rack_added_near_a_point_is_refused_as_at_one_by_its_recipe() {
    let mut engine = flat();
    let near = |sized: Value| {
        let mut object = json!({"kind": "rackField"});

        for (name, value) in sized.as_object().into_iter().flatten() {
            object[name] = value.clone();
        }

        json!({"op": "add", "object": object, "place": {"near": [20.0, 4.0]}})
    };

    for (sized, code) in [
        (json!({"spacing": 1.0}), Code::RowsTouch),
        (json!({"width": 0.5}), Code::NoRoom),
        (json!({"width": 60.0, "length": 60.0}), Code::TooManyModules),
    ] {
        let refusal = apply(&mut engine, &near(sized)).unwrap_err();

        assert_eq!((refusal.code, refusal.ids), (code, vec![]));
    }
}

#[test]
fn a_ray_strikes_a_ground_racks_footprint_between_its_rows_and_its_modules_as_modules() {
    let engine = standing();
    let between = engine.pick(&down(20.0, 4.0)).unwrap().unwrap();
    let module = engine.pick(&down(18.27, 5.3)).unwrap().unwrap();

    assert_eq!(
        (between.id, between.kind, between.building, between.part),
        (Id(13), Struck::GroundRackField, Id(13), Id(13))
    );
    assert_eq!(
        (module.id, module.kind, module.field, module.building),
        (Id(14), Struck::Module, Some(Id(13)), Id(13))
    );
}

#[test]
fn a_ground_racks_modules_are_wired_unwired_and_strung_as_a_roof_racks() {
    let mut engine = standing();

    apply(&mut engine, &json!({"op": "addString", "name": "Garten"})).unwrap();
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": [15, 14], "into": 22}),
    )
    .unwrap();

    assert_eq!(read(&engine, 22)["modules"], json!([15, 14]));
    assert_eq!(read(&engine, 14)["string"], json!(22));

    let string = json!(engine.strings());

    assert_eq!(
        (string[0]["tilt"].as_f64(), string[0]["azimuth"].as_f64()),
        (Some(15.0), Some(0.0))
    );

    apply(&mut engine, &json!({"op": "unwire", "ids": [15]})).unwrap();
    apply(&mut engine, &json!({"op": "autoString", "face": 13})).unwrap();

    assert_eq!(
        read(&engine, 23)["modules"],
        json!([15, 16, 17, 21, 20, 19, 18])
    );
    super::reloads(&engine);
}

#[test]
fn one_of_a_ground_racks_modules_is_never_moved_or_turned_alone_and_deleted_leaves_its_place_out() {
    let mut engine = standing();

    for call in [
        json!({"op": "move", "ids": [14], "offset": [1.0, 0.0]}),
        json!({"op": "rotate", "ids": [14], "centre": [18.0, 5.0], "angle": 90.0}),
    ] {
        let refusal = apply(&mut engine, &call).unwrap_err();

        assert_eq!((refusal.code, refusal.ids), (Code::WrongKind, vec![Id(14)]));
    }

    // #988: its place is left out, and brought back by `set`.
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [14]})).unwrap();

    assert_eq!(answer.deleted, [Id(14)]);
    assert_eq!(
        read(&engine, 13)["modules"],
        json!([[null, 15, 16, 17], [18, 19, 20, 21]])
    );

    let back = json!({"op": "set", "ids": [13], "property": "leftOut", "value": null});

    assert_eq!(apply(&mut engine, &back).unwrap().created, [Id(22)]);
    super::reloads(&engine);
}

#[test]
fn a_ground_racks_recipe_is_set_its_modules_made_again_and_back_to_back() {
    let mut engine = standing();
    let set = |property: &str, value: Value| json!({"op": "set", "ids": [13], "property": property, "value": value});

    // Spacing 3.5 m holds one row of four; back to back, one pair of three along its length.
    let answer = apply(&mut engine, &set("spacing", json!(3.5))).unwrap();

    assert_eq!(answer.deleted, [Id(18), Id(19), Id(20), Id(21)]);
    let mut pairs = set("backToBack", json!(true));

    pairs["tilt"] = json!(15.0);
    pairs["spacing"] = json!(3.5);
    apply(&mut engine, &pairs).unwrap();
    assert_eq!(
        read(&engine, 13)["modules"],
        json!([[14, 15, 16], [22, 23, 24]])
    );

    let planes: Vec<f64> = engine
        .plant()
        .modules
        .iter()
        .map(|module| module.plane.azimuth)
        .collect();

    assert_eq!(planes, [90.0, 90.0, 90.0, -90.0, -90.0, -90.0]);

    // Sized wider to a second pair, the first stays where it stood.
    let corner = |engine: &Engine| micro(&read(engine, 14))["corner"].clone();
    let before = corner(&engine);
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 6.9});

    apply(&mut engine, &wider).unwrap();
    assert_eq!(corner(&engine), before);
    assert_eq!(
        apply(&mut engine, &set("spacing", json!(2.0)))
            .unwrap_err()
            .code,
        Code::RowsTouch
    );
    super::reloads(&engine);
}

#[test]
fn a_ground_rack_is_moved_and_turned_with_its_modules_refused_inside_a_building() {
    let mut engine = standing();
    let corner = |engine: &Engine| read(engine, 15)["corner"][0].as_f64().unwrap();

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [13], "offset": [3.0, 0.5]}),
    )
    .unwrap();

    assert_eq!(read(&engine, 13)["centre"], json!([23.0, 4.5]));
    assert!((corner(&engine) - 21.854).abs() < 1e-9);
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    // Into the house: refused, naming the rack.
    let refusal = apply(
        &mut engine,
        &json!({"op": "move", "ids": [13], "offset": [-18.0, 0.0]}),
    )
    .unwrap_err();

    assert_eq!(
        (refusal.code, refusal.ids),
        (Code::InsideBuilding, vec![Id(13)])
    );

    // A quarter turn about its own middle: its rows face west, its modules with them.
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [13], "centre": [23.0, 4.5], "angle": 90.0}),
    )
    .unwrap();

    let turned = read(&engine, 13);

    assert_eq!(turned["turn"], json!(90.0));
    assert_eq!(turned["azimuth"], json!(90.0));
    assert!(
        engine
            .plant()
            .modules
            .iter()
            .all(|module| (module.plane.azimuth - 90.0).abs() < 1e-9)
    );
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);

    engine.undo().unwrap();

    assert_eq!(read(&engine, 13)["turn"], json!(0.0));
}

#[test]
fn a_ground_rack_sized_into_a_house_is_refused_naming_it_and_the_house() {
    let mut engine = flat();

    apply(&mut engine, &ground([-2.4, 4.0], &json!({}))).unwrap();

    let refusal = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 6.9}),
    )
    .unwrap_err();

    assert_eq!(
        (refusal.code, refusal.ids),
        (Code::InsideBuilding, vec![Id(13), Id(1)])
    );
}

#[test]
fn a_ground_rack_sized_wider_gains_a_column_its_anchor_and_its_modules_staying() {
    let mut engine = standing();

    let answer = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 5.8}),
    )
    .unwrap();
    let rack = micro(&read(&engine, 13));

    assert_eq!(answer.created, [Id(22), Id(23)]);
    assert_eq!(
        rack["modules"],
        json!([[14, 15, 16, 17, 22], [18, 19, 20, 21, 23]])
    );
    assert_eq!(rack["footing"][0], json!([17.7, 0.0, 6.155]));
    assert_eq!(rack["centre"], json!([20.6, 4.0]));
    assert_eq!(engine.kept(), engine.fresh());
}

#[test]
fn a_ground_rack_sized_narrower_loses_its_last_column_from_its_strings() {
    let mut engine = standing();

    apply(&mut engine, &json!({"op": "addString", "name": "Garten"})).unwrap();
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": [14, 15, 16, 17], "into": 22}),
    )
    .unwrap();

    let answer = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 3.5}),
    )
    .unwrap();

    assert_eq!(answer.deleted, [Id(17), Id(21)]);
    assert_eq!(read(&engine, 22)["modules"], json!([14, 15, 16]));

    // Past 512 modules, refused before an id is drawn: the rack stays as it was.
    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 13, "value": 40.0}),
    )
    .unwrap();

    let before = engine.save().unwrap();
    let refusal = apply(
        &mut engine,
        &json!({"op": "resize", "handle": "length", "id": 13, "value": 100.0}),
    )
    .unwrap_err();

    assert_eq!(
        (refusal.code, refusal.ids),
        (Code::TooManyModules, vec![Id(13)])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_ground_rack_is_duplicated_with_new_ids_and_no_wiring_and_deleted_with_its_modules() {
    let mut engine = standing();

    apply(&mut engine, &json!({"op": "addString", "name": "Garten"})).unwrap();
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": [14, 15], "into": 22}),
    )
    .unwrap();

    let copied = apply(&mut engine, &json!({"op": "duplicate", "ids": [13]})).unwrap();
    let racks = |engine: &Engine| {
        engine
            .elements()
            .iter()
            .filter(|one| one.kind == Kind::RackField)
            .count()
    };
    let modules = |engine: &Engine| {
        engine
            .elements()
            .iter()
            .filter(|one| one.kind == Kind::Module)
            .count()
    };

    assert_eq!((racks(&engine), modules(&engine)), (2, 16));
    assert_eq!(copied.created.len(), 9);
    assert_eq!(read(&engine, 22)["modules"], json!([14, 15]));
    assert!(copied.created.iter().all(|id| id.0 > 22));
    super::reloads(&engine);

    let deleted = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(deleted.deleted, (13..=21).map(Id).collect::<Vec<_>>());
    assert_eq!((racks(&engine), modules(&engine)), (1, 8));
    assert_eq!(read(&engine, 22)["modules"], json!([]));

    engine.undo().unwrap();

    assert_eq!(read(&engine, 22)["modules"], json!([14, 15]));
}

#[test]
fn a_building_moved_onto_a_ground_rack_is_not_refused_and_the_rack_needs_a_new_place() {
    let mut engine = standing();

    // The house, 10 m by 8 m, moves 14 m east: its east roof edge reaches the rack.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [14.0, 0.0]}),
    )
    .unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(true));
    // Save is refused naming the rack field (#988), not its modules.
    assert_eq!(engine.unplaced().unwrap(), [Id(13)]);
    assert_eq!(engine.kept(), engine.fresh());

    engine.undo().unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(false));
    assert_eq!(engine.unplaced().unwrap(), []);
}

#[test]
fn a_document_holds_a_ground_rack_only_as_its_recipe_makes_it_and_reads_one_in_a_house_as_misplaced()
 {
    let saved = standing().save().unwrap();
    let load = |document: &str| Engine::default().load(document);

    // A row short of its recipe's columns.
    let short = saved.replacen(
        "[[14,15,16,17],[18,19,20,21]]",
        "[[14,15,16],[18,19,20,21]]",
        1,
    );
    let refusal = load(&short).unwrap_err();

    assert_eq!(
        (refusal.code, refusal.ids),
        (Code::MalformedDocument, vec![Id(13)])
    );

    // An id of its modules past the counter.
    let late = saved.replacen(r#""nextId":22"#, r#""nextId":19"#, 1);

    assert_eq!(load(&late).unwrap_err().code, Code::IdBeyondCounter);

    // In a house: stored and read, needing a new place.
    let inside = saved.replacen(r#""centre":[20.0,4.0]"#, r#""centre":[5.0,4.0]"#, 1);
    let mut engine = Engine::default();

    engine.load(&inside).unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
}

#[test]
fn wiring_a_ground_racks_module_answers_its_string_and_its_line_drops_straight_down() {
    let mut engine = standing();

    apply(
        &mut engine,
        &json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
            "place": {"part": 2, "edge": 8, "offset": 2.0},
        }),
    )
    .unwrap();
    // Inverter 22 on the wall; string 23.
    apply(&mut engine, &json!({"op": "addString", "name": "Garten"})).unwrap();
    apply(&mut engine, &super::strings::set(23, "device", &json!(7))).unwrap();

    let wired = apply(
        &mut engine,
        &json!({"op": "wire", "ids": [15, 14], "into": 23}),
    )
    .unwrap();

    assert_eq!(json!(wired.changed.derived[&Id(15)]), read(&engine, 15));

    let line = json!(wired.lines.iter().find(|line| line.from == Id(23)).unwrap());
    let first = &line["points"][0];
    let down = &line["points"][1];

    // From the middle of module 15 straight down to the ground.
    assert_eq!(first[0], down[0]);
    assert_eq!(first[2], down[2]);
    assert!(down[1].as_f64().unwrap() < first[1].as_f64().unwrap());
}
