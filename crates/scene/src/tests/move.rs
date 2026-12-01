use super::draw_rectangle::{beside, rectangle};
use crate::{Code, Derived, Engine, Id, Move, Operation, Refusal};

/// A 4 m by 3 m rectangle, NE (4, -3), NW (0, -3), SW (0, 0), SE (4, 0), walls 2.5 m high.
pub(super) fn drawn() -> Engine {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    engine
}

pub(super) fn moved(ids: &[u64], offset: [f64; 2]) -> Operation {
    Operation::Move(Move {
        ids: ids.iter().copied().map(Id).collect(),
        offset,
        up: 0.0,
    })
}

/// The saved points of the scene, as written.
pub(super) fn points(engine: &Engine) -> String {
    let saved = engine.save().unwrap();
    let (from, to) = (
        saved.find("[{\"id\":3").unwrap(),
        saved.find(",\"edges\"").unwrap(),
    );

    saved[from..to].to_owned()
}

#[test]
fn moving_a_building_writes_the_offset_into_its_points() {
    let mut engine = drawn();

    engine.apply(&moved(&[1], [2.0, -1.5])).unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":6.0,"z":-4.5},{"id":4,"x":2.0,"z":-4.5},"#,
            r#"{"id":5,"x":2.0,"z":-1.5},{"id":6,"x":6.0,"z":-1.5}]"#,
        )
    );
    // The building has no transform: the points are all that changed.
    assert_eq!(
        engine.save().unwrap().replace(&points(&engine), ""),
        drawn().save().unwrap().replace(&points(&drawn()), "")
    );
}

#[test]
fn a_move_answers_with_the_moved_meshes_and_no_value_it_left_alone() {
    let answer = drawn().apply(&moved(&[1], [2.0, -1.5])).unwrap();

    assert_eq!(answer.created, []);
    assert_eq!(answer.deleted, []);
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        // And the grid object, which follows its building until it is moved.
        [0, 7, 8, 9, 10, 11].map(Id)
    );
    assert_eq!(
        answer.changed.meshes[&Id(11)].positions,
        [
            6.3, 2.5, -4.8, 1.7, 2.5, -4.8, 1.7, 2.5, -1.2, 6.3, 2.5, -1.2
        ]
    );
    // Lengths, areas and heights are as they were: only the four points read anew, and where
    // the grid object stands.
    assert_eq!(
        answer.changed.derived.keys().copied().collect::<Vec<_>>(),
        [0, 3, 4, 5, 6].map(Id)
    );
    assert_eq!(
        answer.changed.derived[&Id(3)],
        Derived::Point { x: 6.0, z: -4.5 }
    );
}

#[test]
fn moving_a_part_moves_its_wall_lines_points() {
    let mut engine = drawn();

    engine.apply(&moved(&[2], [1.0, 1.0])).unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":5.0,"z":-2.0},{"id":4,"x":1.0,"z":-2.0},"#,
            r#"{"id":5,"x":1.0,"z":1.0},{"id":6,"x":5.0,"z":1.0}]"#,
        )
    );
}

#[test]
fn moving_points_moves_only_them() {
    let mut engine = drawn();

    // The east wall, a metre further east.
    engine.apply(&moved(&[3, 6], [1.0, 0.0])).unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":5.0,"z":-3.0},{"id":4,"x":0.0,"z":-3.0},"#,
            r#"{"id":5,"x":0.0,"z":0.0},{"id":6,"x":5.0,"z":0.0}]"#,
        )
    );
}

#[test]
fn a_point_selected_twice_over_moves_once() {
    let mut engine = drawn();

    engine.apply(&moved(&[1, 2, 3, 3], [1.0, 0.0])).unwrap();

    assert!(points(&engine).starts_with(r#"[{"id":3,"x":5.0,"z":-3.0},{"id":4,"x":1.0,"#));
}

#[test]
fn a_group_of_buildings_moves_as_one() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();
    engine.apply(&moved(&[1, 12], [0.0, 2.0])).unwrap();

    // Each building's two north corners, 2 m further south.
    assert_eq!(engine.save().unwrap().matches(r#""z":-1.0"#).count(), 4);
    assert_eq!(engine.save().unwrap().matches(r#""z":-3.0"#).count(), 0);
}

#[test]
fn a_move_of_an_id_the_scene_lacks_is_refused_and_moves_nothing() {
    let mut engine = drawn();

    assert_eq!(
        engine.apply(&moved(&[1, 40, 41], [1.0, 0.0])),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(40), Id(41)]
        })
    );
    assert_eq!(engine.save().unwrap(), drawn().save().unwrap());
}

#[test]
fn a_move_of_an_edge_or_a_face_is_refused() {
    assert_eq!(
        drawn().apply(&moved(&[1, 7, 11], [1.0, 0.0])),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(7), Id(11)]
        })
    );
}

#[test]
fn a_move_by_no_finite_offset_is_refused() {
    for offset in [[f64::NAN, 0.0], [0.0, f64::INFINITY]] {
        assert_eq!(
            drawn().apply(&moved(&[1], offset)),
            Err(Refusal {
                code: Code::InvalidNumber,
                ids: vec![]
            })
        );
    }
}

#[test]
fn moving_some_points_across_their_wall_line_is_refused() {
    let mut engine = drawn();

    assert_eq!(
        engine.apply(&moved(&[6], [-2.0, -5.0])),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(11)]
        })
    );
}
