use super::draw_rectangle::normals;
use super::{close, corners, face, heights, placed, roof, sorted};
use crate::{Code, Derived, Engine, Id, Operation, PlaceRoof, ReadyRoof};

const SQRT_2: f64 = std::f64::consts::SQRT_2;

#[test]
fn a_flachdach_is_one_level_face_at_its_eave_height_reaching_past_every_wall() {
    let (_, answer) = placed(ReadyRoof::Flachdach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=11).map(Id).collect::<Vec<_>>());
    assert_eq!(
        corners(&reading.meshes[&Id(11)]),
        [
            [-300, 3000, -300],
            [-300, 3000, 8300],
            [10300, 3000, 8300],
            [10300, 3000, -300]
        ]
    );
    assert_eq!(face(reading, 11).0, 0.0);
    close(face(reading, 11).1, 10.6 * 8.6);
    assert_eq!(heights(reading, 2), (3.0, 3.0));
}

#[test]
fn a_pultdach_is_one_face_rising_from_its_south_eave_to_its_top_over_the_north_wall() {
    let (_, answer) = placed(ReadyRoof::Pultdach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=11).map(Id).collect::<Vec<_>>());
    // 0.5 m past the eave and 0.3 m past each verge, on the face's plane.
    assert_eq!(
        corners(&reading.meshes[&Id(11)]),
        [
            [-300, 7150, -300],
            [-300, 2750, 8500],
            [10300, 2750, 8500],
            [10300, 7150, -300]
        ]
    );
    close(face(reading, 11).0, 0.5_f64.atan().to_degrees());
    close(face(reading, 11).1, 10.6 * 8.8 * 1.25_f64.sqrt());
    close(heights(reading, 2).0, 3.0);
    close(heights(reading, 2).1, 7.0);
    // The west wall closes up to the roof: 7 m at the north end, 3 m at the south.
    assert_eq!(
        corners(&reading.meshes[&Id(7)]),
        [[0, 0, 0], [0, 0, 8000], [0, 3000, 8000], [0, 7000, 0]]
    );
    assert_eq!(
        corners(&reading.meshes[&Id(10)]),
        [[10000, 0, 0], [0, 0, 0], [0, 7000, 0], [10000, 7000, 0]]
    );
}

#[test]
fn a_satteldach_is_two_faces_meeting_in_a_ridge_along_x() {
    let (_, answer) = placed(ReadyRoof::Satteldach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=12).map(Id).collect::<Vec<_>>());
    assert_eq!(
        corners(&reading.meshes[&Id(11)]),
        [
            [-300, 7000, 4000],
            [-300, 2500, 8500],
            [10300, 2500, 8500],
            [10300, 7000, 4000]
        ]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(12)]),
        [
            [-300, 2500, -500],
            [-300, 7000, 4000],
            [10300, 2500, -500],
            [10300, 7000, 4000]
        ]
    );

    for id in [11, 12] {
        close(face(reading, id).0, 45.0);
        close(face(reading, id).1, 10.6 * 4.5 * SQRT_2);
    }

    close(heights(reading, 2).1, 7.0);
}

#[test]
fn a_roof_face_is_wound_to_face_out_of_the_house() {
    let (_, answer) = placed(ReadyRoof::Satteldach);
    let south = normals(&answer.changed.meshes[&Id(11)]);
    let north = normals(&answer.changed.meshes[&Id(12)]);

    assert!(
        south
            .iter()
            .all(|&[x, y, z]| x == 0.0 && y > 0.0 && z > 0.0)
    );
    assert!(
        north
            .iter()
            .all(|&[x, y, z]| x == 0.0 && y > 0.0 && z < 0.0)
    );
}

#[test]
fn a_gable_wall_closes_up_to_the_ridge_and_an_eave_wall_ends_at_the_eave_height() {
    let (_, answer) = placed(ReadyRoof::Satteldach);
    let meshes = &answer.changed.meshes;

    assert_eq!(
        corners(&meshes[&Id(7)]),
        [
            [0, 0, 0],
            [0, 0, 8000],
            [0, 3000, 8000],
            [0, 7000, 4000],
            [0, 3000, 0]
        ]
    );
    // Three triangles, all facing west.
    assert_eq!(meshes[&Id(7)].indices.len(), 9);
    assert!(
        normals(&meshes[&Id(7)])
            .iter()
            .all(|&[x, y, z]| x < 0.0 && y == 0.0 && z == 0.0)
    );
    assert_eq!(
        corners(&meshes[&Id(8)]),
        [
            [0, 0, 8000],
            [10000, 0, 8000],
            [10000, 3000, 8000],
            [0, 3000, 8000]
        ]
    );
}

