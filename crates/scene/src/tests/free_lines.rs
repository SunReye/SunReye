//! A drawing's lines through edit shape: insert point, delete point and delete (ADR 30, 35).

use super::delete::deleted;
use super::delete_point::deleted as point_deleted;
use super::draw_line::{draw, drawn};
use super::insert_point::inserted;
use super::roof_from_lines::{lines, whole};
use super::{close, reloads};
use crate::{Answer, Code, Derived, Engine, Id, Operation, Refusal, RoofFromLines};

use super::Flat;

/// An engine with each chain drawn.
fn sketch(chains: &[&[Flat]]) -> Engine {
    let mut engine = Engine::default();

    for chain in chains {
        draw(&mut engine, chain).unwrap();
    }

    engine
}

/// A building's id and its edges as id, from and to.
type Lines = (u64, Vec<(u64, u64, u64)>);

fn edges(engine: &Engine) -> Vec<Lines> {
    let buildings = drawn(engine).into_iter();

    buildings.map(|building| (building.0, building.2)).collect()
}

/// Each building's points' ids.
fn points(engine: &Engine) -> Vec<Vec<u64>> {
    let buildings = drawn(engine).into_iter();
    let ids = |points: Vec<(u64, f64, f64)>| points.iter().map(|point| point.0).collect();

    buildings.map(|building| ids(building.1)).collect()
}

fn roofed(engine: &mut Engine, edges: &[Id], eaves: &[Id]) -> Result<Answer, Refusal> {
    engine.apply(&Operation::RoofFromLines(RoofFromLines {
        edges: edges.to_vec(),
        eaves: eaves.to_vec(),
        steps: Vec::new(),
        eave_height: 3.0,
        top: (!eaves.is_empty()).then_some(7.0),
        standing: crate::Standing::Ground,
    }))
}

