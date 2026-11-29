//! Duplicate (ADR 31): a copy 1 m east past the original's far side, or past what stands
//! there. It is never refused for its place.

use serde_json::{Value, json};

use super::draw_line::draw;
use super::draw_rectangle::beside;
use super::r#move::{drawn, moved};
use super::place_dormer::{dormer, on_a_satteldach};
use super::resize::resize;
use super::{corners, placed, reloads};
use crate::{
    Answer, Code, Derived, DrawRectangle, Duplicate, Engine, Id, ImportBuilding, Mesh, Operation,
    PlaceDormer, ReadyDormer, ReadyRoof, Refusal, Warning,
};

fn duplicated(engine: &mut Engine, ids: &[u64]) -> Result<Answer, Refusal> {
    engine.apply(&Operation::Duplicate(Duplicate {
        ids: ids.iter().copied().map(Id).collect(),
    }))
}

/// The saved buildings.
fn buildings(engine: &Engine) -> Vec<Value> {
    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"].as_array().unwrap().clone()
}

#[test]
fn a_copied_building_stands_a_metre_east_past_the_original_under_ids_of_its_own() {
    let mut engine = drawn();
    let before = engine.save().unwrap();
    let answer = duplicated(&mut engine, &[1]).unwrap();

    // The rectangle reaches from x = 0 to 4: its copy from 5 to 9, every id 11 on.
    assert_eq!(answer.created, (12..23).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.deleted, []);
    assert_eq!(
        buildings(&engine)[1],
        json!({
            "id": 12,
            "points": [
                {"id": 14, "x": 9.0, "z": -3.0}, {"id": 15, "x": 5.0, "z": -3.0},
                {"id": 16, "x": 5.0, "z": 0.0}, {"id": 17, "x": 9.0, "z": 0.0},
            ],
            "edges": [
                {"id": 18, "from": 14, "to": 15}, {"id": 19, "from": 15, "to": 16},
                {"id": 20, "from": 16, "to": 17}, {"id": 21, "from": 17, "to": 14},
            ],
            "parts": [{
                "id": 13,
                "wallLine": [
                    {"edge": 18, "overhang": 0.3}, {"edge": 19, "overhang": 0.3},
                    {"edge": 20, "overhang": 0.3}, {"edge": 21, "overhang": 0.3},
                ],
                "eaveHeight": 2.5,
                "faces": [{"id": 22, "pitch": 0.0, "height": 2.5}],
            }],
        })
    );
    // The original is as it was, and one undo takes the copy back.
    assert_eq!(buildings(&engine)[0], buildings(&drawn())[0]);
    engine.undo().unwrap();
    assert_eq!(
        engine.save().unwrap(),
        before.replace(r#""nextId":12"#, r#""nextId":23"#)
    );
}

/// Where a building's walls reach from and to along x.
fn reach(building: &Value) -> (f64, f64) {
    let east = building["points"].as_array().unwrap().iter();
    let east = east.map(|point| point["x"].as_f64().unwrap());

    east.fold((f64::INFINITY, f64::NEG_INFINITY), |(near, far), x| {
        (near.min(x), far.max(x))
    })
}

#[test]
fn a_copy_steps_a_metre_past_each_building_that_stands_in_its_way() {
    let mut engine = drawn();

    // One building from x = 6 to 10, where the copy would stand from 5 to 9, and one from
    // 12 to 16, wall to wall with a copy a metre past the first.
    engine.apply(&beside(6.0)).unwrap();
    engine.apply(&beside(12.0)).unwrap();
    duplicated(&mut engine, &[1]).unwrap();

    assert_eq!(reach(&buildings(&engine)[3]), (17.0, 21.0));
    // The next copy is clear a metre past the one in its way.
    duplicated(&mut engine, &[23]).unwrap();
    assert_eq!(reach(&buildings(&engine)[4]), (22.0, 26.0));
}

#[test]
fn a_building_out_of_a_copys_way_does_not_move_it_on() {
    let mut engine = drawn();

    // South of where the copy stands, clear of it.
    engine
        .apply(&Operation::DrawRectangle(DrawRectangle {
            corners: [[5.0, 2.0], [9.0, 5.0]],
            eave_height: 2.5,
        }))
        .unwrap();
    duplicated(&mut engine, &[1]).unwrap();

    assert_eq!(reach(&buildings(&engine)[2]), (5.0, 9.0));
}

fn refusal(code: Code, ids: &[u64]) -> Refusal {
    Refusal {
        code,
        ids: ids.iter().map(|&id| Id(id)).collect(),
    }
}

#[test]
fn an_id_the_scene_lacks_or_one_of_no_building_or_part_is_refused() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    assert_eq!(
        duplicated(&mut engine, &[1, 99]),
        Err(refusal(Code::UnknownId, &[99]))
    );
    // A point, an edge and a face.
    assert_eq!(
        duplicated(&mut engine, &[3, 2, 7, 11]),
        Err(refusal(Code::WrongKind, &[3, 7, 11]))
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_copied_ready_roof_keeps_its_recipe_where_it_stands_and_is_sized_by_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The original is building 1 with ids to 12: its copy is building 13, its east edge 21.
    duplicated(&mut engine, &[1]).unwrap();

    assert_eq!(
        buildings(&engine)[1]["recipe"],
        json!({
            "generator": "readyRoof", "roof": "satteldach", "corner": [11.0, 0.0],
            "width": 10.0, "depth": 8.0, "eaveHeight": 3.0, "top": 7.0, "turn": 0.0,
        })
    );
    engine
        .apply(&resize(r#""id":13,"handle":"edge","edge":21,"value":2.0"#))
        .unwrap();
    assert_eq!(reach(&buildings(&engine)[1]), (11.0, 23.0));
    assert_eq!(reach(&buildings(&engine)[0]), (0.0, 10.0));
}

/// The Satteldach with a Schleppgaube about (5, 6) on its south face, part 13 with ids to
/// 22, a roof item 23 on that face and a wall item 24 on the dormer's front, edge 19.
fn furnished() -> Engine {
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));
    let items = [
        json!({"op": "addRoofItem", "part": 2, "face": 11, "centre": [2.0, 6.0]}),
        json!({"op": "addWallItem", "part": 13, "edge": 19, "offset": 0.5, "width": 1.0}),
    ];

    for item in items {
        engine
            .apply(&serde_json::from_value(item).unwrap())
            .unwrap();
    }

    engine
}

#[test]
fn a_copied_building_takes_its_dormers_and_items_along_under_ids_of_their_own() {
    let mut engine = furnished();
    let answer = duplicated(&mut engine, &[1]).unwrap();
    let copy = &buildings(&engine)[1];

    // The house has no recipe, a dormer stands on it: ids 1 to 24, the copy's 25 to 48.
    assert_eq!(answer.created, (25..49).map(Id).collect::<Vec<_>>());
    assert_eq!(copy["parts"][1]["standing"], json!({"face": 35}));
    assert_eq!(
        copy["items"],
        json!([
            {"kind": "roof", "id": 47, "part": 26, "face": 35, "centre": [13.0, 6.0]},
            {"kind": "wall", "id": 48, "part": 37, "edge": 43, "offset": 0.5, "width": 1.0},
        ])
    );
    // Neither item has lost its place, and the copy is drawn as the original, 11 m east.
    for id in [47, 48] {
        assert!(matches!(
            answer.changed.derived[&Id(id)],
            Derived::RoofItem {
                needs_new_place: false,
                ..
            } | Derived::WallItem {
                needs_new_place: false,
                ..
            }
        ));
    }

    let original = engine.read(&[Id(1)]).unwrap();
    let east = |mesh: &Mesh| -> Vec<[i64; 3]> {
        let corners = corners(mesh).into_iter();

        corners.map(|[x, y, z]| [x + 11_000, y, z]).collect()
    };

    assert_eq!(
        corners(&answer.changed.meshes[&Id(35)]),
        east(&original.meshes[&Id(11)])
    );
    assert_eq!(
        corners(&answer.changed.meshes[&Id(46)]),
        east(&original.meshes[&Id(22)])
    );
    reloads(&engine);
}

#[test]
fn a_copied_building_takes_its_fixed_faces_along() {
    // A face that leans: no base edge and pitch give it, so it is kept fixed, face 11.
    let leaning = [
        [0.0, 3.5, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 0.0],
        [0.0, 7.0, 0.0],
    ];
    let model = ImportBuilding {
        wall_line: vec![[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
        eave_height: 3.0,
        faces: vec![leaning.to_vec()],
    };
    let mut engine = Engine::default();

    engine.apply(&Operation::ImportBuilding(model)).unwrap();
    duplicated(&mut engine, &[1]).unwrap();

    assert_eq!(
        buildings(&engine)[1]["parts"][0]["fixedFaces"],
        json!([{
            "id": 22,
            "polygon": [[11.0, 3.5, 8.0], [21.0, 3.0, 8.0], [21.0, 7.0, 0.0], [11.0, 7.0, 0.0]],
        }])
    );
    reloads(&engine);
}

/// Where the last `count` saved points of the first building reach from and to along x.
fn last(engine: &Engine, count: usize) -> (f64, f64) {
    let house = &buildings(engine)[0];
    let points = house["points"].as_array().unwrap();

    reach(&json!({"points": points[points.len() - count..]}))
}

#[test]
fn a_copied_part_stays_a_part_of_its_building_whose_recipe_goes() {
    let mut engine = Engine::default();
    let house = json!({"op": "placeTemplate", "template": "lHouse", "corner": [0.0, 0.0]});

    engine
        .apply(&serde_json::from_value(house).unwrap())
        .unwrap();

    // The wing, part 13, from x = 6 to 12: a part, four points, four edges and two faces, and
    // its three openings with it. The template's own openings are 24 to 32.
    let answer = duplicated(&mut engine, &[13]).unwrap();
    let house = &buildings(&engine)[0];

    assert_eq!(answer.created, (33..47).map(Id).collect::<Vec<_>>());
    assert_eq!(buildings(&engine).len(), 1);
    assert_eq!(house["parts"].as_array().unwrap().len(), 3);
    assert_eq!(house["parts"][2]["id"], json!(33));
    assert_eq!(house["items"].as_array().unwrap().len(), 12);
    assert_eq!(house["recipe"], Value::Null);
    assert_eq!(last(&engine, 4), (13.0, 19.0));
    reloads(&engine);
}

/// The Satteldach with Schleppgauben 2 m wide on its south face about (1.5, 6), part 13,
/// and about (4.5, 6), part 23: 1 m of roof between their cheeks.
fn dormers() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for x in [1.5, 4.5] {
        let dormer = PlaceDormer {
            middle: [x, 6.0],
            ..dormer(ReadyDormer::Schleppgaube, Some(1.0))
        };

        engine.apply(&Operation::PlaceDormer(dormer)).unwrap();
    }

    engine
}

#[test]
fn a_dormers_copy_stands_on_its_face_past_the_dormer_it_would_share_ground_with() {
    let mut engine = dormers();

    // A metre past its far side at x = 2.5 stands the other dormer, to 5.5.
    let answer = duplicated(&mut engine, &[13]).unwrap();
    let copy = &buildings(&engine)[0]["parts"][3];

    assert_eq!(answer.created, (33..43).map(Id).collect::<Vec<_>>());
    assert_eq!(copy["standing"], json!({"face": 11}));
    assert_eq!(last(&engine, 4), (6.5, 8.5));
    reloads(&engine);
}

#[test]
fn a_dormers_copy_landing_off_its_face_is_kept_with_a_warning_naming_it_and_the_face() {
    let mut engine = dormers();

    // The copy of the dormer from 3.5 to 5.5 lands from 6.5 to 8.5: on its face, unwarned.
    assert_eq!(duplicated(&mut engine, &[23]).unwrap().warnings, []);

    // The face ends at x = 10.3: the next copy, from 9.5 to 11.5, lands off it.
    let answer = duplicated(&mut engine, &[33]).unwrap();

    assert_eq!(last(&engine, 4), (9.5, 11.5));
    assert_eq!(
        answer.warnings,
        [Warning {
            code: Code::OffFace,
            ids: vec![answer.created[0], Id(11)],
        }]
    );
}

#[test]
fn a_dormer_cheek_to_cheek_with_where_a_copy_lands_is_not_in_its_way() {
    let mut engine = dormers();

    // The other dormer from x = 5.5 to 7.5: the copy lands from 3.5 to 5.5, beside it.
    engine.apply(&moved(&[23], [2.0, 0.0])).unwrap();
    duplicated(&mut engine, &[13]).unwrap();

    assert_eq!(last(&engine, 4), (3.5, 5.5));
}

#[test]
fn a_copied_part_takes_the_parts_on_its_faces_and_the_items_on_it_along() {
    let mut engine = furnished();
    // The house's part, 2, with the dormer and both items: it reaches from x = 0 to 10.
    let answer = duplicated(&mut engine, &[2]).unwrap();
    let house = &buildings(&engine)[0];

    assert_eq!(answer.created, (25..48).map(Id).collect::<Vec<_>>());
    assert_eq!(buildings(&engine).len(), 1);
    // The copied dormer stands on the copied face, not beside its original on face 11.
    assert_eq!(house["parts"][2]["id"], json!(25));
    assert_eq!(house["parts"][3]["standing"], json!({"face": 34}));
    assert_eq!(last(&engine, 8), (11.0, 21.0));
    assert_eq!(
        house["items"].as_array().unwrap()[2..],
        [
            json!({"kind": "roof", "id": 46, "part": 25, "face": 34, "centre": [13.0, 6.0]}),
            json!({"kind": "wall", "id": 47, "part": 36, "edge": 42, "offset": 0.5, "width": 1.0}),
        ]
    );
    reloads(&engine);
}

#[test]
fn a_group_is_copied_as_one_a_metre_past_its_far_side() {
    let mut engine = drawn();

    engine.apply(&beside(6.0)).unwrap();
    // From x = 0 to 10: both copies go 11 m east, and keep the 2 m between them.
    duplicated(&mut engine, &[12, 1]).unwrap();

    assert_eq!(reach(&buildings(&engine)[2]), (11.0, 15.0));
    assert_eq!(reach(&buildings(&engine)[3]), (17.0, 21.0));
}

#[test]
fn a_part_named_beside_its_building_is_copied_once_with_it() {
    let mut engine = drawn();
    let answer = duplicated(&mut engine, &[2, 1]).unwrap();

    assert_eq!(answer.created.len(), 11);
    assert_eq!(buildings(&engine).len(), 2);
}

#[test]
fn a_parts_copy_may_land_on_another_part_of_its_own_building() {
    // A Krüppelwalmdach's west hip, part 25 from x = 0 to 2: a metre past it the roof's
    // gabled part stands. Parts of one building are in no copy's way.
    let (mut engine, _) = placed(ReadyRoof::Krueppelwalmdach);

    duplicated(&mut engine, &[25]).unwrap();

    assert_eq!(last(&engine, 3), (3.0, 5.0));
    reloads(&engine);
}

#[test]
fn a_copied_drawing_is_in_no_buildings_way_and_no_building_in_its() {
    let mut engine = Engine::default();

    // Points 1 to 3 and lines 4 and 5 from x = 1 to 3; building 6.
    draw(&mut engine, &[[1.0, 1.0], [3.0, 1.0], [3.0, 3.0]]).unwrap();
    engine
        .apply(&Operation::DrawRectangle(DrawRectangle {
            corners: [[3.5, 0.0], [8.0, 4.0]],
            eave_height: 2.5,
        }))
        .unwrap();

    let answer = duplicated(&mut engine, &[6]).unwrap();

    assert_eq!(answer.created.len(), 6);
    assert_eq!(reach(&buildings(&engine)[2]), (4.0, 6.0));
    // The house's copy stands a metre past the house, whatever is drawn there.
    duplicated(&mut engine, &[7]).unwrap();
    assert_eq!(reach(&buildings(&engine)[3]), (9.0, 13.5));
}
