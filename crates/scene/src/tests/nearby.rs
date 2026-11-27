use super::draw_rectangle::beside;
use super::r#move::{drawn, moved};
use super::standing::dormer;
use crate::{
    Code, DrawLine, Engine, Id, MovePoint, NearEdge, NearPoint, Nearby, Operation, Reach, Refusal,
    Standing,
};

fn reach(place: [f64; 2], level: Standing, radius: f64) -> Reach {
    Reach {
        place,
        level,
        radius,
    }
}

fn near(engine: &Engine, place: [f64; 2], level: Standing, radius: f64) -> Nearby {
    engine.nearby(&reach(place, level, radius)).unwrap()
}

/// The ids answered, points then edges.
fn ids(nearby: &Nearby) -> (Vec<u64>, Vec<u64>) {
    (
        nearby.points.iter().map(|point| point.id.0).collect(),
        nearby.edges.iter().map(|edge| edge.id.0).collect(),
    )
}

#[test]
fn a_place_answers_the_points_and_edges_within_reach_nearest_first() {
    // By the south-west corner (0, 0): the south wall's edge 0.2 m away, the west wall's 0.5 m.
    assert_eq!(
        near(&drawn(), [0.5, -0.2], Standing::Ground, 1.0),
        Nearby {
            points: vec![NearPoint {
                id: Id(5),
                x: 0.0,
                z: 0.0
            }],
            edges: vec![
                NearEdge {
                    id: Id(9),
                    ends: [[0.0, 0.0], [4.0, 0.0]]
                },
                NearEdge {
                    id: Id(8),
                    ends: [[0.0, -3.0], [0.0, 0.0]]
                },
            ],
        }
    );
    assert_eq!(
        ids(&near(&drawn(), [0.5, -0.2], Standing::Ground, 0.3)),
        (vec![], vec![9])
    );
}

#[test]
fn a_level_answers_what_stands_there_and_every_drawing() {
    let mut engine = dormer();

    // A free line of a drawing across the dormer's front corner (4, 7).
    engine
        .apply(&Operation::DrawLine(DrawLine {
            points: vec![[3.0, 7.5], [5.0, 7.5]],
        }))
        .unwrap();

    let at = |level: Standing| ids(&near(&engine, [4.0, 7.0], level, 1.0));

    // On the face the dormer's front corner, its west and front edges; on the ground the
    // house's south wall, 1 m off; on both the drawing's line, 0.5 m off.
    assert_eq!(at(Standing::Face(Id(11))), (vec![14], vec![17, 18, 25]));
    assert_eq!(at(Standing::Ground), (vec![], vec![25, 8]));
    assert_eq!(at(Standing::Height(9.0)), (vec![], vec![25]));
}

#[test]
fn a_place_or_a_radius_that_is_no_number_or_under_zero_is_refused() {
    let refused = |reach: Reach| drawn().nearby(&reach).map_err(|refusal| refusal.code);

    assert_eq!(
        refused(reach([0.0, 0.0], Standing::Ground, -1.0)),
        Err(Code::InvalidNumber)
    );
    assert_eq!(
        refused(reach([f64::NAN, 0.0], Standing::Ground, 1.0)),
        Err(Code::InvalidNumber)
    );
    assert_eq!(
        refused(reach([0.0, 0.0], Standing::Height(f64::INFINITY), 1.0)),
        Err(Code::InvalidNumber)
    );
}

#[test]
fn during_a_drag_what_it_moves_and_is_made_of_is_left_out() {
    let mut engine = drawn();

    engine.apply(&beside(5.0)).unwrap();

    // Between the two buildings, by the first's east wall and the second's west wall.
    let between = |engine: &Engine| ids(&near(engine, [4.5, -1.5], Standing::Ground, 1.0));

    assert_eq!(between(&engine), (vec![], vec![10, 19]));

    // Not moved yet, the first building is the drag's.
    engine.begin(&moved(&[1], [0.0, 0.0])).unwrap();
    assert_eq!(between(&engine), (vec![], vec![19]));
    engine.cancel().unwrap();

    // A moved corner takes its two edges along, the east wall's 0.5 m off among them; the
    // north-east corner and the north wall stay.
    engine
        .begin(&Operation::MovePoint(MovePoint {
            point: Id(6),
            to: [4.5, 0.5],
        }))
        .unwrap();
    assert_eq!(
        ids(&near(&engine, [4.0, -2.5], Standing::Ground, 0.6)),
        (vec![3], vec![7])
    );
    assert!(engine.read(&[Id(1)]).is_err() && engine.save().is_err());
    assert!(engine.rectangle(&[Id(1)]).is_err());
}

#[test]
fn a_level_on_no_roof_face_is_refused() {
    let refused = |level: Standing| drawn().nearby(&reach([0.0, 0.0], level, 1.0)).unwrap_err();

    assert_eq!(
        refused(Standing::Face(Id(99))),
        Refusal {
            code: Code::UnknownId,
            ids: vec![Id(99)]
        }
    );
    assert_eq!(
        refused(Standing::Face(Id(5))),
        Refusal {
            code: Code::WrongKind,
            ids: vec![Id(5)]
        }
    );
}
