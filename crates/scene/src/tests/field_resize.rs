//! Resize on a module field (ADR 34): a side of the field's extent pulled out fills what it
//! gains in the field's rows and columns; pulled in, it deletes the modules no longer wholly
//! inside. Every module that stays keeps its id, place and orientation.
//!
//! Field 14 holds a row of three, 15 to 17, from [1.73, 1.95] across, each 1.134 m by 1.757 m
//! and 2 cm apart: its extent runs across from 1.73 to 5.172 and up from 1.95 to 3.707.

use serde_json::{Value, json};

use super::lay_row::{row, typed};
use super::openings::{apply, read, refused};
use super::roof_chimneys::micro;
use crate::{Code, Engine, Id};

fn three() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();

    engine
}

fn pulled(side: &str, value: f64) -> Value {
    json!({"op": "resize", "handle": "field", "id": 14, "side": side, "value": value})
}

fn places(engine: &Engine) -> Vec<(u64, Value)> {
    let elements = engine.elements();
    let modules = elements
        .iter()
        .filter(|element| element.field == Some(Id(14)));

    modules
        .map(|element| (element.id.0, micro(&read(engine, element.id.0)["at"])))
        .collect()
}

#[test]
fn a_side_pulled_out_fills_what_it_gains_in_the_fields_rows_and_columns() {
    let mut engine = three();
    let answer = apply(&mut engine, &pulled("right", 2.4)).unwrap();

    assert_eq!(answer.created, [Id(18), Id(19)]);
    assert_eq!(
        places(&engine)[3..],
        [(18, json!([5.192, 1.95])), (19, json!([6.346, 1.95]))]
    );

    apply(&mut engine, &pulled("top", 1.8)).unwrap();

    // A row above all five.
    assert_eq!(places(&engine).len(), 10);
    assert_eq!(places(&engine)[5], (20, json!([1.73, 3.727])));
}

#[test]
fn a_side_pulled_in_deletes_the_modules_no_longer_wholly_inside_and_keeps_the_others() {
    let mut engine = three();
    let before = places(&engine);
    let answer = apply(&mut engine, &pulled("right", -1.1)).unwrap();

    assert_eq!(answer.deleted, [Id(17)]);
    assert_eq!(places(&engine), before[..2]);

    // Pulled in past its last module, the field goes with it.
    apply(&mut engine, &pulled("left", -3.0)).unwrap();

    assert!(engine.elements().iter().all(|element| element.id != Id(14)));
}

#[test]
fn a_side_pulled_over_a_roof_chimney_fills_round_it_and_a_side_that_is_none_is_refused() {
    let mut engine = three();

    // A chimney about [6.0, 2.83] on the sheet, where the first column gained would lie.
    apply(
        &mut engine,
        &super::roof_chimneys::chimney(11, [5.7, 6.5], &json!({})),
    )
    .unwrap();
    apply(&mut engine, &pulled("right", 2.4)).unwrap();

    assert_eq!(places(&engine).len(), 4);
    assert!(
        places(&engine)
            .iter()
            .all(|(id, _)| read(&engine, *id)["needsNewPlace"] == json!(false))
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "resize", "handle": "field", "id": 15, "side": "top", "value": 1.0})
        ),
        refused(Code::WrongKind, &[15])
    );
}
