use crate::{Code, Derived, DrawRectangle, Engine, Id, Mesh, Operation, Refusal};

/// A 4 m by 3 m rectangle, its corners given north-east first, walls 2.5 m high.
pub(super) fn rectangle() -> Operation {
    Operation::DrawRectangle(DrawRectangle {
        corners: [[4.0, -3.0], [0.0, 0.0]],
        eave_height: 2.5,
    })
}

/// The same rectangle `east` metres further east: a second building clear of the first.
pub(super) fn beside(east: f64) -> Operation {
    Operation::DrawRectangle(DrawRectangle {
        corners: [[4.0 + east, -3.0], [east, 0.0]],
        eave_height: 2.5,
    })
}

#[test]
fn a_rectangle_is_saved_as_a_building_with_one_flat_roofed_part() {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    // From the first corner counter-clockwise seen from above (north is -z): NE, NW, SW, SE.
    assert_eq!(
        engine.save().unwrap(),
        concat!(
            r#"{"version":1,"nextId":12,"scene":{"buildings":[{"id":1,"#,
            r#""points":[{"id":3,"x":4.0,"z":-3.0},{"id":4,"x":0.0,"z":-3.0},"#,
            r#"{"id":5,"x":0.0,"z":0.0},{"id":6,"x":4.0,"z":0.0}],"#,
            r#""edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":5},"#,
            r#"{"id":9,"from":5,"to":6},{"id":10,"from":6,"to":3}],"#,
            r#""parts":[{"id":2,"wallLine":[{"edge":7,"overhang":0.3},"#,
            r#"{"edge":8,"overhang":0.3},{"edge":9,"overhang":0.3},"#,
            r#"{"edge":10,"overhang":0.3}],"eaveHeight":2.5,"#,
            r#""faces":[{"id":11,"pitch":0.0,"height":2.5}]}]}]}}"#,
        )
    );
}

/// The outward normal of a mesh's every triangle, scaled by twice its area.
pub(super) fn normals(mesh: &Mesh) -> Vec<[f32; 3]> {
    let corner = |index: u32| {
        let at = usize::try_from(index).unwrap() * 3;

        [
            mesh.positions[at],
            mesh.positions[at + 1],
            mesh.positions[at + 2],
        ]
    };
    let side = |from: [f32; 3], to: [f32; 3]| [to[0] - from[0], to[1] - from[1], to[2] - from[2]];

    mesh.indices
        .chunks(3)
        .map(|triangle| {
            let first = corner(triangle[0]);
            let (u, v) = (
                side(first, corner(triangle[1])),
                side(first, corner(triangle[2])),
            );

            [
                u[1] * v[2] - u[2] * v[1],
                u[2] * v[0] - u[0] * v[2],
                u[0] * v[1] - u[1] * v[0],
            ]
        })
        .collect()
}

/// Whether each of a mesh's triangles faces straight up.
fn up(mesh: &Mesh) -> Vec<bool> {
    normals(mesh)
        .iter()
        .map(|&[x, y, z]| x == 0.0 && y > 0.0 && z == 0.0)
        .collect()
}

#[test]
fn a_rectangle_answers_with_its_ids_and_nothing_deleted() {
    let answer = Engine::default().apply(&rectangle()).unwrap();

    assert_eq!(answer.created, (0..=11).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.deleted, []);
    assert_eq!(answer.warnings, []);
}

#[test]
fn a_rectangle_answers_with_a_flat_roof_face_wound_to_face_up() {
    let answer = Engine::default().apply(&rectangle()).unwrap();
    let roof = &answer.changed.meshes[&Id(11)];

    // A flat roof's edges are verges: it reaches 0.3 m past every wall.
    assert_eq!(
        roof.positions,
        [
            4.3, 2.5, -3.3, -0.3, 2.5, -3.3, -0.3, 2.5, 0.3, 4.3, 2.5, 0.3
        ]
    );
    assert_eq!(up(roof), [true, true]);
}

