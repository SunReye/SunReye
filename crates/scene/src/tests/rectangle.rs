//! The smallest rectangle around a wall line, as Place roof takes it (ADR 35).

use super::draw_line::{draw, drawn};
use super::{close, placed, roof};
use crate::{Code, Engine, Id, Move, Operation, PlaceRoof, ReadyRoof, Rectangle, Refusal};

/// The first building's points in millimetres, sorted.
fn points(engine: &Engine) -> Vec<[i64; 2]> {
    #[expect(clippy::cast_possible_truncation, reason = "millimetres of a house")]
    let millimetres = |at: f64| (at * 1000.0).round() as i64;
    let mut points: Vec<[i64; 2]> = drawn(engine)[0]
        .1
        .iter()
        .map(|point| [millimetres(point.1), millimetres(point.2)])
        .collect();

    points.sort_unstable();

    points
}

/// A flat roof placed on `rectangle` in an engine of its own.
fn on(rectangle: &Rectangle) -> Engine {
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        corner: rectangle.corner,
        width: rectangle.width,
        depth: rectangle.depth,
        turn: rectangle.turn,
        ..roof(ReadyRoof::Flachdach)
    };

    engine.apply(&Operation::PlaceRoof(placing)).unwrap();

    engine
}

#[test]
fn the_smallest_rectangle_around_a_turned_house_is_its_own_wall_line() {
    let mut engine = Engine::default();
    let placing = PlaceRoof {
        corner: [2.0, 1.0],
        depth: 6.0,
        turn: 30.0,
        ..roof(ReadyRoof::Satteldach)
    };

    engine.apply(&Operation::PlaceRoof(placing)).unwrap();

    // Asked for by its building, its part or its points.
    for ids in [vec![Id(1)], vec![Id(2)], vec![Id(3), Id(4), Id(5), Id(6)]] {
        let rectangle = engine.rectangle(&ids).unwrap();

        close(rectangle.width * rectangle.depth, 60.0);
        close(rectangle.turn.rem_euclid(90.0), 30.0);
        assert_eq!(points(&on(&rectangle)), points(&engine));
    }
}

#[test]
fn the_smallest_rectangle_lies_along_a_side_of_what_it_is_around() {
    let mut engine = Engine::default();

    // An L-shaped house: square to the axes 12 m by 12 m, along its open corner far more.
    draw(
        &mut engine,
        &[
            [0.0, 0.0],
            [0.0, 12.0],
            [12.0, 12.0],
            [12.0, 6.0],
            [6.0, 6.0],
            [6.0, 0.0],
            [0.0, 0.0],
        ],
    )
    .unwrap();

    let building = Id(drawn(&engine)[0].0);
    let rectangle = engine.rectangle(&[building]).unwrap();

    assert_eq!(
        points(&on(&rectangle)),
        [[0, 0], [0, 12000], [12000, 0], [12000, 12000]]
    );
}

#[test]
fn what_bounds_no_area_has_no_rectangle_around_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let refused = |code, ids: &[u64]| {
        Err(Refusal {
            code,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };

    assert_eq!(
        engine.rectangle(&[Id(3), Id(4)]),
        refused(Code::NoOutline, &[3, 4])
    );
    assert_eq!(engine.rectangle(&[]), refused(Code::NoOutline, &[]));
    assert_eq!(engine.rectangle(&[Id(99)]), refused(Code::UnknownId, &[99]));
    // A face is no group of points, as for Move.
    assert_eq!(engine.rectangle(&[Id(11)]), refused(Code::WrongKind, &[11]));

    let moving = Operation::Move(Move {
        ids: vec![Id(1)],
        offset: [1.0, 0.0],
        up: 0.0,
    });

    engine.begin(&moving).unwrap();
    assert_eq!(engine.rectangle(&[Id(1)]), refused(Code::DragRunning, &[]));
}
