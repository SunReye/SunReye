use super::drag::counted;
use crate::{Answer, Code, Derived, DrawLine, Engine, Id, Operation, Refusal};

/// Draws one chain of lines from click to click.
pub fn draw(engine: &mut Engine, points: &[[f64; 2]]) -> Result<Answer, Refusal> {
    engine.apply(&Operation::DrawLine(DrawLine {
        points: points.to_vec(),
    }))
}

/// The lengths of the edges an answer touched, by id.
fn lengths(answer: &Answer) -> Vec<(u64, f64)> {
    let lengths = answer
        .changed
        .derived
        .iter()
        .filter_map(|(id, value)| match value {
            Derived::Edge { length, .. } => Some((id.0, *length)),
            // A line's ends are read with it.
            Derived::Point { .. } => None,
            Derived::Part { .. }
            | Derived::Face { .. }
            | Derived::WallItem { .. }
            | Derived::Opening { .. }
            | Derived::Balcony { .. }
            | Derived::Equipment { .. }
            | Derived::GroundEquipment { .. }
            | Derived::RoofItem { .. }
            | Derived::RoofChimney { .. }
            | Derived::RoofWindow { .. }
            | Derived::ExistingPv { .. }
            | Derived::Obstacle { .. }
            | Derived::GroundSurface { .. }
            | Derived::CarPlace { .. }
            | Derived::ModuleType { .. }
            | Derived::OptimizerType { .. }
            | Derived::Optimizer { .. }
            | Derived::MicroInverterType { .. }
            | Derived::MicroInverter { .. }
            | Derived::AcCircuit { .. }
            | Derived::PvString { .. }
            | Derived::ModuleField { .. }
            | Derived::RackField { .. }
            | Derived::Module { .. }
            | Derived::Fence { .. } => panic!("{id:?} is no edge"),
        });

    lengths.collect()
}

#[test]
fn a_line_is_a_new_building_of_two_points_and_the_edge_joining_them() {
    let mut engine = Engine::default();
    let answer = draw(&mut engine, &[[0.0, 0.0], [3.0, 4.0]]).unwrap();

    assert_eq!(answer.created, [1, 2, 3, 4].map(Id));
    assert_eq!(lengths(&answer), [(3, 5.0)]);
    assert!(answer.changed.meshes.is_empty());
    assert_eq!(
        engine.save().unwrap(),
        concat!(
            r#"{"version":1,"nextId":5,"scene":{"buildings":[{"id":4,"points":["#,
            r#"{"id":1,"x":0.0,"z":0.0},{"id":2,"x":3.0,"z":4.0}],"#,
            r#""edges":[{"id":3,"from":1,"to":2}],"parts":[]}]}}"#
        )
    );
}

/// The saved scene's points as id, x and z, and its edges as id, from and to, building by
/// building.
type Drawn = Vec<(u64, Vec<(u64, f64, f64)>, Vec<(u64, u64, u64)>)>;

pub fn drawn(engine: &Engine) -> Drawn {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let number = |value: &serde_json::Value| value.as_u64().unwrap();
    let buildings = saved["scene"]["buildings"].as_array().unwrap().iter();

    buildings
        .map(|building| {
            let points = building["points"].as_array().unwrap().iter();
            let edges = building["edges"].as_array().unwrap().iter();

            (
                number(&building["id"]),
                points
                    .map(|point| {
                        (
                            number(&point["id"]),
                            point["x"].as_f64().unwrap(),
                            point["z"].as_f64().unwrap(),
                        )
                    })
                    .collect(),
                edges
                    .map(|edge| {
                        (
                            number(&edge["id"]),
                            number(&edge["from"]),
                            number(&edge["to"]),
                        )
                    })
                    .collect(),
            )
        })
        .collect()
}

#[test]
fn a_chain_of_clicks_is_a_line_from_each_to_the_next() {
    let mut engine = Engine::default();
    let answer = draw(&mut engine, &[[0.0, 0.0], [4.0, 0.0], [4.0, 3.0]]).unwrap();

    assert_eq!(lengths(&answer), [(4, 4.0), (5, 3.0)]);
    assert_eq!(
        drawn(&engine),
        [(
            6,
            vec![(1, 0.0, 0.0), (2, 4.0, 0.0), (3, 4.0, 3.0)],
            vec![(4, 1, 2), (5, 2, 3)]
        )]
    );
}

