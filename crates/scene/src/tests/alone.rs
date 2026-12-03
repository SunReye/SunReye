//! A new building touches no other (ADR 35): a ready roof, a drawn rectangle and a traced
//! roof are refused where their wall line would meet another building's.

use super::draw_line::draw;
use super::roof_from_lines::lines;
use super::{placed, roof};
use crate::{
    Code, DrawRectangle, Engine, Id, Operation, PlaceRoof, ReadyRoof, Refusal, RoofFromLines,
    Standing,
};

/// A Flachdach `width` by `depth` with its north-west corner at `corner`.
fn flat(corner: [f64; 2], width: f64, depth: f64) -> Operation {
    Operation::PlaceRoof(PlaceRoof {
        corner,
        width,
        depth,
        ..roof(ReadyRoof::Flachdach)
    })
}

/// Why placing `next` beside the Satteldach of these tests is refused, if it is: building 1,
/// its walls from the origin 10 m east and 8 m south. Refused, the scene is as it was.
fn beside(next: &Operation) -> Option<Refusal> {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let refusal = engine.apply(next).err();

    if refusal.is_some() {
        assert_eq!(engine.save().unwrap(), before);
    }

    refusal
}

#[expect(
    clippy::unnecessary_wraps,
    reason = "compared with what a call was refused with"
)]
fn touching(ids: &[u64]) -> Option<Refusal> {
    Some(Refusal {
        code: Code::TouchingBuilding,
        ids: ids.iter().map(|&id| Id(id)).collect(),
    })
}

#[test]
fn a_ready_roof_across_another_buildings_walls_is_refused_naming_that_building() {
    assert_eq!(beside(&flat([8.0, 6.0], 4.0, 4.0)), touching(&[1]));
}

#[test]
fn a_ready_roof_wall_to_wall_asks_where_it_belongs_and_corner_to_corner_is_refused() {
    // Its west wall on the other's east wall (ADR 30, amended 2026-12-03: `against.rs`); then
    // only its north-west corner on the other's south-east one.
    assert_eq!(
        beside(&flat([10.0, 2.0], 4.0, 4.0)),
        Some(Refusal {
            code: Code::AgainstBuilding,
            ids: vec![Id(1)]
        })
    );
    assert_eq!(beside(&flat([10.0, 8.0], 4.0, 4.0)), touching(&[1]));
}

#[test]
fn a_ready_roof_inside_another_buildings_walls_or_around_them_is_refused() {
    assert_eq!(beside(&flat([4.0, 3.0], 2.0, 2.0)), touching(&[1]));
    assert_eq!(beside(&flat([-2.0, -2.0], 14.0, 12.0)), touching(&[1]));
}

#[test]
fn a_ready_roof_a_step_from_another_building_is_taken_though_their_roofs_overhang() {
    // The walls stand 0.5 m apart; the two verges reach 0.3 m each.
    assert_eq!(beside(&flat([10.5, 2.0], 4.0, 4.0)), None);
}

#[test]
fn a_turned_ready_roof_is_judged_where_its_walls_stand() {
    // Turned a quarter about its corner it lies west of that corner, off the other building;
    // unturned it would stand across the east wall.
    let turned = |turn: f64| {
        Operation::PlaceRoof(PlaceRoof {
            corner: [16.0, 2.0],
            width: 4.0,
            depth: 8.0,
            turn,
            ..roof(ReadyRoof::Flachdach)
        })
    };

    // A quarter turn clockwise seen from above lays its depth along -x: from 16 back to 8.
    assert_eq!(beside(&turned(90.0)), touching(&[1]));
    assert_eq!(beside(&turned(0.0)), None);
}

#[test]
fn a_drawn_rectangle_touching_another_building_is_refused() {
    let drawn = |corners: [[f64; 2]; 2]| {
        Operation::DrawRectangle(DrawRectangle {
            corners,
            eave_height: 2.5,
        })
    };

    assert_eq!(beside(&drawn([[9.0, 7.0], [12.0, 10.0]])), touching(&[1]));
    assert_eq!(beside(&drawn([[11.0, 7.0], [14.0, 10.0]])), None);
}

/// A level roof traced round `[west, north, east, south]`: why it is refused, if it is.
fn traced(engine: &mut Engine, [west, north, east, south]: [f64; 4]) -> Option<Refusal> {
    draw(
        engine,
        &[
            [west, north],
            [west, south],
            [east, south],
            [east, north],
            [west, north],
        ],
    )
    .unwrap();

    let roof = RoofFromLines {
        edges: lines(engine),
        eaves: Vec::new(),
        steps: Vec::new(),
        eave_height: 2.5,
        top: None,
        standing: Standing::Ground,
    };

    engine.apply(&Operation::RoofFromLines(roof)).err()
}

#[test]
fn a_traced_roof_whose_walls_touch_another_building_is_refused_naming_both() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Its walls stand 0.3 m in from its lines: from x = 9.3, inside the other's east wall.
    // The drawing is building 21, after its four points and four lines.
    assert_eq!(
        traced(&mut engine, [9.0, 2.0, 14.0, 6.0]),
        touching(&[21, 1])
    );
}

#[test]
fn a_traced_roof_whose_lines_alone_cross_another_buildings_walls_is_taken() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Its lines start at x = 9.8, over the other's wall, but its walls at 10.1.
    assert_eq!(traced(&mut engine, [9.8, 2.0, 14.0, 6.0]), None);
}

#[test]
fn a_drawing_is_no_building_in_a_ready_roofs_way() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[1.0, 1.0], [3.0, 1.0], [3.0, 3.0]]).unwrap();
    engine
        .apply(&Operation::PlaceRoof(roof(ReadyRoof::Satteldach)))
        .unwrap();
}
