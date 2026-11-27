use super::r#move::drawn;
use super::{placed, reloads};
use crate::{Answer, Code, DeletePoint, Engine, Id, Operation, ReadyRoof, Refusal};

pub(super) fn deleted(point: u64) -> Operation {
    Operation::DeletePoint(DeletePoint { point: Id(point) })
}

fn apply(engine: &mut Engine, point: u64) -> Result<Answer, Refusal> {
    engine.apply(&deleted(point))
}

fn refused(code: Code, ids: &[u64]) -> Result<Answer, Refusal> {
    Err(Refusal {
        code,
        ids: ids.iter().copied().map(Id).collect(),
    })
}

#[test]
fn a_deleted_point_joins_its_two_edges_and_the_first_by_direction_keeps_its_id() {
    let mut engine = drawn();
    // The south-west corner, between the west edge 8 and the south edge 9.
    let answer = apply(&mut engine, 5).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(
        (&answer.created, &answer.deleted),
        (&vec![], &vec![Id(5), Id(9)])
    );
    assert!(saved.contains(concat!(
        r#""edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":6},"#,
        r#"{"id":10,"from":6,"to":3}]"#
    )));
    assert!(saved.contains(concat!(
        r#""wallLine":[{"edge":7,"overhang":0.3},{"edge":8,"overhang":0.3},"#,
        r#"{"edge":10,"overhang":0.3}]"#
    )));
    assert!(!saved.contains(r#"{"id":5,"#));
    // The joined wall is drawn from the north-west corner to the south-east one.
    assert_eq!(
        answer.changed.meshes[&Id(8)].positions,
        [0.0, 0.0, -3.0, 4.0, 0.0, 0.0, 4.0, 2.5, 0.0, 0.0, 2.5, -3.0]
    );
    reloads(&engine);
}

#[test]
fn a_face_whose_base_edge_is_joined_away_rises_from_the_joined_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // The south-west corner: the west gable's edge 7 runs on into the south eave 8.
    let answer = apply(&mut engine, 4).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(answer.deleted, [4, 8].map(Id));
    assert!(saved.contains(r#"{"id":7,"from":3,"to":5}"#));
    assert!(saved.contains(r#"{"id":11,"pitch":45.0,"baseEdge":7}"#));
    assert!(!saved.contains(r#""recipe""#));
    reloads(&engine);
}

#[test]
fn faces_whose_base_edges_are_joined_merge_and_the_larger_keeps_its_id() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);
    // The north-west corner, between the north eave 10 under the long face 14 and the west
    // eave 7 under the hip end 11.
    let answer = apply(&mut engine, 3).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(answer.deleted, [3, 7, 11].map(Id));
    assert!(saved.contains(r#"{"id":10,"from":6,"to":4}"#));
    assert!(saved.contains(concat!(
        r#""faces":[{"id":12,"pitch":45.0,"baseEdge":8},{"id":13,"pitch":45.0,"baseEdge":9},"#,
        r#"{"id":14,"pitch":45.0,"baseEdge":10}]"#
    )));
    reloads(&engine);
}

#[test]
fn a_deleted_point_that_leaves_no_face_is_refused() {
    let mut engine = drawn();

    apply(&mut engine, 5).unwrap();

    let before = engine.save().unwrap();

    // A triangle's corner: two edges bound nothing.
    assert_eq!(apply(&mut engine, 6), refused(Code::CollapsingFace, &[11]));
    assert_eq!(apply(&mut engine, 5), refused(Code::UnknownId, &[5]));
    assert_eq!(apply(&mut engine, 8), refused(Code::WrongKind, &[8]));
    assert_eq!(engine.save().unwrap(), before);
}
