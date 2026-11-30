//! Move on modules (ADR 31): one module, a group or a whole field, in its face's plane, snapped
//! 2 cm off the nearest module and in line with it as Lay row's first module is, in one step;
//! refused where one would not fit.
//!
//! On face 11 a plan step of 1 m along x is 1 m across the sheet; one of 1 m along −z is √2 m up.

use serde_json::json;

use super::lay_row::{tap, typed};
use super::openings::{apply, read, refused};
use super::roof_chimneys::{chimney, micro};
use crate::{Code, Engine, Id};

fn moved(ids: &[u64], offset: [f64; 2]) -> serde_json::Value {
    json!({"op": "move", "ids": ids, "offset": offset})
}

fn at(engine: &Engine, id: u64) -> serde_json::Value {
    micro(&read(engine, id)["at"])
}

/// The typed Satteldach with module 15 tapped at x 5, z 6.5, its lower left at [4.73, 1.95], and
/// 16 at x 8, at [7.73, 1.95]: field 14.
fn two() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();
    apply(&mut engine, &tap(11, [8.0, 6.5])).unwrap();

    engine
}

#[test]
fn a_module_moves_in_its_faces_plane_on_whole_centimetres_keeping_its_id() {
    let mut engine = two();
    let answer = apply(&mut engine, &moved(&[15], [-1.004, -0.5])).unwrap();

    assert!(answer.created.is_empty() && answer.deleted.is_empty());
    // Up the slope by 0.5 √2 = 0.7071 m.
    assert_eq!(at(&engine, 15), json!([3.73, 2.66]));
    assert_eq!(read(&engine, 15)["orientation"], json!("portrait"));
    assert_eq!(at(&engine, 16), json!([7.73, 1.95]));
}

#[test]
fn a_module_moved_near_another_snaps_2_cm_off_it_and_in_line_with_it() {
    let mut engine = two();

    // Its right side would come to 7.70, 3 cm short of 16's left side, a little lower.
    apply(&mut engine, &moved(&[15], [1.836, 0.05])).unwrap();

    assert_eq!(at(&engine, 15), json!([6.576, 1.95]));
}

#[test]
fn a_group_or_a_field_moves_as_one_keeping_its_modules_apart_in_one_step() {
    let mut engine = two();

    apply(&mut engine, &moved(&[15, 16], [-2.0, 0.0])).unwrap();

    assert_eq!(
        [at(&engine, 15), at(&engine, 16)],
        [json!([2.73, 1.95]), json!([5.73, 1.95])]
    );

    apply(&mut engine, &moved(&[14], [0.0, -1.0])).unwrap();

    // Up 1.414214 m, snapped as the field's first module is: the group keeps its spacing.
    assert_eq!(
        [at(&engine, 15), at(&engine, 16)],
        [json!([2.73, 3.36]), json!([5.73, 3.36])]
    );

    engine.undo().unwrap();

    assert_eq!(at(&engine, 16), json!([5.73, 1.95]));
}

#[test]
fn a_move_that_would_not_fit_is_refused_naming_the_module_and_what_is_in_its_way() {
    let mut engine = two();

    assert_eq!(
        apply(&mut engine, &moved(&[15], [2.5, 0.0])),
        refused(Code::OverlappingModule, &[15, 16])
    );
    assert_eq!(
        apply(&mut engine, &moved(&[16], [1.5, 0.0])),
        refused(Code::CrossedSetback, &[16, 11])
    );

    apply(&mut engine, &chimney(11, [5.0, 5.0], &json!({}))).unwrap();

    assert_eq!(
        apply(&mut engine, &moved(&[15], [0.0, -1.0])),
        refused(Code::OverlappingRoofItem, &[15, 17])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [15], "offset": [0.1, 0.0], "up": 1.0})
        ),
        refused(Code::WrongKind, &[15])
    );
    assert_eq!(
        apply(&mut engine, &moved(&[15, 1], [0.1, 0.0])),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(read(&engine, 15)["field"], json!(Id(14).0));
}