#[test]
fn a_walmdach_has_a_hip_from_each_corner_to_a_ridge_along_its_longer_side() {
    let (_, answer) = placed(ReadyRoof::Walmdach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=14).map(Id).collect::<Vec<_>>());
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [[-500, 2500, -500], [-500, 2500, 8500], [4000, 7000, 4000]]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(12)]),
        [
            [-500, 2500, 8500],
            [4000, 7000, 4000],
            [6000, 7000, 4000],
            [10500, 2500, 8500]
        ]
    );

    for (id, plan) in [(11, 20.25), (12, 29.25), (13, 20.25), (14, 29.25)] {
        close(face(reading, id).0, 45.0);
        close(face(reading, id).1, plan * SQRT_2);
    }

    close(heights(reading, 2).1, 7.0);
    // Every edge is an eave: each wall ends level at the eave height.
    assert!((7..=10).all(|wall| corners(&reading.meshes[&Id(wall)]).len() == 4));
}

#[test]
fn a_walmdach_deeper_than_wide_runs_its_ridge_along_z() {
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        width: 8.0,
        depth: 10.0,
        ..roof(ReadyRoof::Walmdach)
    };
    let answer = engine.apply(&Operation::PlaceRoof(placing)).unwrap();

    assert_eq!(
        sorted(&answer.changed.meshes[&Id(12)]),
        [[-500, 2500, 10500], [4000, 7000, 6000], [8500, 2500, 10500]]
    );
}

#[test]
fn a_zeltdach_meets_in_one_apex_over_its_middle() {
    let (_, answer) = placed(ReadyRoof::Zeltdach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=14).map(Id).collect::<Vec<_>>());
    // The west face is shallower than the north one, so their hip leaves the roof outline's
    // corner on the west side.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [[-500, 2600, -400], [-500, 2600, 8400], [5000, 7000, 4000]]
    );

    for id in 11..=14 {
        let top: Vec<_> = corners(&reading.meshes[&Id(id)])
            .into_iter()
            .filter(|corner| corner[1] > 6999)
            .collect();

        assert_eq!(top, [[5000, 7000, 4000]]);
    }

    close(face(reading, 11).0, 0.8_f64.atan().to_degrees());
    close(face(reading, 12).0, 45.0);
    close(heights(reading, 2).1, 7.0);
}

#[test]
fn a_roofs_edge_is_an_eave_under_a_face_and_a_verge_elsewhere() {
    let overhangs = |roof| {
        let (engine, _) = placed(roof);
        let saved = engine.save().unwrap();

        (7..=10)
            .map(|edge| {
                let entry = format!(r#"{{"edge":{edge},"overhang":"#);
                let at = saved.find(&entry).unwrap() + entry.len();

                saved[at..at + 3].to_owned()
            })
            .collect::<Vec<_>>()
    };

    assert_eq!(
        overhangs(ReadyRoof::Satteldach),
        ["0.3", "0.5", "0.3", "0.5"]
    );
    assert_eq!(overhangs(ReadyRoof::Pultdach), ["0.3", "0.5", "0.3", "0.3"]);
    assert_eq!(
        overhangs(ReadyRoof::Flachdach),
        ["0.3", "0.3", "0.3", "0.3"]
    );
    assert_eq!(overhangs(ReadyRoof::Walmdach), ["0.5", "0.5", "0.5", "0.5"]);
    assert_eq!(overhangs(ReadyRoof::Zeltdach), ["0.5", "0.5", "0.5", "0.5"]);
}

#[test]
fn a_placed_roof_stores_base_edges_pitches_and_its_recipe_and_no_height_of_a_point() {
    let (engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        engine.save().unwrap(),
        concat!(
            r#"{"version":1,"nextId":13,"scene":{"buildings":[{"id":1,"#,
            r#""points":[{"id":3,"x":0.0,"z":0.0},{"id":4,"x":0.0,"z":8.0},"#,
            r#"{"id":5,"x":10.0,"z":8.0},{"id":6,"x":10.0,"z":0.0}],"#,
            r#""edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":5},"#,
            r#"{"id":9,"from":5,"to":6},{"id":10,"from":6,"to":3}],"#,
            r#""parts":[{"id":2,"wallLine":[{"edge":7,"overhang":0.3},"#,
            r#"{"edge":8,"overhang":0.5},{"edge":9,"overhang":0.3},"#,
            r#"{"edge":10,"overhang":0.5}],"eaveHeight":3.0,"#,
            r#""faces":[{"id":11,"pitch":45.0,"baseEdge":8},"#,
            r#"{"id":12,"pitch":45.0,"baseEdge":10}]}],"#,
            r#""recipe":{"generator":"readyRoof","roof":"satteldach","corner":[0.0,0.0],"#,
            r#""width":10.0,"depth":8.0,"eaveHeight":3.0,"top":7.0,"turn":0.0}}]}}"#,
        )
    );
}

#[test]
fn a_placed_roof_answers_with_its_edges_lengths() {
    let (_, answer) = placed(ReadyRoof::Walmdach);

    assert_eq!(
        answer.changed.derived[&Id(7)],
        Derived::Edge {
            from: Id(3),
            to: Id(4),
            length: 8.0
        }
    );
    assert_eq!(
        answer.changed.derived[&Id(8)],
        Derived::Edge {
            from: Id(4),
            to: Id(5),
            length: 10.0
        }
    );
}

#[test]
fn a_roof_is_placed_at_its_corner() {
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        corner: [3.5, -2.0],
        ..roof(ReadyRoof::Flachdach)
    };
    let answer = engine.apply(&Operation::PlaceRoof(placing)).unwrap();

    assert_eq!(
        corners(&answer.changed.meshes[&Id(8)]),
        [
            [3500, 0, 6000],
            [13500, 0, 6000],
            [13500, 3000, 6000],
            [3500, 3000, 6000]
        ]
    );
}

