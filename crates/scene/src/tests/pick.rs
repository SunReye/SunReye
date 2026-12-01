use super::draw_rectangle::beside;
use super::r#move::{drawn, moved};
use super::place_dormer::dormer as on_face;
use super::placed;
use super::standing::{dormer, standing};
use crate::{Code, Engine, Hit, Id, Operation, Ray, ReadyDormer, ReadyRoof, Struck, WallSpot};

/// A ray from `origin` along `direction`.
pub(super) const fn ray(origin: [f64; 3], direction: [f64; 3]) -> Ray {
    Ray { origin, direction }
}

/// Straight down onto the plan position `x`, `z`.
pub(super) const fn down(x: f64, z: f64) -> Ray {
    ray([x, 10.0, z], [0.0, -1.0, 0.0])
}

fn picked(engine: &Engine, ray: &Ray) -> Option<Hit> {
    engine.pick(ray).unwrap()
}

#[test]
fn a_ray_answers_the_roof_face_it_strikes_and_where() {
    // The flat roof of the rectangle, 2.5 m up.
    assert_eq!(
        picked(&drawn(), &down(2.0, -1.5)),
        Some(Hit {
            id: Id(11),
            kind: Struck::Face,
            building: Id(1),
            part: Id(2),
            at: [2.0, 2.5, -1.5],
            wall_spot: None,
            field: None,
            side: None,
            optimizer: None,
            micro_inverter: None,
            ac_circuit: None,
        })
    );
}

#[test]
fn a_ray_on_a_wall_answers_the_wall_spot() {
    // The south wall runs east along z = 0 from the south-west corner, (0, 0).
    assert_eq!(
        picked(&drawn(), &ray([1.0, 1.0, 10.0], [0.0, 0.0, -2.0])),
        Some(Hit {
            id: Id(9),
            kind: Struck::Wall,
            building: Id(1),
            part: Id(2),
            at: [1.0, 1.0, 0.0],
            wall_spot: Some(WallSpot {
                part: Id(2),
                wall: Id(9),
                along: 1.0,
                height: 1.0,
            }),
            field: None,
            side: None,
            optimizer: None,
            micro_inverter: None,
            ac_circuit: None,
        })
    );
}

#[test]
fn a_wall_spots_height_is_above_what_its_part_stands_on() {
    let mut raised = Engine::default();

    raised
        .load(&standing(&drawn().save().unwrap(), 2, r#"{"height":2.5}"#))
        .unwrap();

    let hit = picked(&raised, &ray([1.0, 3.0, 10.0], [0.0, 0.0, -1.0])).unwrap();

    assert_eq!(hit.wall_spot.map(|spot| spot.height), Some(0.5));

    // On a face: the dormer's front wall stands from 4 m up.
    let hit = picked(&dormer(), &ray([5.5, 4.25, 20.0], [0.0, 0.0, -1.0])).unwrap();

    assert_eq!(
        hit.wall_spot,
        Some(WallSpot {
            part: Id(21),
            wall: Id(18),
            along: 1.5,
            height: 0.25,
        })
    );
}

#[test]
fn what_lies_in_front_blocks() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();

    // From the east the second building's east wall, from the west the first's west wall.
    let east = picked(&engine, &ray([20.0, 1.0, -1.5], [-1.0, 0.0, 0.0])).unwrap();
    let west = picked(&engine, &ray([-20.0, 1.0, -1.5], [1.0, 0.0, 0.0])).unwrap();

    assert_eq!((east.id, east.building), (Id(21), Id(12)));
    assert_eq!((west.id, west.building), (Id(8), Id(1)));

    // From above and to the south, the overhang 0.2 m out before the wall under it.
    let slanted = picked(&engine, &ray([1.0, 3.0, 0.7], [0.0, -1.0, -1.0])).unwrap();

    assert_eq!((slanted.id, slanted.kind), (Id(11), Struck::Face));
}

#[test]
fn of_faces_struck_equally_near_the_first_is_answered() {
    // Straight down onto the ridge, 4 m north of the south eave: both faces meet there.
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let ridge = picked(&engine, &down(5.0, 4.0)).unwrap();

    assert_eq!((ridge.id, ridge.at), (Id(11), [5.0, 7.0, 4.0]));
}

#[test]
fn a_ray_that_strikes_nothing_answers_none() {
    assert_eq!(
        picked(&drawn(), &ray([2.0, 10.0, -1.5], [0.0, 1.0, 0.0])),
        None
    );
    assert_eq!(picked(&drawn(), &down(20.0, -1.5)), None);
}

#[test]
fn a_ray_without_a_direction_or_with_a_number_that_is_not_finite_is_refused() {
    let refused = |ray: Ray| drawn().pick(&ray).map_err(|refusal| refusal.code);

    assert_eq!(refused(ray([0.0; 3], [0.0; 3])), Err(Code::InvalidNumber));
    assert_eq!(refused(down(f64::NAN, 0.0)), Err(Code::InvalidNumber));
    assert_eq!(
        refused(ray([0.0; 3], [f64::INFINITY, 0.0, 0.0])),
        Err(Code::InvalidNumber)
    );
}

#[test]
fn during_a_drag_a_ray_passes_through_what_the_drag_moves() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();
    engine.begin(&moved(&[1], [0.0, 0.0])).unwrap();

    // Not moved yet, and still the drag's.
    assert_eq!(picked(&engine, &down(2.0, -1.5)), None);
    assert_eq!(
        picked(&engine, &down(12.0, -1.5)).map(|hit| hit.id),
        Some(Id(22))
    );

    // As last previewed: the first building gone from its place, the second still struck.
    engine.preview(&moved(&[1], [0.0, 5.0])).unwrap();

    assert_eq!(picked(&engine, &down(2.0, 3.5)), None);
    assert_eq!(
        picked(&engine, &ray([20.0, 1.0, -1.5], [-1.0, 0.0, 0.0])).map(|hit| hit.id),
        Some(Id(21))
    );
}

#[test]
fn a_preview_of_other_ids_leaves_those_out() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();
    engine.begin(&moved(&[1], [0.0, 0.0])).unwrap();
    engine.preview(&moved(&[12], [0.0, 0.0])).unwrap();

    assert_eq!(
        picked(&engine, &down(2.0, -1.5)).map(|hit| hit.id),
        Some(Id(11))
    );
    assert_eq!(picked(&engine, &down(12.0, -1.5)), None);
}

#[test]
fn picking_edits_nothing_and_is_no_step() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();

    let saved = engine.save().unwrap();

    engine.undo().unwrap();
    picked(&engine, &down(2.0, -1.5));
    engine.redo().unwrap();
    assert_eq!(engine.save().unwrap(), saved);

    engine.begin(&moved(&[1], [0.0, 5.0])).unwrap();
    picked(&engine, &down(2.0, -1.5));
    engine.cancel().unwrap();
    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn during_a_drag_the_face_a_dormer_is_placed_or_moved_on_is_still_struck() {
    let mut engine = placed(ReadyRoof::Satteldach).0;

    // Beside the dormer, on the south face it stands on.
    engine
        .begin(&Operation::PlaceDormer(on_face(
            ReadyDormer::Schleppgaube,
            None,
        )))
        .unwrap();
    assert_eq!(
        picked(&engine, &down(8.0, 6.0)).map(|hit| hit.id),
        Some(Id(11))
    );

    let mut engine = dormer();

    engine.begin(&moved(&[21], [1.0, 0.0])).unwrap();
    assert_eq!(
        picked(&engine, &down(2.0, 6.0)).map(|hit| hit.id),
        Some(Id(11))
    );
}