#[test]
fn a_click_on_a_point_already_drawn_joins_it_in_its_building() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [4.0, 0.0]]).unwrap();

    let answer = draw(&mut engine, &[[4.0, 0.0], [4.0, 3.0], [0.0, 0.0]]).unwrap();

    // One new point, two new edges, no new building.
    assert_eq!(answer.created, [5, 6, 7].map(Id));
    assert_eq!(
        drawn(&engine),
        [(
            4,
            vec![(1, 0.0, 0.0), (2, 4.0, 0.0), (5, 4.0, 3.0)],
            vec![(3, 1, 2), (6, 2, 5), (7, 5, 1)]
        )]
    );
}

#[test]
fn a_line_touching_no_drawing_is_a_building_of_its_own() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [4.0, 0.0]]).unwrap();
    draw(&mut engine, &[[0.0, 5.0], [4.0, 5.0]]).unwrap();

    assert_eq!(
        drawn(&engine)
            .iter()
            .map(|building| building.0)
            .collect::<Vec<_>>(),
        [4, 8]
    );
}

#[test]
fn a_line_crossing_another_where_no_click_was_splits_both_with_one_new_point() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 2.0], [10.0, 2.0]]).unwrap();

    let answer = draw(&mut engine, &[[4.0, 0.0], [4.0, 5.0]]).unwrap();

    // The crossing is point 7; the first line's start piece keeps its id 3, and no line is
    // added beyond the pieces: 8 is its end piece, 9 and 10 the new line's.
    assert_eq!(answer.created, [5, 6, 7, 8, 9, 10].map(Id));
    assert_eq!(lengths(&answer), [(3, 4.0), (8, 6.0), (9, 2.0), (10, 3.0)]);
    assert_eq!(
        drawn(&engine),
        [(
            4,
            vec![
                (1, 0.0, 2.0),
                (2, 10.0, 2.0),
                (5, 4.0, 0.0),
                (6, 4.0, 5.0),
                (7, 4.0, 2.0)
            ],
            vec![(3, 1, 7), (8, 7, 2), (9, 5, 7), (10, 7, 6)]
        )]
    );
}

#[test]
fn a_line_crossing_a_slanted_one_meets_it_where_they_cross() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [6.0, 8.0]]).unwrap();

    let answer = draw(&mut engine, &[[0.0, 4.0], [6.0, 4.0]]).unwrap();

    assert_eq!(lengths(&answer), [(3, 5.0), (8, 5.0), (9, 3.0), (10, 3.0)]);
    assert!(drawn(&engine)[0].1.contains(&(7, 3.0, 4.0)));
}

#[test]
fn a_line_ending_on_another_splits_that_one_at_its_end() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [10.0, 0.0]]).unwrap();

    let answer = draw(&mut engine, &[[4.0, 3.0], [4.0, 0.0]]).unwrap();

    assert_eq!(answer.created, [5, 6, 7, 8].map(Id));
    assert_eq!(drawn(&engine)[0].2, [(3, 1, 6), (7, 6, 2), (8, 5, 6)]);
}

#[test]
fn a_line_passing_over_a_point_already_drawn_is_split_there() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[4.0, 0.0], [4.0, 3.0]]).unwrap();

    let answer = draw(&mut engine, &[[0.0, 0.0], [10.0, 0.0]]).unwrap();

    assert_eq!(lengths(&answer), [(7, 4.0), (8, 6.0)]);
    assert_eq!(drawn(&engine)[0].2, [(3, 1, 2), (7, 5, 1), (8, 1, 6)]);
}

#[test]
fn a_line_drawn_on_top_of_another_adds_nothing() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [10.0, 0.0]]).unwrap();

    let before = drawn(&engine);
    let answer = draw(&mut engine, &[[10.0, 0.0], [0.0, 0.0]]).unwrap();

    assert_eq!((answer.created, answer.deleted), (vec![], vec![]));
    assert_eq!(drawn(&engine), before);
}

#[test]
fn two_lines_partly_on_top_of_each_other_are_one_run_of_pieces() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [6.0, 0.0]]).unwrap();

    // From inside the first line to past its end.
    let answer = draw(&mut engine, &[[4.0, 0.0], [10.0, 0.0]]).unwrap();

    assert_eq!(lengths(&answer), [(3, 4.0), (7, 2.0), (8, 4.0)]);
    assert_eq!(drawn(&engine)[0].2, [(3, 1, 5), (7, 5, 2), (8, 2, 6)]);
}

#[test]
fn a_line_inside_another_splits_it_and_adds_no_line() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [10.0, 0.0]]).unwrap();
    draw(&mut engine, &[[7.0, 0.0], [3.0, 0.0]]).unwrap();

    assert_eq!(drawn(&engine)[0].2, [(3, 1, 6), (7, 6, 5), (8, 5, 2)]);
}