/// The code `placing` is refused with, the scene left empty.
fn refused(placing: PlaceRoof) -> Code {
    let mut engine = Engine::default();
    let refusal = engine.apply(&Operation::PlaceRoof(placing)).unwrap_err();

    assert_eq!(
        engine.save().unwrap(),
        r#"{"version":1,"nextId":1,"scene":{"buildings":[]}}"#
    );
    assert_eq!(refusal.ids, []);

    refusal.code
}

#[test]
fn a_roof_without_area_is_refused() {
    let gable = || roof(ReadyRoof::Satteldach);

    for flat in [
        PlaceRoof {
            width: 0.0,
            ..gable()
        },
        PlaceRoof {
            depth: 0.0,
            ..gable()
        },
    ] {
        assert_eq!(refused(flat), Code::CollapsingFace);
    }
}

#[test]
fn a_roof_of_a_number_no_roof_can_have_is_refused() {
    let gable = || roof(ReadyRoof::Satteldach);

    for wrong in [
        PlaceRoof {
            width: -1.0,
            ..gable()
        },
        PlaceRoof {
            depth: f64::NAN,
            ..gable()
        },
        PlaceRoof {
            eave_height: 0.0,
            ..gable()
        },
        PlaceRoof {
            top: 3.0,
            ..gable()
        },
        PlaceRoof {
            top: f64::INFINITY,
            ..gable()
        },
        PlaceRoof {
            corner: [f64::NAN, 0.0],
            ..gable()
        },
    ] {
        assert_eq!(refused(wrong), Code::InvalidNumber);
    }
}

#[test]
fn a_flachdach_needs_no_top_above_its_eave() {
    let mut engine = Engine::default();
    let level = PlaceRoof {
        top: 3.0,
        ..roof(ReadyRoof::Flachdach)
    };

    assert!(engine.apply(&Operation::PlaceRoof(level)).is_ok());
}

#[test]
fn an_unknown_ready_roof_is_no_operation() {
    let unknown: Result<Operation, _> = serde_json::from_str(
        r#"{"op":"placeRoof","roof":"kuppel","corner":[0,0],"width":1,"depth":1,"eaveHeight":1,"top":2}"#,
    );
    let known: Result<Operation, _> = serde_json::from_str(
        r#"{"op":"placeRoof","roof":"zeltdach","corner":[0,0],"width":1,"depth":1,"eaveHeight":1,"top":2}"#,
    );

    assert!(unknown.is_err());
    assert!(matches!(known, Ok(Operation::PlaceRoof(_))));
}

