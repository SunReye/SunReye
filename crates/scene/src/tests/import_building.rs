use super::{close, face, heights, sorted};
use crate::{Answer, Code, Engine, Id, ImportBuilding, Operation, Refusal};

type Corners = Vec<[f64; 3]>;

/// A building model's roof over the wall line 10 m along x and 8 m along z, walls 3 m high:
/// building 1, part 2, points 3 to 6, west, south, east and north edges 7 to 10, faces from 11.
fn import(faces: &[&[[f64; 3]]]) -> Operation {
    Operation::ImportBuilding(ImportBuilding {
        wall_line: vec![[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
        eave_height: 3.0,
        faces: faces.iter().map(|face| face.to_vec()).collect(),
    })
}

fn imported(faces: &[&[[f64; 3]]]) -> (Engine, Answer) {
    let mut engine = Engine::default();
    let answer = engine.apply(&import(faces)).unwrap();

    (engine, answer)
}

/// One face rising from the south wall, whose south-west corner stands `off` too high.
fn pultdach(off: f64) -> Corners {
    vec![
        [0.0, 3.0 + off, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 0.0],
        [0.0, 7.0, 0.0],
    ]
}

fn millimetres(polygon: &[[f64; 3]]) -> Vec<[i64; 3]> {
    #[expect(clippy::cast_possible_truncation, reason = "millimetres of a house")]
    let mut corners: Vec<[i64; 3]> = polygon
        .iter()
        .map(|corner| corner.map(|at| (at * 1000.0).round() as i64))
        .collect();

    corners.sort_unstable();

    corners
}

const SATTELDACH: [[[f64; 3]; 4]; 2] = [
    [
        [0.0, 3.0, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 4.0],
        [0.0, 7.0, 4.0],
    ],
    [
        [10.0, 3.0, 0.0],
        [0.0, 3.0, 0.0],
        [0.0, 7.0, 4.0],
        [10.0, 7.0, 4.0],
    ],
];

/// Steep from the walls up to 5 m, 1 m in, then shallow to the ridge at 6 m.
const MANSARD: [[[f64; 3]; 4]; 4] = [
    [
        [0.0, 3.0, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 5.0, 7.0],
        [0.0, 5.0, 7.0],
    ],
    [
        [0.0, 5.0, 7.0],
        [10.0, 5.0, 7.0],
        [10.0, 6.0, 4.0],
        [0.0, 6.0, 4.0],
    ],
    [
        [10.0, 5.0, 1.0],
        [0.0, 5.0, 1.0],
        [0.0, 6.0, 4.0],
        [10.0, 6.0, 4.0],
    ],
    [
        [10.0, 3.0, 0.0],
        [0.0, 3.0, 0.0],
        [0.0, 5.0, 1.0],
        [10.0, 5.0, 1.0],
    ],
];

#[test]
fn imported_faces_a_base_edge_and_a_pitch_give_are_stored_as_those() {
    let (engine, answer) = imported(&[&SATTELDACH[0], &SATTELDACH[1]]);
    let saved = engine.save().unwrap();

    assert_eq!(answer.created, (0..=12).map(Id).collect::<Vec<_>>());
    assert!(!saved.contains("fixedFaces"), "{saved}");
    assert!(
        saved.contains(
            r#""faces":[{"id":11,"pitch":45.0,"baseEdge":8},{"id":12,"pitch":45.0,"baseEdge":10}]"#
        ),
        "{saved}"
    );
    // An imported roof ends at its walls, and is no recipe's.
    assert!(saved.contains(r#"{"edge":7,"overhang":0.0}"#), "{saved}");
    assert!(!saved.contains("recipe"), "{saved}");
    // The engine draws each face where the model had it.
    assert_eq!(
        sorted(&answer.changed.meshes[&Id(11)]),
        millimetres(&SATTELDACH[0])
    );
    assert_eq!(
        sorted(&answer.changed.meshes[&Id(12)]),
        millimetres(&SATTELDACH[1])
    );
    assert_eq!(heights(&answer.changed, 2), (3.0, 7.0));
}

#[test]
fn a_level_face_fits_as_a_flat_one_among_pitched_ones() {
    // A Zeltdach cut off level at 5 m: 2 m in from every wall.
    let top = [
        [2.0, 5.0, 6.0],
        [8.0, 5.0, 6.0],
        [8.0, 5.0, 2.0],
        [2.0, 5.0, 2.0],
    ];
    let sides = [
        [[0.0, 3.0, 0.0], [0.0, 3.0, 8.0], top[0], top[3]],
        [[0.0, 3.0, 8.0], [10.0, 3.0, 8.0], top[1], top[0]],
        [[10.0, 3.0, 8.0], [10.0, 3.0, 0.0], top[2], top[1]],
        [[10.0, 3.0, 0.0], [0.0, 3.0, 0.0], top[3], top[2]],
    ];
    let (engine, answer) = imported(&[&sides[0], &sides[1], &sides[2], &sides[3], &top]);
    let saved = engine.save().unwrap();

    assert!(!saved.contains("fixedFaces"), "{saved}");
    assert!(
        saved.contains(r#"{"id":15,"pitch":0.0,"height":5.0}"#),
        "{saved}"
    );
    assert_eq!(sorted(&answer.changed.meshes[&Id(15)]), millimetres(&top));
    assert_eq!(
        sorted(&answer.changed.meshes[&Id(12)]),
        millimetres(&sides[1])
    );
}

#[test]
fn a_face_within_a_millimetre_is_fitted_and_stored_exact() {
    let (engine, answer) = imported(&[&pultdach(0.0009)]);
    let saved = engine.save().unwrap();

    assert!(!saved.contains("fixedFaces"), "{saved}");
    assert!(!saved.contains("0009"), "{saved}");
    assert_eq!(
        sorted(&answer.changed.meshes[&Id(11)]),
        millimetres(&pultdach(0.0))
    );
    close(face(&answer.changed, 11).0, 0.5_f64.atan().to_degrees());
}

#[test]
fn a_face_over_a_millimetre_off_is_kept_fixed_as_it_came() {
    let (engine, answer) = imported(&[&pultdach(0.0011)]);
    let saved = engine.save().unwrap();

    assert!(
        saved.contains(concat!(
            r#""faces":[],"fixedFaces":[{"id":11,"polygon":"#,
            "[[0.0,3.0011,8.0],[10.0,3.0,8.0],[10.0,7.0,0.0],[0.0,7.0,0.0]]}]"
        )),
        "{saved}"
    );
    assert_eq!(answer.created, (0..=11).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.changed.meshes[&Id(11)].positions[1], 3.0011);
}

#[test]
fn faces_no_base_edge_gives_keep_their_whole_part_fixed() {
    let (engine, answer) = imported(&[&MANSARD[0], &MANSARD[1], &MANSARD[2], &MANSARD[3]]);
    let saved = engine.save().unwrap();

    // The lower faces alone would fit, and be drawn up through the upper ones.
    assert!(
        saved.contains(r#""faces":[],"fixedFaces":[{"id":11,"#),
        "{saved}"
    );

    for (id, polygon) in (11..).zip(&MANSARD) {
        assert_eq!(
            sorted(&answer.changed.meshes[&Id(id)]),
            millimetres(polygon)
        );
    }

    close(face(&answer.changed, 11).0, 2.0_f64.atan().to_degrees());
    assert_eq!(heights(&answer.changed, 2), (3.0, 6.0));
}

#[test]
fn a_model_wound_the_other_way_is_stored_counter_clockwise() {
    let turned: Corners = pultdach(0.0011).into_iter().rev().collect();
    let mut engine = Engine::default();
    let answer = engine.apply(&Operation::ImportBuilding(ImportBuilding {
        wall_line: vec![[10.0, 0.0], [10.0, 8.0], [0.0, 8.0], [0.0, 0.0]],
        eave_height: 3.0,
        faces: vec![turned],
    }));
    let saved = engine.save().unwrap();

    answer.unwrap();
    assert!(
        saved.contains(r#"{"id":3,"x":0.0,"z":0.0},{"id":4,"x":0.0,"z":8.0}"#),
        "{saved}"
    );
    assert!(
        saved.contains("[[0.0,3.0011,8.0],[10.0,3.0,8.0],[10.0,7.0,0.0],[0.0,7.0,0.0]]"),
        "{saved}"
    );
}

#[test]
fn a_model_that_is_no_building_is_refused() {
    let refusal = |operation: &Operation| Engine::default().apply(operation).unwrap_err();
    let line: &[[f64; 3]] = &[[0.0, 3.0, 8.0], [10.0, 3.0, 8.0]];
    let lying = [[0.0, 3.0, 8.0], [5.0, 3.0, 8.0], [10.0, 3.0, 8.0]];

    assert_eq!(refusal(&import(&[line])), Refusal::of(Code::CollapsingFace));
    assert_eq!(
        refusal(&import(&[&lying])),
        Refusal::of(Code::CollapsingFace)
    );
    assert_eq!(refusal(&import(&[])), Refusal::of(Code::CollapsingFace));
    assert_eq!(
        refusal(&import(&[&pultdach(f64::NAN)])),
        Refusal::of(Code::InvalidNumber)
    );
    assert_eq!(
        refusal(&Operation::ImportBuilding(ImportBuilding {
            wall_line: vec![[0.0, 0.0], [0.0, 8.0], [0.0, 9.0]],
            eave_height: 3.0,
            faces: vec![pultdach(0.0)],
        })),
        Refusal::of(Code::CollapsingFace)
    );
}

#[test]
fn a_roof_with_a_valley_over_a_wall_line_turning_inward_fits() {
    // An L-shaped house, every face at 45°: ridges at 6 m meet over (3, 9), the valley runs
    // down to the inner corner.
    let faces: [&[[f64; 3]]; 4] = [
        &[
            [0.0, 3.0, 0.0],
            [0.0, 3.0, 12.0],
            [3.0, 6.0, 9.0],
            [3.0, 6.0, 0.0],
        ],
        &[
            [0.0, 3.0, 12.0],
            [12.0, 3.0, 12.0],
            [12.0, 6.0, 9.0],
            [3.0, 6.0, 9.0],
        ],
        &[
            [12.0, 3.0, 6.0],
            [6.0, 3.0, 6.0],
            [3.0, 6.0, 9.0],
            [12.0, 6.0, 9.0],
        ],
        &[
            [6.0, 3.0, 6.0],
            [6.0, 3.0, 0.0],
            [3.0, 6.0, 0.0],
            [3.0, 6.0, 9.0],
        ],
    ];
    let mut engine = Engine::default();
    let import = Operation::ImportBuilding(ImportBuilding {
        wall_line: vec![
            [0.0, 0.0],
            [0.0, 12.0],
            [12.0, 12.0],
            [12.0, 6.0],
            [6.0, 6.0],
            [6.0, 0.0],
        ],
        eave_height: 3.0,
        faces: faces.iter().map(|face| face.to_vec()).collect(),
    });

    engine.apply(&import).unwrap();

    let saved = engine.save().unwrap();

    assert!(!saved.contains("fixedFaces"), "{saved}");
    assert!(
        saved.contains(r#"{"id":17,"pitch":45.0,"baseEdge":12}"#),
        "{saved}"
    );
}

#[test]
fn a_face_the_engine_would_draw_larger_than_the_model_has_it_is_kept_fixed() {
    // The south face as a triangle: a base edge and a pitch give the whole slope.
    let south = [SATTELDACH[0][0], SATTELDACH[0][1], SATTELDACH[0][2]];
    let saved = imported(&[&south, &SATTELDACH[1]]).0.save().unwrap();

    assert!(
        saved.contains(r#""faces":[],"fixedFaces":[{"id":11,"#),
        "{saved}"
    );
}
