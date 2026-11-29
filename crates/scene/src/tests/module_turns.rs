//! Rotate on modules (ADR 31): a quarter turn of each about its own centre, portrait to
//! landscape, refused where it does not fit. A field does not turn off its laying frame.

use serde_json::json;

use super::lay_row::{row, tap, typed};
use super::openings::{apply, read, refused};
use super::roof_chimneys::micro;
use crate::{Code, Engine};

fn rotate(ids: &[u64], angle: f64) -> serde_json::Value {
    json!({"op": "rotate", "ids": ids, "centre": [0.0, 0.0], "angle": angle})
}

/// The typed Satteldach with module 15 tapped at x 5, z 6.5 and 16 at x 8: field 14.
fn two() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();
    apply(&mut engine, &tap(11, [8.0, 6.5])).unwrap();

    engine
}

#[test]
fn a_quarter_turns_each_module_about_its_own_centre_in_one_step() {
    let mut engine = two();

    apply(&mut engine, &rotate(&[15, 16], 90.0)).unwrap();

    assert_eq!(read(&engine, 15)["orientation"], json!("landscape"));
    assert_eq!(micro(&read(&engine, 15)["at"]), json!([4.4185, 2.2615]));
    assert_eq!(micro(&read(&engine, 16)["at"]), json!([7.4185, 2.2615]));

    // A turn the other way turns them back; the ring's turn counts in whole quarters.
    apply(&mut engine, &rotate(&[15, 16], -80.0)).unwrap();

    assert_eq!(micro(&read(&engine, 15)["at"]), json!([4.73, 1.95]));
    assert_eq!(read(&engine, 16)["orientation"], json!("portrait"));

    engine.undo().unwrap();

    assert_eq!(read(&engine, 16)["orientation"], json!("landscape"));
}

#[test]
fn a_turn_that_would_not_fit_is_refused_and_a_field_or_another_kind_does_not_turn() {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();

    assert_eq!(
        apply(&mut engine, &rotate(&[16], 90.0)),
        refused(Code::OverlappingModule, &[16, 15, 17])
    );
    assert_eq!(
        apply(&mut engine, &rotate(&[14], 90.0)),
        refused(Code::WrongKind, &[14])
    );
    assert_eq!(
        apply(&mut engine, &rotate(&[15, 1], 90.0)),
        refused(Code::WrongKind, &[1])
    );
}