#[test]
fn a_rectangle_answers_with_a_wall_over_each_wall_line_edge_facing_out() {
    let answer = Engine::default().apply(&rectangle()).unwrap();
    let walls: Vec<_> = (7..=10)
        .map(|edge| normals(&answer.changed.meshes[&Id(edge)]))
        .collect();

    // North, west, south, east: each 2.5 m high from the ground.
    assert_eq!(
        walls,
        [
            [[0.0, 0.0, -10.0], [0.0, 0.0, -10.0]],
            [[-7.5, 0.0, 0.0], [-7.5, 0.0, 0.0]],
            [[0.0, 0.0, 10.0], [0.0, 0.0, 10.0]],
            [[7.5, 0.0, 0.0], [7.5, 0.0, 0.0]],
        ]
    );
    assert_eq!(
        answer.changed.meshes[&Id(7)].positions,
        [
            4.0, 0.0, -3.0, 0.0, 0.0, -3.0, 0.0, 2.5, -3.0, 4.0, 2.5, -3.0
        ]
    );
    // Four walls, the face and the grid object.
    assert_eq!(answer.changed.meshes.len(), 6);
}

#[test]
fn a_rectangle_answers_with_its_derived_values() {
    let answer = Engine::default().apply(&rectangle()).unwrap();
    let derived = &answer.changed.derived;

    assert_eq!(
        derived[&Id(2)],
        Derived::Part {
            eave_height: 2.5,
            ridge_height: 2.5,
            roof_colour: None,
            wall_colour: None,
            open: false,
        }
    );
    assert_eq!(
        derived[&Id(11)],
        Derived::Face {
            pitch: 0.0,
            area: 4.6 * 3.6,
            module_area: 4.6 * 3.6,
            base_edge: None,
            level_line: None,
            covering: None,
            pitch_confirmed: false,
            setback: 0.3,
        }
    );
    assert_eq!(
        derived[&Id(7)],
        Derived::Edge {
            from: Id(3),
            to: Id(4),
            length: 4.0
        }
    );
    assert_eq!(
        derived[&Id(8)],
        Derived::Edge {
            from: Id(4),
            to: Id(5),
            length: 3.0
        }
    );
    // With its four points, and the grid object.
    assert_eq!(derived.len(), 11);
}

#[test]
fn a_rectangle_runs_counter_clockwise_whichever_corners_it_is_drawn_from() {
    for corners in [
        [[0.0, 0.0], [4.0, -3.0]],
        [[0.0, -3.0], [4.0, 0.0]],
        [[4.0, 0.0], [0.0, -3.0]],
    ] {
        let answer = Engine::default()
            .apply(&Operation::DrawRectangle(DrawRectangle {
                corners,
                eave_height: 2.5,
            }))
            .unwrap();

        assert_eq!(up(&answer.changed.meshes[&Id(11)]), [true, true]);
    }
}

#[test]
fn a_second_rectangle_takes_new_ids_and_leaves_the_first_out_of_its_answer() {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    let answer = engine.apply(&beside(10.0)).unwrap();

    assert_eq!(answer.created, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [18, 19, 20, 21, 22].map(Id)
    );
}

#[test]
fn a_rectangle_without_area_is_refused_and_takes_no_id() {
    let mut engine = Engine::default();
    let flat = DrawRectangle {
        corners: [[1.0, 2.0], [1.0, 5.0]],
        eave_height: 2.5,
    };

    assert_eq!(
        engine.apply(&Operation::DrawRectangle(flat)),
        Err(Refusal {
            code: Code::CollapsingFace,
            ids: vec![]
        })
    );
    assert_eq!(
        engine.save().unwrap(),
        r#"{"version":1,"nextId":1,"scene":{"buildings":[]}}"#
    );
}

#[test]
fn a_rectangle_is_refused_for_a_number_no_wall_can_have() {
    for (corner, eave_height) in [
        (f64::NAN, 2.5),
        (f64::INFINITY, 2.5),
        (4.0, 0.0),
        (4.0, -1.0),
        (4.0, f64::NAN),
    ] {
        let drawn = DrawRectangle {
            corners: [[0.0, 0.0], [corner, 3.0]],
            eave_height,
        };

        assert_eq!(
            Engine::default().apply(&Operation::DrawRectangle(drawn)),
            Err(Refusal {
                code: Code::InvalidNumber,
                ids: vec![]
            })
        );
    }
}
