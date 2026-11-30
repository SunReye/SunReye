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

/// Whether the plan position `at` lies under one of `triangles`, seen from above.
fn shaded(triangles: &[[[f64; 3]; 3]], [x, z]: [f64; 2]) -> bool {
    triangles.iter().any(|&[a, b, c]| {
        let side =
            |p: [f64; 3], q: [f64; 3]| (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]);
        let sides = [side(a, b), side(b, c), side(c, a)];

        sides.iter().all(|&s| s >= 0.0) || sides.iter().all(|&s| s <= 0.0)
    })
}

#[test]
fn the_roof_kept_free_is_the_setback_round_the_outline_and_under_roof_items() {
    let mut engine = typed();

    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "roofChimney"}, "place": {"part": 2, "face": 11, "centre": [3.0, 6.5]}}),
    )
    .unwrap();

    let kept = engine.kept_free(crate::Id(11)).unwrap();
    // 0.3 m on the roof up the 45° slope is 0.21 m seen from above.
    let inside = 0.3 / SQRT_2;

    assert!(shaded(&kept, [5.0, 8.5 - inside + 0.01]));
    assert!(!shaded(&kept, [5.0, 8.5 - inside - 0.01]));
    assert!(shaded(&kept, [10.3 - 0.29, 6.0]));
    assert!(!shaded(&kept, [10.3 - 0.31, 6.0]));
    assert!(shaded(&kept, [3.0, 6.5]));
    assert!(!shaded(&kept, [5.0, 6.5]));
    // Every corner on the roof, 1 cm over it.
    assert!(
        kept.iter()
            .flatten()
            .all(|&[_, y, z]| (y - (11.0 - z) - 0.01).abs() < 1e-9)
    );

    assert_eq!(
        engine.kept_free(crate::Id(2)),
        Err(crate::Refusal {
            code: Code::WrongKind,
            ids: vec![crate::Id(2)]
        })
    );
}