/// Asserts two readings are of the same roof, to a micrometre in every value.
fn alike(one: &crate::Reading, other: &crate::Reading) {
    assert_eq!(
        one.meshes.keys().collect::<Vec<_>>(),
        other.meshes.keys().collect::<Vec<_>>()
    );

    for (id, mesh) in &one.meshes {
        assert_eq!(corners(mesh), corners(&other.meshes[id]));
    }

    for (id, value) in &one.derived {
        match (value, &other.derived[id]) {
            (
                Derived::Face { pitch, area, .. },
                Derived::Face {
                    pitch: p, area: a, ..
                },
            ) => {
                close(*pitch, *p);
                assert!((area - a).abs() < 1e-6);
            }
            (Derived::Edge { length, .. }, Derived::Edge { length: l, .. }) => {
                assert!((length - l).abs() < 1e-6);
            }
            (
                Derived::Part {
                    eave_height,
                    ridge_height,
                    ..
                },
                Derived::Part {
                    eave_height: eave,
                    ridge_height: ridge,
                    ..
                },
            ) => {
                close(*eave_height, *eave);
                close(*ridge_height, *ridge);
            }
            (Derived::Point { x, z }, Derived::Point { x: there, z: south }) => {
                close(*x, *there);
                close(*z, *south);
            }
            (one, other) => assert_eq!(one, other),
        }
    }
}

/// The building a fresh engine makes from the first building's saved recipe.
fn regenerated(engine: &Engine) -> crate::Reading {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let mut recipe = saved["scene"]["buildings"][0]["recipe"].clone();

    assert_eq!(recipe["generator"], "readyRoof");
    recipe["op"] = "placeRoof".into();
    recipe.as_object_mut().unwrap().remove("generator");

    let placing: Operation = serde_json::from_value(recipe).unwrap();

    let mut changed = Engine::default().apply(&placing).unwrap().changed;

    // The grid object is no part of the building.
    changed.meshes.remove(&Id(0));
    changed.derived.remove(&Id(0));

    changed
}

#[test]
fn a_roof_placed_turned_is_turned_clockwise_about_its_corner() {
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        corner: [2.0, 1.0],
        turn: 90.0,
        ..roof(ReadyRoof::Satteldach)
    };
    let answer = engine.apply(&Operation::PlaceRoof(placing)).unwrap();

    // Its width runs south from the corner and its depth west: the west gable wall is now
    // the north one.
    assert_eq!(
        corners(&answer.changed.meshes[&Id(7)]),
        [
            [2000, 0, 1000],
            [-6000, 0, 1000],
            [-6000, 3000, 1000],
            [-2000, 7000, 1000],
            [2000, 3000, 1000]
        ]
    );
}

#[test]
fn a_roof_turned_off_the_axes_keeps_its_pitches_heights_and_areas() {
    let (_, square) = placed(ReadyRoof::Satteldach);
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        turn: 30.0,
        ..roof(ReadyRoof::Satteldach)
    };
    let turned = engine
        .apply(&Operation::PlaceRoof(placing))
        .unwrap()
        .changed;

    for id in [11, 12] {
        close(face(&turned, id).0, 45.0);
        assert!((face(&turned, id).1 - face(&square.changed, id).1).abs() < 1e-9);
    }

    close(heights(&turned, 2).1, 7.0);

    // Each gable wall still closes up to the one ridge.
    for wall in [7, 9] {
        let gable = corners(&turned.meshes[&Id(wall)]);

        assert_eq!(gable.len(), 5);
        assert_eq!(gable[3][1], 7000);
    }

    // The south-west corner of the wall line, 8 m from the corner, 30° on from south.
    assert_eq!(corners(&turned.meshes[&Id(8)])[0], [-4000, 0, 6928]);
}

#[test]
fn a_moved_or_rotated_building_takes_its_recipe_along() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);

    engine
        .apply(&Operation::Move(crate::Move {
            ids: vec![Id(1)],
            offset: [2.0, -1.5],
            up: 0.0,
        }))
        .unwrap();
    alike(&engine.read(&[Id(1)]).unwrap(), &regenerated(&engine));

    engine
        .apply(&Operation::Rotate(crate::Rotate {
            ids: vec![Id(2)],
            centre: [-3.0, 4.0],
            angle: 40.0,
        }))
        .unwrap();
    engine
        .apply(&Operation::Rotate(crate::Rotate {
            ids: vec![Id(1)],
            centre: [1.0, 1.0],
            angle: 350.0,
        }))
        .unwrap();
    alike(&engine.read(&[Id(1)]).unwrap(), &regenerated(&engine));
}

#[test]
fn moving_some_of_a_buildings_points_drops_its_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    engine
        .apply(&Operation::Move(crate::Move {
            ids: vec![Id(3), Id(4)],
            offset: [-1.0, 0.0],
            up: 0.0,
        }))
        .unwrap();

    assert!(!engine.save().unwrap().contains("recipe"));
}
