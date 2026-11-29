//! A building made to touch another is refused (ADR 31): by Move, Rotate and Resize, as is a
//! dormer moved onto another on its face.

use super::draw_line::draw;
use super::draw_rectangle::beside;
use super::r#move::{drawn, moved};
use super::place_dormer::{dormer, laid_over};
use super::placed;
use super::resize::resize;
use crate::{
    Code, Engine, Id, ImportBuilding, Operation, PlaceDormer, ReadyDormer, ReadyRoof, Refusal,
    Rotate,
};

/// The 4 m by 3 m rectangle, building 1 from the origin east, and one like it 6 m further
/// east: building 12, part 13, points 14 to 17, edges 18 north, 19 west, 20 south, 21 east.
fn two() -> Engine {
    let mut engine = drawn();

    engine.apply(&beside(6.0)).unwrap();

    engine
}

fn refusal(code: Code, ids: &[u64]) -> Refusal {
    Refusal {
        code,
        ids: ids.iter().map(|&id| Id(id)).collect(),
    }
}

#[test]
fn a_building_moved_onto_another_is_refused_naming_the_one_in_the_way() {
    let mut engine = two();
    let before = engine.save().unwrap();

    // Its west wall would stand at x = 3, inside the other's walls.
    assert_eq!(
        engine.apply(&moved(&[12], [-3.0, 0.0])),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_building_moved_wall_to_wall_with_another_is_refused_and_a_step_short_of_it_taken() {
    let mut engine = two();

    // Its west wall on the other's east wall, at x = 4.
    assert_eq!(
        engine.apply(&moved(&[12], [-2.0, 0.0])),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    // The walls stand 0.5 m apart, under the two verges' 0.3 m each.
    engine.apply(&moved(&[12], [-1.5, 0.0])).unwrap();
}

#[test]
fn a_building_turned_onto_another_is_refused_naming_the_one_in_the_way() {
    let mut engine = two();
    let before = engine.save().unwrap();
    let turned = |angle: f64| {
        Operation::Rotate(Rotate {
            ids: vec![Id(12)],
            centre: [6.0, 0.0],
            angle,
        })
    };

    // A quarter turn back about its south-west corner lays its 3 m west of that corner.
    assert_eq!(
        engine.apply(&turned(-90.0)),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    assert_eq!(engine.save().unwrap(), before);
    engine.apply(&turned(90.0)).unwrap();
}

#[test]
fn a_building_sized_onto_another_is_refused_naming_the_one_in_the_way() {
    let mut engine = two();
    let before = engine.save().unwrap();
    // Its west edge, pulled outward: the buildings stand 2 m apart.
    let pulled = |value: f64| {
        resize(&format!(
            r#""id":12,"handle":"edge","edge":19,"value":{value}"#
        ))
    };

    assert_eq!(
        engine.apply(&pulled(2.0)),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    assert_eq!(engine.save().unwrap(), before);
    engine.apply(&pulled(1.5)).unwrap();
}

/// Two building models wall to wall, as a row of houses is imported: building 1 from the
/// origin 10 m east and 8 m south, building 12 east of it from x = 10. Import is not checked.
fn row() -> Engine {
    let mut engine = Engine::default();
    let model = |west: f64| {
        let (east, wall_line) = (west + 10.0, [[west, 0.0], [west, 8.0]]);

        Operation::ImportBuilding(ImportBuilding {
            wall_line: [wall_line[0], wall_line[1], [east, 8.0], [east, 0.0]].to_vec(),
            eave_height: 3.0,
            faces: vec![vec![
                [west, 3.0, 0.0],
                [west, 3.0, 8.0],
                [east, 3.0, 8.0],
                [east, 3.0, 0.0],
            ]],
        })
    };

    engine.apply(&model(0.0)).unwrap();
    engine.apply(&model(10.0)).unwrap();

    engine
}

#[test]
fn a_building_that_touched_another_before_is_edited_while_it_touches_and_dragged_clear() {
    let mut engine = row();

    // A drag begins where the building stands, and follows along the wall it shares.
    engine.begin(&moved(&[12], [0.0, 0.0])).unwrap();
    engine.preview(&moved(&[12], [0.0, 1.0])).unwrap();
    engine.preview(&moved(&[12], [2.0, 1.0])).unwrap();
    engine.commit().unwrap();

    // Clear of the other, it is refused back onto it.
    assert_eq!(
        engine.apply(&moved(&[12], [-2.0, 0.0])),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
}

#[test]
fn buildings_that_touch_are_moved_together() {
    let mut engine = row();

    engine.apply(&moved(&[1, 12], [0.3, -7.1])).unwrap();
}

#[test]
fn a_drawing_is_in_no_moved_buildings_way() {
    let mut engine = drawn();

    draw(&mut engine, &[[6.0, -2.0], [8.0, -2.0], [8.0, -1.0]]).unwrap();
    engine.apply(&moved(&[1], [3.0, 0.0])).unwrap();
}

/// The Satteldach with two Schleppgauben on its south face, 2 m wide and deep: part 13 about
/// (3, 6) and part 23 about (7, 6), 2 m of roof between their cheeks.
fn dormers() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for x in [3.0, 7.0] {
        let dormer = PlaceDormer {
            middle: [x, 6.0],
            ..dormer(ReadyDormer::Schleppgaube, Some(1.0))
        };

        engine.apply(&Operation::PlaceDormer(dormer)).unwrap();
    }

    engine
}

#[test]
fn a_dormer_moved_onto_another_on_its_face_is_refused_naming_the_parts() {
    let mut engine = dormers();
    let before = engine.save().unwrap();

    assert_eq!(
        engine.apply(&moved(&[23], [-3.0, 0.0])),
        Err(refusal(Code::OverlappingPart, &[13, 23]))
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dormer_moved_cheek_to_cheek_with_another_is_taken() {
    dormers().apply(&moved(&[23], [-2.0, 0.0])).unwrap();
}

#[test]
fn dormers_laid_over_each_other_are_moved_while_they_share_ground() {
    // No edit lays one over the other: a document does. Part 23 onto part 13, about (3, 6).
    let mut engine = laid_over(&dormers(), 23, -4.0);

    // The pair shared ground before: the house is moved, and the dormer a little on its own.
    engine.apply(&moved(&[1], [4.0, 0.0])).unwrap();
    engine.apply(&moved(&[23], [0.5, 0.0])).unwrap();
    // Off the other it is refused back onto it.
    engine.apply(&moved(&[23], [2.0, 0.0])).unwrap();
    assert_eq!(
        engine.apply(&moved(&[23], [-1.0, 0.0])),
        Err(refusal(Code::OverlappingPart, &[13, 23]))
    );
}

#[test]
fn a_part_or_some_points_moved_onto_another_building_are_refused_as_the_whole_is() {
    let mut engine = two();

    // The second building's part, then only the ends of its west wall, points 15 and 16:
    // either way that wall would stand at x = 3, inside the other's walls.
    assert_eq!(
        engine.apply(&moved(&[13], [-3.0, 0.0])),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    assert_eq!(
        engine.apply(&moved(&[15, 16], [-3.0, 0.0])),
        Err(refusal(Code::TouchingBuilding, &[1]))
    );
    // Short of the other they are taken.
    engine.apply(&moved(&[15, 16], [-1.0, 0.0])).unwrap();
}

#[test]
fn a_dormer_turned_onto_another_on_its_face_is_refused_naming_the_parts() {
    let mut engine = dormers();
    let before = engine.save().unwrap();
    let turned = Rotate {
        ids: vec![Id(23)],
        centre: [5.0, 6.0],
        angle: 180.0,
    };

    // Half a turn about (5, 6) lays it onto the other one, about (3, 6).
    assert_eq!(
        engine.apply(&Operation::Rotate(turned)),
        Err(refusal(Code::OverlappingPart, &[13, 23]))
    );
    assert_eq!(engine.save().unwrap(), before);
}
