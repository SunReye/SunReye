use serde_json::{Value, json};

use super::delete::deleted;
use super::placed;
use super::resize::resize;
use crate::{AddRoofItem, AddWallItem, Answer, Code, Engine, Id, Operation, ReadyRoof, Refusal};

/// An operation as a host sends it.
fn apply(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    engine.apply(&operation(call))
}

fn operation(call: &Value) -> Operation {
    serde_json::from_value(call.clone()).unwrap()
}

/// What the engine reads of the item `id`.
fn item(engine: &Engine, id: u64) -> Value {
    json!(engine.read(&[Id(id)]).unwrap().derived[&Id(id)])
}

/// A Satteldach with a wall item 1 m wide, 2 m along its south wall: item 13.
fn windowed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let window = json!({"op": "addWallItem", "part": 2, "edge": 8, "offset": 2.0, "width": 1.0});

    apply(&mut engine, &window).unwrap();

    engine
}

#[test]
fn a_wall_item_stands_on_its_edge_and_its_building_keeps_its_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let window = json!({"op": "addWallItem", "part": 2, "edge": 8, "offset": 2.0, "width": 1.0});
    let answer = apply(&mut engine, &window).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert!(answer.changed.meshes.is_empty());
    assert_eq!(
        json!(answer.changed.derived[&Id(13)]),
        json!({
            "kind": "wallItem", "part": 2, "edge": 8, "offset": 2.0, "width": 1.0,
            "needsNewPlace": false
        })
    );
    assert_eq!(item(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(saved.contains(
        r#""items":[{"kind":"wall","id":13,"part":2,"edge":8,"offset":2.0,"width":1.0}]"#
    ));
    assert!(saved.contains(r#""recipe":{"generator":"readyRoof""#));
    super::reloads(&engine);
}

fn wall_item(edge: u64, offset: f64, width: f64) -> Value {
    json!({"op": "addWallItem", "part": 2, "edge": edge, "offset": offset, "width": width})
}

fn needs_new_place(engine: &Engine, id: u64) -> bool {
    item(engine, id)["needsNewPlace"] == json!(true)
}

#[test]
fn a_wall_item_reaching_past_its_edges_end_is_added_needing_a_new_place() {
    // The south wall is 10 m long.
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &wall_item(8, 9.0, 1.0)).unwrap();
    apply(&mut engine, &wall_item(8, 9.5, 1.0)).unwrap();
    apply(&mut engine, &wall_item(8, 12.0, 1.0)).unwrap();

    assert!(!needs_new_place(&engine, 13));
    assert!(needs_new_place(&engine, 14));
    assert!(needs_new_place(&engine, 15));
    assert_eq!(item(&engine, 15)["offset"], json!(12.0));
    super::reloads(&engine);
}

#[test]
fn a_wall_item_is_refused_off_a_wall_line_or_without_a_size() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let refused = |code, ids: &[u64]| {
        Err(Refusal {
            code,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };
    let mut add = |call: Value| apply(&mut engine, &call);

    assert_eq!(
        add(wall_item(99, 1.0, 1.0)),
        refused(Code::UnknownId, &[99])
    );
    // A face is no edge, and a point no part.
    assert_eq!(
        add(wall_item(11, 1.0, 1.0)),
        refused(Code::WrongKind, &[11])
    );
    assert_eq!(
        add(json!({"op": "addWallItem", "part": 3, "edge": 8, "offset": 1.0, "width": 1.0})),
        refused(Code::WrongKind, &[3])
    );
    assert_eq!(
        add(json!({"op": "addWallItem", "part": 99, "edge": 8, "offset": 1.0, "width": 1.0})),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        add(wall_item(8, -0.1, 1.0)),
        refused(Code::InvalidNumber, &[])
    );
    assert_eq!(
        add(wall_item(8, 1.0, 0.0)),
        refused(Code::InvalidNumber, &[])
    );

    // No number of a document, but one a native host can pass.
    let endless = Operation::AddWallItem(AddWallItem {
        part: Id(2),
        edge: Id(8),
        offset: 1.0,
        width: f64::INFINITY,
    });

    assert_eq!(engine.apply(&endless), refused(Code::InvalidNumber, &[]));
    assert_eq!(engine.save().unwrap(), before);
}

fn roof_item(face: u64, centre: [f64; 2]) -> Value {
    json!({"op": "addRoofItem", "part": 2, "face": face, "centre": centre})
}

#[test]
fn a_roof_item_lies_on_its_face_and_its_building_keeps_its_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // The south face, face 11.
    let answer = apply(&mut engine, &roof_item(11, [5.0, 6.0])).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert!(answer.changed.meshes.is_empty());
    assert_eq!(
        item(&engine, 13),
        json!({
            "kind": "roofItem", "part": 2, "face": 11, "centre": [5.0, 6.0],
            "needsNewPlace": false
        })
    );
    assert_eq!(item(&engine, 13), json!(answer.changed.derived[&Id(13)]));
    assert!(
        saved
            .contains(r#""items":[{"kind":"roof","id":13,"part":2,"face":11,"centre":[5.0,6.0]}]"#)
    );
    assert!(saved.contains(r#""recipe":{"generator":"readyRoof""#));
    super::reloads(&engine);
}

#[test]
fn a_roof_item_is_refused_off_its_parts_faces() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let refused = |code, id: u64| {
        Err(Refusal {
            code,
            ids: vec![Id(id)],
        })
    };

    assert_eq!(
        apply(&mut engine, &roof_item(99, [5.0, 6.0])),
        refused(Code::UnknownId, 99)
    );
    assert_eq!(
        apply(&mut engine, &roof_item(8, [5.0, 6.0])),
        refused(Code::WrongKind, 8)
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "addRoofItem", "part": 1, "face": 11, "centre": [5.0, 6.0]})
        ),
        refused(Code::WrongKind, 1)
    );

    let nowhere = Operation::AddRoofItem(AddRoofItem {
        part: Id(2),
        face: Id(11),
        centre: [f64::NAN, 6.0],
    });

    assert_eq!(
        engine.apply(&nowhere),
        Err(Refusal {
            code: Code::InvalidNumber,
            ids: vec![]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

/// Where the wall item `id` stands and whether it needs a new place.
fn standing(engine: &Engine, id: u64) -> (u64, f64, bool) {
    let item = item(engine, id);

    (
        item["edge"].as_u64().unwrap(),
        item["offset"].as_f64().unwrap(),
        needs_new_place(engine, id),
    )
}

#[test]
fn a_split_edge_leaves_each_wall_item_on_the_piece_it_stands_on() {
    let mut engine = windowed();

    apply(&mut engine, &wall_item(8, 5.0, 1.0)).unwrap();
    apply(&mut engine, &wall_item(8, 3.5, 1.0)).unwrap();
    apply(&mut engine, &wall_item(8, 4.0, 0.5)).unwrap();

    // The south wall split 4 m along: point 17, and the end piece is edge 18.
    let answer = engine
        .apply(&super::insert_point::inserted(8, 4.0))
        .unwrap();

    assert_eq!(answer.created, [17, 18].map(Id).to_vec());
    assert_eq!(standing(&engine, 13), (8, 2.0, false));
    assert_eq!(standing(&engine, 14), (18, 1.0, false));
    // Across the split it stays on the start piece, and reaches past its end.
    assert_eq!(standing(&engine, 15), (8, 3.5, true));
    assert_eq!(standing(&engine, 16), (18, 0.0, false));
    // The answer tells the items that changed, and only those.
    assert_eq!(
        answer
            .changed
            .derived
            .keys()
            .copied()
            .filter(|id| (13..=16).contains(&id.0))
            .collect::<Vec<_>>(),
        [14, 15, 16].map(Id)
    );
    super::reloads(&engine);
}

#[test]
fn a_deleted_point_measures_the_other_edges_wall_items_again_on_the_kept_one() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The south wall in two pieces: edge 8 for 4 m, then edge 14 from point 13.
    engine
        .apply(&super::insert_point::inserted(8, 4.0))
        .unwrap();
    apply(&mut engine, &wall_item(8, 1.0, 1.0)).unwrap();
    apply(&mut engine, &wall_item(14, 2.0, 1.0)).unwrap();

    let answer = engine.apply(&super::delete_point::deleted(13)).unwrap();

    assert_eq!(answer.deleted, [13, 14].map(Id).to_vec());
    assert_eq!(standing(&engine, 15), (8, 1.0, false));
    assert_eq!(standing(&engine, 16), (8, 6.0, false));
    super::reloads(&engine);
}

#[test]
fn merged_faces_leave_their_roof_items_on_the_larger_one() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);

    // On the west hip end 11, on the long north face 14, and on the west wall 7.
    apply(&mut engine, &roof_item(11, [1.0, 4.0])).unwrap();
    apply(&mut engine, &roof_item(14, [5.0, 1.0])).unwrap();
    apply(&mut engine, &wall_item(7, 1.0, 1.0)).unwrap();

    // The north-west corner goes: the north eave 10 runs on as the west one did, and the hip
    // end merges into the long face.
    let answer = engine.apply(&super::delete_point::deleted(3)).unwrap();

    assert_eq!(answer.deleted, [3, 7, 11].map(Id).to_vec());
    assert_eq!(
        item(&engine, 15),
        json!({
            "kind": "roofItem", "part": 2, "face": 14, "centre": [1.0, 4.0],
            "needsNewPlace": false
        })
    );
    assert_eq!(item(&engine, 16)["face"], json!(14));
    // 10 m of north wall lie before it now.
    assert_eq!(standing(&engine, 17), (10, 11.0, false));
    super::reloads(&engine);
}

/// A Satteldach with a wall item on its south wall, 13, one on its east wall, 14, and a roof
/// item on its south face, 15.
fn furnished() -> Engine {
    let mut engine = windowed();

    apply(&mut engine, &wall_item(9, 1.0, 1.0)).unwrap();
    apply(&mut engine, &roof_item(11, [5.0, 6.0])).unwrap();

    engine
}

#[test]
fn a_deleted_face_leaves_its_roof_items_needing_a_new_place() {
    let mut engine = furnished();
    let answer = engine.apply(&deleted(&[11])).unwrap();

    assert_eq!(answer.deleted, vec![Id(11)]);
    assert!(needs_new_place(&engine, 15));
    assert_eq!(json!(answer.changed.derived[&Id(15)]), item(&engine, 15));
    assert_eq!(item(&engine, 15)["face"], json!(11));
    assert!(!needs_new_place(&engine, 13));
    super::reloads(&engine);
}

#[test]
fn a_deleted_edge_leaves_its_parts_items_needing_a_new_place() {
    let mut engine = furnished();
    // The south wall goes, and with it the part: its other edges stay as lines.
    let answer = engine.apply(&deleted(&[8])).unwrap();

    // No part is left: the grid object goes too.
    assert_eq!(answer.deleted, [0, 2, 8, 11, 12].map(Id).to_vec());
    assert!([13, 14, 15].iter().all(|&id| needs_new_place(&engine, id)));
    assert_eq!(
        answer.changed.derived.keys().copied().collect::<Vec<_>>(),
        [13, 14, 15].map(Id)
    );
    super::reloads(&engine);
}

#[test]
fn a_building_that_only_items_are_left_of_stays_until_it_is_deleted() {
    let mut engine = furnished();
    // The part takes its wall line along: no point or edge is left.
    let answer = engine.apply(&deleted(&[2])).unwrap();

    // And the grid object, as no part is left.
    assert_eq!(
        answer.deleted,
        std::iter::once(0).chain(2..=12).map(Id).collect::<Vec<_>>()
    );
    assert!([13, 14, 15].iter().all(|&id| needs_new_place(&engine, id)));
    super::reloads(&engine);

    let answer = engine.apply(&deleted(&[1])).unwrap();

    assert_eq!(answer.deleted, [1, 13, 14, 15].map(Id).to_vec());
    assert_eq!(
        engine.save().unwrap(),
        r#"{"version":1,"nextId":16,"scene":{"buildings":[]}}"#
    );
}

#[test]
fn a_deleted_item_goes_alone_and_its_building_keeps_its_recipe() {
    let mut engine = furnished();
    let before = engine.save().unwrap();
    let answer = engine.apply(&deleted(&[14])).unwrap();

    assert_eq!(answer.deleted, vec![Id(14)]);
    assert_eq!(answer.changed, crate::Reading::default());
    assert_eq!(
        engine.save().unwrap(),
        before.replace(
            r#",{"kind":"wall","id":14,"part":2,"edge":9,"offset":1.0,"width":1.0}"#,
            ""
        )
    );
    assert!(before.contains(r#""recipe""#) && before.contains(r#""id":14,"part""#));
}

#[test]
fn a_ready_roof_made_again_keeps_its_items_on_the_ids_that_survive() {
    let mut engine = furnished();
    let items = |engine: &Engine| [13, 14, 15].map(|id| item(engine, id));
    let before = items(&engine);

    // The east wall 2 m outward: every id survives.
    let answer = engine
        .apply(&resize(r#""id":1,"handle":"edge","edge":9,"value":2.0"#))
        .unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    assert_eq!(items(&engine), before);
    assert!(engine.save().unwrap().contains(r#""width":12.0"#));
    super::reloads(&engine);
}

#[test]
fn a_wall_made_shorter_than_its_item_reaches_flags_it_until_it_is_long_enough_again() {
    let mut engine = furnished();
    let mut east = |by: f64| {
        let call = format!(r#""id":1,"handle":"edge","edge":9,"value":{by:?}"#);

        engine.apply(&resize(&call)).unwrap();

        // The item from 2 m to 3 m along the south wall.
        standing(&engine, 13)
    };

    assert_eq!(east(-7.5), (8, 2.0, true));
    assert_eq!(east(0.5), (8, 2.0, false));
}

#[test]
fn a_stretched_building_keeps_its_items() {
    let mut engine = furnished();

    // A typed pitch drops the recipe: the building stretches from here on.
    apply(
        &mut engine,
        &json!({"op": "setPitch", "face": 11, "pitch": 30.0}),
    )
    .unwrap();

    let before = [13, 14, 15].map(|id| item(&engine, id));

    engine
        .apply(&resize(r#""id":1,"handle":"edge","edge":9,"value":2.0"#))
        .unwrap();

    assert!(!engine.save().unwrap().contains(r#""recipe""#));
    assert_eq!([13, 14, 15].map(|id| item(&engine, id)), before);
}

fn centre(engine: &Engine, id: u64) -> Value {
    item(engine, id)["centre"].clone()
}

#[test]
fn a_roof_item_goes_with_its_part_when_that_is_moved_or_turned() {
    let mut engine = furnished();

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [3.0, -2.0]}),
    )
    .unwrap();
    assert_eq!(centre(&engine, 15), json!([8.0, 4.0]));

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [2], "offset": [-3.0, 2.0]}),
    )
    .unwrap();
    assert_eq!(centre(&engine, 15), json!([5.0, 6.0]));

    // A quarter turn clockwise about the origin: east becomes south.
    let turn = json!({"op": "rotate", "ids": [1], "centre": [0.0, 0.0], "angle": 90.0});

    apply(&mut engine, &turn).unwrap();
    assert_eq!(centre(&engine, 15), json!([-6.0, 5.0]));
    assert!(engine.save().unwrap().contains(r#""recipe""#));
    assert!([13, 14, 15].iter().all(|&id| !needs_new_place(&engine, id)));
}

#[test]
fn a_roof_item_stays_where_only_some_of_its_parts_points_move() {
    let mut engine = furnished();

    // The south-east corner alone.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [5], "offset": [1.0, 1.0]}),
    )
    .unwrap();

    assert_eq!(centre(&engine, 15), json!([5.0, 6.0]));
}

#[test]
fn a_document_whose_item_has_no_size_or_names_an_id_never_given_is_refused() {
    let saved = windowed().save().unwrap();
    let load = |from: &str, to: &str| {
        assert!(saved.contains(from));

        Engine::default().load(&saved.replace(from, to))
    };
    let refused = |code| {
        Err(Refusal {
            code,
            ids: vec![Id(13)],
        })
    };

    assert_eq!(
        load(r#""width":1.0}"#, r#""width":0.0}"#),
        refused(Code::InvalidNumber)
    );
    assert_eq!(
        load(r#""offset":2.0"#, r#""offset":-2.0"#),
        refused(Code::InvalidNumber)
    );
    // An id still to come would one day be another element's.
    assert_eq!(
        load(r#""part":2,"edge":8"#, r#""part":2,"edge":14"#),
        refused(Code::IdBeyondCounter)
    );
    assert_eq!(
        load(r#""part":2,"edge":8"#, r#""part":14,"edge":8"#),
        refused(Code::IdBeyondCounter)
    );
    assert_eq!(
        load(r#""offset":2.0"#, r#""offset":2.0,"depth":1.0"#)
            .unwrap_err()
            .code,
        Code::UnknownField
    );
}

#[test]
fn a_building_of_only_items_stays_put_when_another_is_moved() {
    let mut engine = furnished();

    engine.apply(&deleted(&[2])).unwrap();
    // Another building, 16.
    apply(
        &mut engine,
        &json!({"op": "drawRectangle", "corners": [[20.0, 0.0], [24.0, 4.0]], "eaveHeight": 3.0}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [16], "offset": [3.0, -2.0]}),
    )
    .unwrap();

    assert_eq!(centre(&engine, 15), json!([5.0, 6.0]));

    // Its own id still takes its items along.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [3.0, -2.0]}),
    )
    .unwrap();

    assert_eq!(centre(&engine, 15), json!([8.0, 4.0]));
}

#[test]
fn a_wall_item_ending_on_the_end_of_a_turned_wall_stands() {
    for turn in [10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0] {
        let mut engine = Engine::default();
        let roof = json!({
            "op": "placeRoof", "roof": "satteldach", "corner": [0.0, 0.0], "width": 10.0,
            "depth": 8.0, "eaveHeight": 3.0, "top": 7.0, "turn": turn
        });

        apply(&mut engine, &roof).unwrap();
        // A length is worked out from its ends: 10 m may come out a rounding short.
        apply(&mut engine, &wall_item(8, 9.0, 1.0)).unwrap();

        assert!(!needs_new_place(&engine, 13), "turned {turn}");
    }
}

#[test]
fn a_moved_part_takes_only_its_own_roof_items_along() {
    // A house, part 15 under face 17, and its garage, part 16 under face 18.
    let mut engine = super::delete::garaged();
    let on = |part: u64, face: u64, centre: [f64; 2]| json!({"op": "addRoofItem", "part": part, "face": face, "centre": centre});

    apply(&mut engine, &on(15, 17, [2.0, 2.0])).unwrap();
    apply(&mut engine, &on(16, 18, [5.0, 2.0])).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [16], "offset": [1.0, 0.0]}),
    )
    .unwrap();

    assert_eq!(centre(&engine, 19), json!([2.0, 2.0]));
    assert_eq!(centre(&engine, 20), json!([6.0, 2.0]));
}

#[test]
fn a_roof_item_lies_on_a_fixed_face_as_on_any_other() {
    let mut engine = Engine::default();
    // A model whose one face is a millimetre off flat: kept fixed, face 11.
    let model = json!({
        "op": "importBuilding",
        "wallLine": [[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
        "eaveHeight": 3.0,
        "faces": [[[0.0, 3.0011, 8.0], [10.0, 3.0, 8.0], [10.0, 7.0, 0.0], [0.0, 7.0, 0.0]]]
    });

    apply(&mut engine, &model).unwrap();
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""fixedFaces":[{"id":11,"#)
    );
    apply(&mut engine, &roof_item(11, [5.0, 4.0])).unwrap();
    assert!(!needs_new_place(&engine, 12));

    // The whole building moved takes it along; the fixed face deleted leaves it without a place.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [1.0, 1.0]}),
    )
    .unwrap();
    assert_eq!(centre(&engine, 12), json!([6.0, 5.0]));
    engine.apply(&deleted(&[11])).unwrap();
    assert!(needs_new_place(&engine, 12));
    super::reloads(&engine);
}

#[test]
fn drawings_joined_by_a_line_keep_the_items_of_both() {
    let mut engine = furnished();
    let second = json!({
        "op": "placeRoof", "roof": "satteldach", "corner": [20.0, 0.0],
        "width": 10.0, "depth": 8.0, "eaveHeight": 3.0, "top": 7.0,
    });

    // A second house, 16, east of the first: its south wall 23 takes the item 28.
    apply(&mut engine, &second).unwrap();
    apply(
        &mut engine,
        &json!({"op": "addWallItem", "part": 17, "edge": 23, "offset": 2.0, "width": 1.0}),
    )
    .unwrap();
    // Both lose their south wall and so their part: two drawings that hold items.
    engine.apply(&deleted(&[8])).unwrap();
    engine.apply(&deleted(&[23])).unwrap();

    // A line from the first's north-east corner to the second's north-west one makes them one.
    let line = json!({"op": "drawLine", "points": [[10.0, 0.0], [20.0, 0.0]]});
    let answer = apply(&mut engine, &line).unwrap();

    assert_eq!(answer.deleted, [Id(16)]);
    assert!(
        [13, 14, 15, 28]
            .iter()
            .all(|&id| needs_new_place(&engine, id))
    );

    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let items = saved["scene"]["buildings"][0]["items"].as_array().unwrap();
    let ids: Vec<&Value> = items.iter().map(|item| &item["id"]).collect();

    assert_eq!(ids, [13, 14, 15, 28]);
    super::reloads(&engine);
}
