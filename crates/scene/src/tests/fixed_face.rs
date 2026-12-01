use std::ops::Add;

use super::delete::deleted;
use super::delete_point::deleted as point_deleted;
use super::insert_point::inserted;
use super::r#move::moved;
use super::move_point::moved as point_moved;
use super::resize::resize;
use super::{close, corners, face, heights, placed};
use crate::{Code, Engine, Id, Operation, ReadyRoof, Refusal, Rotate, SetPitch};

/// A face over the flat roof's south half that no base edge gives: it rises from 4 m at the
/// south wall to 6 m over the middle, above the eave at 3 m.
const POLYGON: &str = "[[0.0,4.0,8.0],[10.0,4.0,8.0],[10.0,6.0,4.0],[0.0,6.0,4.0]]";

/// A placed Flachdach's document with the fixed face 12 over `polygon` added to its part.
pub(super) fn document(polygon: &str) -> String {
    let saved = placed(ReadyRoof::Flachdach).0.save().unwrap();
    let faces = r#"{"id":11,"pitch":0.0,"height":3.0}]"#;

    assert!(saved.contains(faces), "{saved}");

    saved
        .replacen(
            faces,
            &format!(r#"{faces},"fixedFaces":[{{"id":12,"polygon":{polygon}}}]"#),
            1,
        )
        .replacen(r#""nextId":12"#, r#""nextId":13"#, 1)
}

pub(super) fn fixed() -> Engine {
    let mut engine = Engine::default();

    engine.load(&document(POLYGON)).unwrap();

    engine
}

#[test]
fn a_fixed_face_keeps_its_own_polygon_through_save_and_load() {
    let saved = document(POLYGON);
    let mut engine = Engine::default();
    let answer = engine.load(&saved).unwrap();

    assert_eq!(answer.created, (0..=12).map(Id).collect::<Vec<_>>());
    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_fixed_face_is_drawn_as_its_polygon_and_tells_its_pitch_and_area() {
    let engine = fixed();
    let reading = engine.read(&[Id(12)]).unwrap();
    let mesh = &reading.meshes[&Id(12)];

    assert_eq!(
        corners(mesh),
        [
            [0, 4000, 8000],
            [10000, 4000, 8000],
            [10000, 6000, 4000],
            [0, 6000, 4000]
        ]
    );
    // Two triangles, wound as the polygon is: counter-clockwise seen from outside.
    assert_eq!(mesh.indices, [0, 1, 2, 0, 2, 3]);
    // 2 m up over 4 m in; 10 m wide and the square root of 20 m up the slope.
    close(face(&reading, 12).0, 0.5_f64.atan().to_degrees());
    close(face(&reading, 12).1, 10.0 * 20.0_f64.sqrt());
}

#[test]
fn a_part_is_as_high_as_its_highest_fixed_face() {
    let reading = fixed().read(&[Id(2)]).unwrap();

    assert_eq!(heights(&reading, 2), (3.0, 6.0));
    assert!(reading.meshes.contains_key(&Id(12)));
}

#[test]
fn loading_refuses_a_fixed_face_that_is_no_polygon_or_takes_an_id_twice() {
    let refusal = |document: &str| Engine::default().load(document).unwrap_err();

    assert_eq!(
        refusal(&document("[[0.0,4.0,8.0],[10.0,4.0,8.0]]")),
        Refusal {
            code: Code::MalformedDocument,
            ids: vec![Id(12)]
        }
    );
    assert_eq!(
        refusal(&document(POLYGON).replacen(r#"{"id":12,"polygon""#, r#"{"id":11,"polygon""#, 1)),
        Refusal {
            code: Code::DuplicateId,
            ids: vec![Id(11)]
        }
    );
}

fn refused(ids: &[u64]) -> Refusal {
    Refusal {
        code: Code::FixedFace,
        ids: ids.iter().copied().map(Id).collect(),
    }
}

#[test]
fn a_pitch_typed_for_a_fixed_face_is_refused() {
    let mut engine = fixed();
    let pitch = Operation::SetPitch(SetPitch {
        face: Id(12),
        pitch: 30.0,
    });

    assert_eq!(engine.apply(&pitch), Err(refused(&[12])));
    assert_eq!(engine.save().unwrap(), document(POLYGON));
}

#[test]
fn a_fixed_face_moves_and_turns_with_its_building_or_part() {
    let mut engine = fixed();

    engine.apply(&moved(&[1], [2.0, -1.5])).unwrap();
    assert!(
        engine
            .save()
            .unwrap()
            .contains("[[2.0,4.0,6.5],[12.0,4.0,6.5],[12.0,6.0,2.5],[2.0,6.0,2.5]]")
    );

    // A quarter turn clockwise seen from above about (2, 6.5): east goes south.
    let answer = engine.apply(&Operation::Rotate(Rotate {
        ids: vec![Id(2)],
        centre: [2.0, 6.5],
        angle: 90.0,
    }));

    assert!(answer.unwrap().changed.meshes.contains_key(&Id(12)));
    assert!(
        engine
            .save()
            .unwrap()
            .contains("[[2.0,4.0,6.5],[2.0,4.0,16.5],[6.0,6.0,16.5],[6.0,6.0,6.5]]")
    );
}

#[test]
fn a_cancelled_drag_puts_a_fixed_face_back() {
    let mut engine = fixed();

    engine.begin(&moved(&[1], [2.0, -1.5])).unwrap();
    engine.preview(&moved(&[1], [3.0, 4.0])).unwrap();
    engine.cancel().unwrap();

    assert_eq!(engine.save().unwrap(), document(POLYGON));
}

#[test]
fn moving_or_turning_some_points_of_a_part_would_leave_its_fixed_face_behind_and_is_refused() {
    let mut engine = fixed();

    assert_eq!(
        engine.apply(&moved(&[3, 4], [1.0, 0.0])),
        Err(refused(&[12]))
    );
    assert_eq!(engine.save().unwrap(), document(POLYGON));
    assert_eq!(
        engine.apply(&Operation::Rotate(Rotate {
            ids: vec![Id(3), Id(4)],
            centre: [0.0, 0.0],
            angle: 10.0,
        })),
        Err(refused(&[12]))
    );
    assert_eq!(engine.save().unwrap(), document(POLYGON));
    // Every point of the part is the part.
    engine.apply(&moved(&[3, 4, 5, 6], [1.0, 0.0])).unwrap();
    assert!(
        engine
            .save()
            .unwrap()
            .contains("[[1.0,4.0,8.0],[11.0,4.0,8.0],")
    );
}

#[test]
fn a_building_holding_a_fixed_face_is_not_resized() {
    let mut engine = fixed();
    let before = engine.save().unwrap();

    // From its recipe by an edge, and stretched by a corner once the recipe is gone.
    assert_eq!(
        engine.apply(&resize(r#""id":1,"handle":"edge","edge":9,"value":2.0"#)),
        Err(refused(&[12]))
    );
    assert_eq!(engine.save().unwrap(), before);

    engine
        .load(
            &before[..before.find(r#","recipe""#).unwrap()]
                .to_owned()
                .add("}]}}"),
        )
        .unwrap();

    assert_eq!(
        engine.apply(&resize(
            r#""id":1,"handle":"corner","corner":5,"value":[1.0,1.0]"#
        )),
        Err(refused(&[12]))
    );
    assert_eq!(
        engine.apply(&resize(r#""id":1,"handle":"pitch","face":12,"value":30.0"#)),
        Err(refused(&[12]))
    );
}

#[test]
fn a_point_of_the_wall_line_under_a_fixed_face_is_not_moved() {
    let mut engine = fixed();

    assert_eq!(
        engine.apply(&point_moved(3, [-1.0, 0.0])),
        Err(refused(&[12]))
    );
    assert_eq!(engine.save().unwrap(), document(POLYGON));
}

#[test]
fn an_edge_of_the_wall_line_under_a_fixed_face_takes_no_new_point() {
    let mut engine = fixed();

    assert_eq!(engine.apply(&inserted(7, 2.0)), Err(refused(&[12])));
    assert_eq!(engine.save().unwrap(), document(POLYGON));
}

#[test]
fn a_point_of_the_wall_line_under_a_fixed_face_is_not_deleted() {
    let mut engine = fixed();

    assert_eq!(engine.apply(&point_deleted(3)), Err(refused(&[12])));
    assert_eq!(engine.save().unwrap(), document(POLYGON));
}

#[test]
fn a_fixed_face_is_deleted_and_leaves_its_part() {
    let mut engine = fixed();
    let answer = engine.apply(&deleted(&[12])).unwrap();

    assert_eq!(answer.deleted, [Id(12)]);
    assert!(
        !engine.save().unwrap().contains("fixedFaces"),
        "{}",
        engine.save().unwrap()
    );
    assert_eq!(heights(&engine.read(&[Id(2)]).unwrap(), 2), (3.0, 3.0));
}

#[test]
fn deleting_a_point_of_the_wall_line_under_a_fixed_face_takes_the_face_too_or_is_refused() {
    let mut engine = fixed();

    assert_eq!(engine.apply(&deleted(&[3])), Err(refused(&[12])));
    assert_eq!(engine.save().unwrap(), document(POLYGON));

    let answer = engine.apply(&deleted(&[3, 12])).unwrap();

    assert_eq!(answer.deleted, [Id(3), Id(7), Id(12)]);
}
