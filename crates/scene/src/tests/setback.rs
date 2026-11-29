//! A roof face's setback (ADR 35): its own value, 0.3 m until `set` changes it, kept with the
//! face and not with its modules.

use std::f64::consts::SQRT_2;

use serde_json::json;

use super::lay_row::{tap, typed};
use super::openings::{apply, read, refused};
use crate::Code;

fn setback(face: u64, value: &serde_json::Value) -> serde_json::Value {
    json!({"op": "set", "ids": [face], "property": "setback", "value": value})
}

#[test]
fn a_face_reads_the_usual_setback_until_one_is_set_and_cleared_again() {
    let mut engine = typed();

    assert_eq!(read(&engine, 11)["setback"], 0.3);

    apply(&mut engine, &setback(11, &json!(0.5))).unwrap();

    assert_eq!(read(&engine, 11)["setback"], 0.5);
    assert_eq!(read(&engine, 12)["setback"], 0.3);
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""faceNotes":[{"face":11,"setback":0.5}]"#)
    );
    super::reloads(&engine);

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [11], "property": "setback"}),
    )
    .unwrap();

    assert_eq!(read(&engine, 11)["setback"], 0.3);
    assert!(!engine.save().unwrap().contains("faceNotes"));
}

#[test]
fn lay_row_keeps_the_setback_set() {
    let mut engine = typed();
    // The module's lower edge 0.4 m up the roof from the eave.
    let low = tap(11, [5.0, 8.5 - (0.4 + 0.8785) / SQRT_2]);

    apply(&mut engine, &setback(11, &json!(0.5))).unwrap();

    assert_eq!(
        apply(&mut engine, &low),
        refused(Code::CrossedSetback, &[15, 11])
    );

    apply(&mut engine, &setback(11, &json!(0.4))).unwrap();
    apply(&mut engine, &low).unwrap();
}

#[test]
fn a_setback_under_zero_or_on_no_face_is_refused() {
    let mut engine = typed();

    assert_eq!(
        apply(&mut engine, &setback(11, &json!(-0.1))),
        refused(Code::InvalidNumber, &[11])
    );
    assert_eq!(
        apply(&mut engine, &setback(2, &json!(0.5))),
        refused(Code::WrongKind, &[2])
    );
}

#[test]
fn a_document_with_a_setback_under_zero_is_not_read() {
    let mut engine = typed();

    apply(&mut engine, &setback(11, &json!(0.5))).unwrap();

    let saved = engine
        .save()
        .unwrap()
        .replace(r#""setback":0.5"#, r#""setback":-0.5"#);

    assert_eq!(
        crate::Engine::default().load(&saved).unwrap_err(),
        crate::Refusal {
            code: Code::InvalidNumber,
            ids: vec![crate::Id(11)]
        }
    );
}