#[test]
fn a_chain_crossing_itself_is_split_where_it_crosses() {
    let mut engine = Engine::default();
    let answer = draw(
        &mut engine,
        &[[0.0, 0.0], [4.0, 0.0], [4.0, 4.0], [2.0, -2.0]],
    )
    .unwrap();

    // The last line crosses the first at x = 8/3.
    assert_eq!(drawn(&engine)[0].1.len(), 5);
    assert_eq!(drawn(&engine)[0].2.len(), 5);
    // Its five points and five lines.
    assert_eq!(answer.changed.derived.len(), 10);
}

#[test]
fn a_line_joining_two_drawings_makes_them_one_building_the_first() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [4.0, 0.0]]).unwrap();
    draw(&mut engine, &[[0.0, 5.0], [4.0, 5.0]]).unwrap();
    draw(&mut engine, &[[9.0, 9.0], [9.0, 8.0]]).unwrap();

    let answer = draw(&mut engine, &[[4.0, 0.0], [4.0, 5.0]]).unwrap();

    assert_eq!(
        (answer.created, answer.deleted),
        (vec![Id(13)], vec![Id(8)])
    );
    assert_eq!(
        drawn(&engine),
        [
            (
                4,
                vec![(1, 0.0, 0.0), (2, 4.0, 0.0), (5, 0.0, 5.0), (6, 4.0, 5.0)],
                vec![(3, 1, 2), (7, 5, 6), (13, 2, 6)]
            ),
            (12, vec![(9, 9.0, 9.0), (10, 9.0, 8.0)], vec![(11, 9, 10)])
        ]
    );
}

#[test]
fn a_line_crosses_only_drawings_never_a_roofed_building() {
    let mut engine = Engine::default();

    engine.apply(&super::draw_rectangle::rectangle()).unwrap();

    let before = drawn(&engine)[0].clone();
    let answer = draw(&mut engine, &[[-50.0, -50.0], [50.0, 50.0]]).unwrap();

    assert_eq!(answer.created.len(), 4);
    assert_eq!(drawn(&engine)[0], before);
}

#[test]
fn a_line_of_no_length_or_a_single_click_is_refused() {
    let mut engine = Engine::default();

    for points in [
        vec![[1.0, 1.0]],
        vec![[1.0, 1.0], [1.0, 1.0]],
        vec![[0.0, 0.0], [1.0, 1.0], [1.0, 1.0]],
        vec![[0.0, 0.0], [f64::NAN, 1.0]],
    ] {
        assert_eq!(
            draw(&mut engine, &points),
            Err(Refusal {
                code: Code::InvalidNumber,
                ids: vec![]
            })
        );
    }

    assert_eq!(drawn(&engine), []);
}

#[test]
fn a_dragged_line_keeps_its_ids_from_preview_to_preview_and_cancels_to_no_line() {
    let mut engine = Engine::default();
    let line = |to: [f64; 2]| {
        Operation::DrawLine(DrawLine {
            points: vec![[0.0, 0.0], to],
        })
    };
    let before = engine.save().unwrap();

    assert_eq!(
        engine.begin(&line([1.0, 0.0])).unwrap().created,
        [1, 2, 3, 4].map(Id)
    );

    let longer = engine.preview(&line([2.0, 0.0])).unwrap();

    assert_eq!((&longer.created, &longer.deleted), (&vec![], &vec![]));
    assert_eq!(lengths(&longer), [(3, 2.0)]);

    engine.cancel().unwrap();

    // Nothing is left but the counter, past the ids the drag showed.
    assert_eq!(counted(&engine.save().unwrap()).0, counted(&before).0);
    assert_eq!(counted(&engine.save().unwrap()).1, 5);
}

#[test]
fn a_drawing_loads_back_to_the_same_document() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 2.0], [10.0, 2.0]]).unwrap();
    draw(&mut engine, &[[4.0, 0.0], [4.0, 5.0]]).unwrap();

    let saved = engine.save().unwrap();
    let mut other = Engine::default();

    other.load(&saved).unwrap();

    assert_eq!(other.save().unwrap(), saved);
}

#[test]
fn a_click_at_a_negative_zero_is_at_zero() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [3.0, 0.0]]).unwrap();

    // It joins the point at zero, and no negative zero is stored.
    let answer = draw(&mut engine, &[[-0.0, -0.0], [-0.0, 4.0]]).unwrap();

    assert_eq!(answer.created, [5, 6].map(Id));
    assert!(!engine.save().unwrap().contains("-0.0"));
}