/// Every face's pitch and area, and the part's ridge height.
fn roof(engine: &Engine) -> (Vec<(f64, f64)>, f64) {
    let derived = whole(engine).derived;
    let faces = derived.values().filter_map(|value| match value {
        Derived::Face { pitch, area, .. } => Some((*pitch, *area)),
        Derived::Part { .. }
        | Derived::Edge { .. }
        | Derived::WallItem { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::Fence { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::Module { .. }
        | Derived::Point { .. } => None,
    });
    let ridge = derived.values().find_map(|value| match value {
        Derived::Part { ridge_height, .. } => Some(*ridge_height),
        Derived::Face { .. }
        | Derived::Edge { .. }
        | Derived::WallItem { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::Fence { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::Module { .. }
        | Derived::Point { .. } => None,
    });

    (faces.collect(), ridge.unwrap())
}

#[test]
fn a_point_inserted_into_a_line_splits_it_and_a_later_line_joins_it() {
    // Points 1 and 2, the line 3, the drawing 4.
    let mut engine = sketch(&[&[[0.0, 0.0], [4.0, 0.0]]]);
    let answer = engine.apply(&inserted(3, 1.0)).unwrap();

    assert_eq!(answer.created, [5, 6].map(Id));
    assert_eq!(answer.deleted, []);
    assert_eq!(
        drawn(&engine),
        [(
            4,
            vec![(1, 0.0, 0.0), (2, 4.0, 0.0), (5, 1.0, 0.0)],
            vec![(3, 1, 5), (6, 5, 2)]
        )]
    );
    assert!(engine.save().unwrap().contains(r#""parts":[]"#));
    reloads(&engine);

    // A click at the new point is that point.
    let answer = draw(&mut engine, &[[1.0, 0.0], [1.0, 3.0]]).unwrap();

    assert_eq!(answer.created, [7, 8].map(Id));
    assert_eq!(edges(&engine), [(4, vec![(3, 1, 5), (6, 5, 2), (8, 5, 7)])]);
}

#[test]
fn a_point_inserted_into_a_traced_eave_leaves_the_roof_as_it_was() {
    // A rectangle 10 by 8 m, askew: its south side is the eave of a Pultdach.
    let round: &[Flat] = &[[0.0, 0.0], [8.0, 6.0], [3.2, 12.4], [-4.8, 6.4], [0.0, 0.0]];
    let mut plain = sketch(&[round]);
    let mut split = sketch(&[round]);
    // Points 1 to 4, lines 5 to 8, the drawing 9: 4 m along the eave.
    let answer = split.apply(&inserted(5, 4.0)).unwrap();

    assert_eq!(answer.created, [10, 11].map(Id));

    let all = lines(&plain);
    let answer = roofed(&mut plain, &all, &[Id(5)]).unwrap();

    assert_eq!(answer.warnings, []);

    let all = lines(&split);
    let answer = roofed(&mut split, &all, &[Id(5), Id(11)]).unwrap();

    assert_eq!(answer.warnings, []);

    let ((plain, ridge), (split, split_ridge)) = (roof(&plain), roof(&split));

    assert_eq!((plain.len(), split.len()), (1, 1));
    close(split[0].0, plain[0].0);
    close(split[0].1, plain[0].1);
    close(split_ridge, ridge);
}

#[test]
fn a_deleted_point_joins_its_two_lines_and_the_first_by_direction_keeps_its_id() {
    // Points 1 to 3, the lines 4 and 5, the drawing 6.
    let mut engine = sketch(&[&[[0.0, 0.0], [4.0, 0.0], [4.0, 3.0]]]);
    let answer = engine.apply(&point_deleted(2)).unwrap();

    assert_eq!(answer.deleted, [2, 5].map(Id));
    assert_eq!(answer.created, []);
    assert_eq!(
        drawn(&engine),
        [(6, vec![(1, 0.0, 0.0), (3, 4.0, 3.0)], vec![(4, 1, 3)])]
    );
    assert!(matches!(
        answer.changed.derived[&Id(4)],
        Derived::Edge { length: 5.0, .. }
    ));
    reloads(&engine);

    // Drawn the other way round the later line is the first by direction: the line 3 from 1
    // to 2, the drawing 4, then the line 6 from the point 5 to the point 1.
    let mut engine = sketch(&[&[[4.0, 0.0], [4.0, 3.0]], &[[0.0, 0.0], [4.0, 0.0]]]);
    let answer = engine.apply(&point_deleted(1)).unwrap();

    assert_eq!(answer.deleted, [1, 3].map(Id));
    assert_eq!(edges(&engine), [(4, vec![(6, 5, 2)])]);
}

#[test]
fn of_two_lines_that_both_leave_a_deleted_point_the_first_drawn_stays() {
    // Points 1 and 2, the line 3, the drawing 4; then the point 5 and the line 6.
    let mut engine = sketch(&[&[[4.0, 0.0], [0.0, 0.0]], &[[4.0, 0.0], [4.0, 3.0]]]);
    let answer = engine.apply(&point_deleted(1)).unwrap();

    assert_eq!(answer.deleted, [1, 6].map(Id));
    assert_eq!(edges(&engine), [(4, vec![(3, 5, 2)])]);
}

#[test]
fn a_deleted_end_of_a_line_takes_the_line_and_a_last_line_its_drawing() {
    // Points 1 to 3, the lines 4 and 5, the drawing 6.
    let mut engine = sketch(&[&[[0.0, 0.0], [4.0, 0.0], [4.0, 3.0]]]);
    let answer = engine.apply(&point_deleted(1)).unwrap();

    assert_eq!(answer.deleted, [1, 4].map(Id));
    assert_eq!(edges(&engine), [(6, vec![(5, 2, 3)])]);

    let answer = engine.apply(&point_deleted(3)).unwrap();

    assert_eq!(answer.deleted, [2, 3, 5, 6].map(Id));
    assert_eq!(drawn(&engine), []);
    reloads(&engine);
}

#[test]
fn a_deleted_point_where_three_lines_meet_takes_them_all() {
    // The line 3 from 1 to 2, the drawing 4; a chain from 5 over 6 on that line to 7.
    let mut engine = sketch(&[
        &[[0.0, 0.0], [4.0, 0.0]],
        &[[2.0, 5.0], [2.0, 3.0], [2.0, 0.0]],
    ]);

    assert_eq!(points(&engine), [[1, 2, 5, 6, 7]]);

    let lines: Vec<Id> = lines(&engine);

    assert_eq!(lines.len(), 4);

    let answer = engine.apply(&point_deleted(7)).unwrap();

    // Both pieces of the first line and the line down to it: the far line stays.
    assert_eq!(points(&engine), [[5, 6]]);
    assert_eq!(answer.deleted.len(), 6);
    assert_eq!(edges(&engine).len(), 1);
    assert_eq!(edges(&engine)[0].1.len(), 1);
}

#[test]
fn delete_takes_a_line_a_point_or_a_whole_drawing() {
    // Points 1 to 4, the lines 5 to 7, the drawing 8.
    let chain: &[Flat] = &[[0.0, 0.0], [4.0, 0.0], [4.0, 3.0], [0.0, 3.0]];
    let mut engine = sketch(&[chain]);
    // The last line goes with the point only it ended at.
    let answer = engine.apply(&deleted(&[7])).unwrap();

    assert_eq!(answer.deleted, [4, 7].map(Id));
    assert_eq!(edges(&engine), [(8, vec![(5, 1, 2), (6, 2, 3)])]);

    // A point goes as delete point takes it.
    let answer = engine.apply(&deleted(&[2])).unwrap();

    assert_eq!(answer.deleted, [2, 6].map(Id));
    assert_eq!(edges(&engine), [(8, vec![(5, 1, 3)])]);

    let mut engine = sketch(&[chain]);
    let answer = engine.apply(&deleted(&[8])).unwrap();

    assert_eq!(answer.deleted, (1..=8).map(Id).collect::<Vec<_>>());
    assert_eq!(drawn(&engine), []);
}

#[test]
fn a_join_that_lands_on_a_line_already_drawn_is_that_one_line() {
    // A triangle: points 1 to 3, the lines 4 to 6, the drawing 7.
    let mut engine = sketch(&[&[[0.0, 0.0], [4.0, 0.0], [4.0, 3.0], [0.0, 0.0]]]);
    let answer = engine.apply(&point_deleted(2)).unwrap();

    // The joined line 4 runs where the line 6 ran: lines on top of each other are one.
    assert_eq!(answer.deleted, [2, 5, 6].map(Id));
    assert_eq!(edges(&engine), [(7, vec![(4, 1, 3)])]);
    reloads(&engine);
}

#[test]
fn a_join_that_would_cross_another_line_of_the_drawing_is_refused() {
    // A loop whose notch reaches over the line from the point 1 to the point 3: points 1
    // to 6, the lines 7 to 12, the drawing 13.
    let round: &[Flat] = &[
        [0.0, 0.0],
        [2.0, 4.0],
        [4.0, 0.0],
        [4.0, -2.0],
        [2.0, -2.0],
        [2.0, 2.0],
        [0.0, 0.0],
    ];
    let mut engine = sketch(&[round]);
    let before = engine.save().unwrap();

    // Without the point 2 the line 7 would run through the line 11.
    assert_eq!(
        engine.apply(&point_deleted(2)),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(7), Id(11)],
        })
    );
    assert_eq!(
        engine.apply(&deleted(&[2])),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(7), Id(11)],
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_join_that_would_run_through_a_point_of_the_drawing_is_refused() {
    // The point 5 lies on the way from the point 1 to the point 3: points 1 to 5, the lines
    // 6 to 9, the drawing 10.
    let chain: &[Flat] = &[[0.0, 0.0], [2.0, 4.0], [4.0, 0.0], [4.0, -2.0], [2.0, 0.0]];
    let mut engine = sketch(&[chain]);

    assert_eq!(
        engine.apply(&point_deleted(2)),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(6), Id(9)],
        })
    );
}

#[test]
fn a_drawing_cut_in_two_is_two_drawings() {
    // Two squares and a line from one to the other.
    let mut engine = sketch(&[
        &[[0.0, 0.0], [4.0, 0.0], [4.0, 4.0], [0.0, 4.0], [0.0, 0.0]],
        &[[6.0, 0.0], [10.0, 0.0], [10.0, 4.0], [6.0, 4.0], [6.0, 0.0]],
        &[[4.0, 2.0], [6.0, 2.0]],
    ]);

    assert_eq!(drawn(&engine).len(), 1);

    let building = drawn(&engine)[0].0;
    let link = super::roof_from_lines::edge(&engine, [4.0, 2.0], [6.0, 2.0]);
    let answer = engine.apply(&deleted(&[link.0])).unwrap();
    let drawings = drawn(&engine);

    // The part holding the drawing's first point keeps its id, the other is a new drawing.
    assert_eq!(answer.deleted, [link]);
    assert_eq!(answer.created.len(), 1);
    assert_eq!(
        drawings.iter().map(|drawing| drawing.0).collect::<Vec<_>>(),
        [building, answer.created[0].0]
    );
    assert_eq!(
        drawings
            .iter()
            .map(|drawing| (drawing.1.len(), drawing.2.len()))
            .collect::<Vec<_>>(),
        [(5, 5), (5, 5)]
    );
    assert!(drawings[0].1.iter().all(|point| point.1 <= 4.0));
    assert!(drawings[1].1.iter().all(|point| point.1 >= 6.0));
    reloads(&engine);

    // A roof made of the one leaves the other drawn.
    let west: Vec<Id> = drawings[0].2.iter().map(|edge| Id(edge.0)).collect();

    roofed(&mut engine, &west, &[]).unwrap();

    let after = drawn(&engine);

    assert_eq!(after.len(), 2);
    assert_eq!(after[1], drawings[1]);
}

#[test]
fn a_deleted_point_that_cuts_a_drawing_in_two_leaves_two_drawings() {
    // Two lines up from a line along x, and the point 7 where the first stands on it.
    let mut engine = sketch(&[
        &[[0.0, 0.0], [8.0, 0.0]],
        &[[2.0, 3.0], [2.0, 0.0]],
        &[[2.0, 3.0], [2.0, 5.0]],
        &[[6.0, 3.0], [6.0, 0.0]],
    ]);
    let building = drawn(&engine)[0].0;
    let at = drawn(&engine)[0]
        .1
        .iter()
        .find(|point| (point.1, point.2) == (2.0, 0.0))
        .unwrap()
        .0;
    let answer = engine.apply(&point_deleted(at)).unwrap();
    let drawings = drawn(&engine);

    assert_eq!(drawings.len(), 2);
    assert_eq!(drawings[0].0, building);
    assert_eq!(answer.created, [Id(drawings[1].0)]);
    // One drawing is the line left standing, the other what is left of the line along x.
    assert_eq!(
        drawings
            .iter()
            .map(|drawing| (drawing.1.len(), drawing.2.len()))
            .collect::<Vec<_>>(),
        [(3, 2), (2, 1)]
    );
}

#[test]
fn a_join_that_would_run_back_along_the_next_line_is_refused() {
    // The last line runs back from the point 3 under the point 2: points 1 to 4, the lines
    // 5 to 7, the drawing 8.
    let chain: &[Flat] = &[[0.0, 0.0], [2.0, 1.0], [4.0, 0.0], [2.0, 0.0]];
    let mut engine = sketch(&[chain]);

    assert_eq!(
        engine.apply(&point_deleted(2)),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(5), Id(7)],
        })
    );
    // Lines that only meet at a corner join.
    assert!(engine.apply(&point_deleted(3)).is_ok());
}

