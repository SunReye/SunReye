//! A rack field's recipe and life (ADR 35 *Racks*, #988): set, back to back, moved, turned and
//! sized, a module left out and brought back, and what the roof does to it. The Flachdach and
//! the usual rack of `racks`: rack 13 about x 5, z 4 holding modules 14 to 21, two rows of four.

use serde_json::{Value, json};

use super::openings::{apply, read};
use super::racks::{flat, rack, refused};
use crate::{Code, Engine, Id};

/// The Flachdach with the usual rack field, 13, about x 5, z 4.
fn racked() -> Engine {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    engine
}

/// The rack field's modules by row and column, as read.
fn grid(engine: &Engine) -> Value {
    read(engine, 13)["modules"].clone()
}

#[test]
fn a_racked_module_deleted_is_a_left_out_place_kept_across_resize_and_brought_back_by_set() {
    let mut engine = racked();
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(answer.deleted, vec![Id(15)]);
    assert_eq!(grid(&engine), json!([[14, null, 16, 17], [18, 19, 20, 21]]));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""modules":[[14,null,16,17],[18,19,20,21]]"#)
    );

    // A column wider: the left-out place stays out, the new column takes 22 and 23.
    let wider = json!({"op": "resize", "id": 13, "handle": "width", "value": 5.8});

    apply(&mut engine, &wider).unwrap();
    assert_eq!(
        grid(&engine),
        json!([[14, null, 16, 17, 22], [18, 19, 20, 21, 23]])
    );

    let back = json!({"op": "set", "ids": [13], "property": "leftOut", "value": null});
    let answer = apply(&mut engine, &back).unwrap();

    assert_eq!(answer.created, vec![Id(24)]);
    assert_eq!(
        grid(&engine),
        json!([[14, 24, 16, 17, 22], [18, 19, 20, 21, 23]])
    );

    let out = json!({"op": "set", "ids": [13], "property": "leftOut", "value": [[1, 0], [0, 4]]});
    let answer = apply(&mut engine, &out).unwrap();

    assert_eq!(answer.deleted, vec![Id(18), Id(22)]);
    assert_eq!(
        grid(&engine),
        json!([[14, 24, 16, 17, null], [null, 19, 20, 21, 23]])
    );
    assert_eq!(
        refused(
            &mut engine,
            &json!({"op": "set", "ids": [13], "property": "leftOut", "value": [[2, 0]]})
        ),
        (Code::InvalidNumber, vec![Id(13)])
    );
}
