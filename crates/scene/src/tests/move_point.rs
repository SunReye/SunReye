use super::insert_point::inserted;
use super::r#move::drawn;
use super::{close, face, heights, placed, reloads, sorted};
use crate::{Answer, Code, Engine, Id, MovePoint, Operation, ReadyRoof, Refusal};

pub(super) fn moved(point: u64, to: [f64; 2]) -> Operation {
    Operation::MovePoint(MovePoint {
        point: Id(point),
        to,
    })
}

fn apply(engine: &mut Engine, point: u64, to: [f64; 2]) -> Result<Answer, Refusal> {
    engine.apply(&moved(point, to))
}

#[test]
fn a_moved_base_edge_point_moves_the_edge_and_its_faces_keep_their_pitch() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // The south-west corner, an end of the south eave, 2 m further south.
    let answer = apply(&mut engine, 4, [0.0, 10.0]).unwrap();
    let reading = &answer.changed;

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#"{"id":4,"x":0.0,"z":10.0}"#)
    );
    assert_eq!(
        engine.read(&[Id(11)]).map(|read| face(&read, 11).0),
        Ok(45.0)
    );
    assert_eq!(
        engine.read(&[Id(12)]).map(|read| face(&read, 12).0),
        Ok(45.0)
    );
    // The ridge is highest on the west wall, where the north face's 3 + z meets the south
    // face's 3 + (100 - 10 z) / √104.
    close(heights(reading, 2).0, 3.0);
    close(
        heights(reading, 2).1,
        3.0 + 100.0 / (10.0 + 104.0_f64.sqrt()),
    );
}

#[test]
fn a_moved_point_drops_its_buildings_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert!(engine.save().unwrap().contains(r#""recipe""#));
    apply(&mut engine, 4, [0.0, 10.0]).unwrap();
    assert!(!engine.save().unwrap().contains(r#""recipe""#));
}

#[test]
fn a_move_of_no_point_or_to_no_place_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let refused = |code, ids: &[u64]| {
        Err(Refusal {
            code,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };

    assert_eq!(
        apply(&mut engine, 99, [0.0, 1.0]),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        apply(&mut engine, 8, [0.0, 1.0]),
        refused(Code::WrongKind, &[8])
    );
    assert_eq!(
        apply(&mut engine, 4, [f64::INFINITY, 1.0]),
        refused(Code::InvalidNumber, &[])
    );
    assert_eq!(engine.save().unwrap(), before);
}

/// A Satteldach with point 13 inserted where its ridge, 7 m up, meets the west gable.
fn peaked() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    engine.apply(&inserted(7, 4.0)).unwrap();

    engine
}

#[test]
fn a_moved_point_on_a_computed_line_keeps_its_height_and_solves_its_faces_pitches() {
    let mut engine = peaked();
    // The ridge's end, a metre south along the gable.
    let answer = apply(&mut engine, 13, [0.0, 5.0]).unwrap();
    let reading = engine.read(&[Id(2)]).unwrap();

    // Each face still rises from its eave, 3 m up, to the ridge: now 3 m and 5 m away.
    close(face(&reading, 11).0, (4.0_f64 / 3.0).atan().to_degrees());
    close(face(&reading, 12).0, (4.0_f64 / 5.0).atan().to_degrees());
    close(heights(&reading, 2).1, 7.0);
    assert!(sorted(&answer.changed.meshes[&Id(11)]).contains(&[10_300, 7000, 5000]));
    reloads(&engine);
}

#[test]
fn a_moved_verge_point_under_one_face_leaves_its_pitch() {
    let (mut engine, _) = placed(ReadyRoof::Pultdach);

    // The high side's west corner, 2 m further north: the face's plane goes on up to it.
    apply(&mut engine, 3, [0.0, -2.0]).unwrap();

    let reading = engine.read(&[Id(2)]).unwrap();

    close(face(&reading, 11).0, 0.5_f64.atan().to_degrees());
    close(heights(&reading, 2).1, 8.0);
}

#[test]
fn a_ridge_point_moved_past_an_eave_is_refused_naming_the_face_that_collapses() {
    let mut engine = peaked();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, 13, [-1.0, 8.5]),
        Err(Refusal {
            code: Code::CollapsingFace,
            ids: vec![Id(11)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

fn refused(code: Code, ids: &[u64]) -> Result<Answer, Refusal> {
    Err(Refusal {
        code,
        ids: ids.iter().copied().map(Id).collect(),
    })
}

#[test]
fn a_point_moved_across_its_wall_line_is_refused_naming_the_faces_that_cross_themselves() {
    // The flat face over a rectangle is its whole wall line.
    let mut flat = drawn();
    let before = flat.save().unwrap();

    assert_eq!(
        apply(&mut flat, 6, [2.0, -5.0]),
        refused(Code::CrossingFace, &[11])
    );
    assert_eq!(flat.save().unwrap(), before);

    // The north eave carried across the south one: the faces rising from the two.
    let (mut gabled, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        apply(&mut gabled, 6, [5.0, 10.0]),
        refused(Code::CrossingFace, &[11, 12])
    );
    // A point laid onto another edge touches it, which crosses too: here the east gable wall
    // runs back along the south eave.
    assert_eq!(
        apply(&mut gabled, 6, [5.0, 8.0]),
        refused(Code::CrossingFace, &[11])
    );
}

#[test]
fn a_point_moved_onto_its_neighbour_is_refused_naming_the_wall_and_face_that_collapse() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // The south eave, edge 8 under face 11, loses its length; so does the west gable wall.
    assert_eq!(
        apply(&mut engine, 4, [10.0, 8.0]),
        refused(Code::CollapsingFace, &[8, 11])
    );
    assert_eq!(
        apply(&mut engine, 4, [0.0, 0.0]),
        refused(Code::CollapsingFace, &[7])
    );
}

#[test]
fn a_point_moved_anywhere_its_faces_stay_faces_is_taken() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);

    // Far out, drawn in to make the wall line turn inward, and a hair beside its neighbour.
    for to in [[-40.0, -25.0], [4.0, 3.0], [0.0, 7.999_999]] {
        apply(&mut engine, 3, to).unwrap();
        reloads(&engine);
    }
}

#[test]
fn a_corner_moved_through_the_edge_across_from_it_is_refused_as_a_collapse() {
    let mut engine = drawn();

    // A triangle: north-east 3, north-west 4, south-east 6.
    engine.apply(&super::delete_point::deleted(5)).unwrap();

    // Turned inside out, its outline crosses nowhere and bounds no face.
    assert_eq!(
        apply(&mut engine, 6, [2.0, -6.0]),
        refused(Code::CollapsingFace, &[11])
    );
}