#[test]
fn a_join_that_crosses_a_wall_line_names_its_faces_as_before() {
    // The notched loop under a level roof: its lines are a wall line now.
    let round: &[Flat] = &[
        [0.0, 0.0],
        [2.0, 4.0],
        [4.0, 0.0],
        [4.0, -2.0],
        [2.0, -2.0],
        [2.0, 2.0],
        [0.0, 0.0],
    ];
    let mut engine = sketch(&[round]);
    let all = lines(&engine);

    roofed(&mut engine, &all, &[]).unwrap();

    let derived = whole(&engine).derived;
    let faces = derived.iter().filter_map(|(id, value)| match value {
        Derived::Face { .. } => Some(*id),
        Derived::Part { .. }
        | Derived::Edge { .. }
        | Derived::WallItem { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::Fence { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::Module { .. }
        | Derived::Point { .. } => None,
    });

    assert_eq!(
        engine.apply(&point_deleted(2)),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: faces.collect(),
        })
    );
}

/// The building 1 with a fixed face 12 over its part, and three lines left beside it: the
/// points 13 to 15 and the lines 16 to 18.
fn beside_a_fixed_face() -> Engine {
    let (points, edges) = (
        r#"{"id":6,"x":10.0,"z":0.0}]"#,
        r#"{"id":10,"from":6,"to":3}]"#,
    );
    let saved =
        super::fixed_face::document("[[0.0,4.0,8.0],[10.0,4.0,8.0],[10.0,6.0,4.0],[0.0,6.0,4.0]]");

    assert!(saved.contains(points) && saved.contains(edges), "{saved}");

    let left = concat!(
        r#"{"id":6,"x":10.0,"z":0.0},{"id":13,"x":20.0,"z":0.0},"#,
        r#"{"id":14,"x":24.0,"z":0.0},{"id":15,"x":24.0,"z":3.0}]"#
    );
    let lines = concat!(
        r#"{"id":10,"from":6,"to":3},{"id":16,"from":13,"to":14},"#,
        r#"{"id":17,"from":14,"to":15},{"id":18,"from":15,"to":13}]"#
    );
    let saved = saved
        .replacen(points, left, 1)
        .replacen(edges, lines, 1)
        .replacen(r#""nextId":13"#, r#""nextId":19"#, 1);
    let mut engine = Engine::default();

    engine.load(&saved).unwrap();

    engine
}

#[test]
fn lines_left_beside_a_fixed_face_meet_no_drawn_line_and_make_a_part_of_their_own() {
    let mut engine = beside_a_fixed_face();
    let before = engine.save().unwrap();
    let scene = before.split_once(r#""scene""#).unwrap().1;
    let building = scene.strip_suffix("]}}").unwrap();

    // A line through the fixed face's walls and one from a point left there are a drawing
    // of their own.
    draw(&mut engine, &[[-5.0, 4.0], [15.0, 4.0]]).unwrap();
    draw(&mut engine, &[[20.0, 0.0], [20.0, -5.0]]).unwrap();

    assert!(engine.save().unwrap().contains(building));
    assert_eq!(engine.read(&[Id(1)]).unwrap().meshes.len(), 6);
    assert_eq!(drawn(&engine).len(), 3);

    // The lines left are made a roof as a drawing's are: a further part of their building,
    // which leaves the part under the fixed face as it was.
    let fixed = engine.read(&[Id(2)]).unwrap();
    let answer = roofed(&mut engine, &[16, 17, 18].map(Id), &[]).unwrap();
    let parts = answer
        .changed
        .derived
        .values()
        .filter(|value| matches!(value, crate::Derived::Part { .. }));

    assert_eq!(parts.count(), 1);
    assert_eq!(answer.deleted, []);
    assert_eq!(engine.read(&[Id(2)]).unwrap(), fixed);
    assert_eq!(engine.read(&[Id(1)]).unwrap().meshes.len(), 6 + 4);
}

#[test]
fn a_roof_from_the_wall_line_under_a_fixed_face_is_refused_naming_the_face() {
    let mut engine = beside_a_fixed_face();
    let before = engine.save().unwrap();

    assert_eq!(
        roofed(&mut engine, &[7, 8, 9, 10].map(Id), &[]),
        Err(Refusal {
            code: Code::FixedFace,
            ids: vec![Id(12)],
        })
    );
    assert_eq!(
        roofed(&mut engine, &[16, 17, 18].map(Id), &[Id(8)]),
        Err(Refusal {
            code: Code::FixedFace,
            ids: vec![Id(12)],
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_join_that_lands_on_a_wall_keeps_the_wall_and_lines_beside_a_part_stay_in_its_building() {
    // A placed Flachdach, a chain from its north-east corner 6 over the point 12 to its
    // north-west corner 3 (the lines 15 and 16), and a line 17 standing apart.
    let saved = super::placed(crate::ReadyRoof::Flachdach).0.save().unwrap();
    let (corner, wall) = (
        r#"{"id":6,"x":10.0,"z":0.0}]"#,
        r#"{"id":10,"from":6,"to":3}]"#,
    );

    assert!(saved.contains(corner) && saved.contains(wall), "{saved}");

    let left = concat!(
        r#"{"id":6,"x":10.0,"z":0.0},{"id":12,"x":5.0,"z":-3.0},"#,
        r#"{"id":13,"x":20.0,"z":0.0},{"id":14,"x":24.0,"z":0.0}]"#
    );
    let lines = concat!(
        r#"{"id":10,"from":6,"to":3},{"id":15,"from":6,"to":12},"#,
        r#"{"id":16,"from":12,"to":3},{"id":17,"from":13,"to":14}]"#
    );
    let saved = saved
        .replacen(corner, left, 1)
        .replacen(wall, lines, 1)
        .replacen(r#""nextId":12"#, r#""nextId":18"#, 1);
    let mut engine = Engine::default();

    engine.load(&saved).unwrap();

    // The joined line would run along the north wall 10: the wall stays, the line goes.
    let answer = engine.apply(&point_deleted(12)).unwrap();

    assert_eq!(answer.deleted, [12, 15, 16].map(Id));
    assert_eq!(answer.created, []);
    assert_eq!(
        edges(&engine),
        [(
            1,
            vec![(7, 3, 4), (8, 4, 5), (9, 5, 6), (10, 6, 3), (17, 13, 14)]
        )]
    );
    assert!(engine.save().unwrap().contains(r#"{"edge":10,"overhang":"#));
    reloads(&engine);
}
