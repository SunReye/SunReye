//! The read `landing` (ADR 31, #966): where a tap in Lay row would lay its module, by Lay row's
//! own snap, and why it would not fit; nothing edited, no step. The roof is `lay_row`'s.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::lay_row::{tap, typed};
use super::openings::{apply, read};
use super::placed;
use super::roof_chimneys::micro;
use crate::{Code, Engine, Id, Landing, Operation, ReadyRoof, Refusal};

fn landing(engine: &Engine, face: u64, at: [f64; 2]) -> Result<Value, Refusal> {
    let asked = Landing {
        face: Id(face),
        side: None,
        at,
        orientation: None,
    };

    engine
        .landing(&asked)
        .map(|landed| micro(&serde_json::to_value(landed).unwrap()))
}

/// What a tap at `at` lays, taken back: the new module's place as a read carries it.
fn tapped(engine: &mut Engine, at: [f64; 2]) -> Value {
    let created = apply(engine, &tap(11, at)).unwrap().created;
    let module = read(engine, created.last().unwrap().0);

    engine.undo().unwrap();

    micro(&json!({"corner": module["corner"], "across": module["across"], "up": module["up"]}))
}

#[test]
fn a_landing_is_where_a_tap_there_lays_its_module_and_edits_nothing() {
    let mut engine = typed();
    let before = engine.save().unwrap();

    let landed = landing(&engine, 11, [5.0, 6.5]);

    assert_eq!(engine.save().unwrap(), before);
    assert_eq!(landed, Ok(tapped(&mut engine, [5.0, 6.5])));

    // Beside a module laid, snapped to it as a tap is.
    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    let landed = landing(&engine, 11, [6.2, 6.4]);

    assert_eq!(landed, Ok(tapped(&mut engine, [6.2, 6.4])));
}

#[test]
fn a_landing_that_would_not_fit_says_why_and_what_is_in_its_way() {
    let mut engine = typed();
    let low = [5.0, 8.5 - (0.27 + 0.8785) / SQRT_2];

    assert_eq!(
        landing(&engine, 11, low).unwrap()["refused"],
        json!({"code": "crossed_setback", "ids": [11]})
    );

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    let over = landing(&engine, 11, [5.5, 6.5]).unwrap();

    assert_eq!(
        over["refused"],
        json!({"code": "overlapping_module", "ids": [15]})
    );
    assert!(over["corner"].is_array());
}

#[test]
fn a_landing_is_refused_during_a_drag_on_no_type_and_off_a_roof_face() {
    let mut engine = typed();
    let drag: Operation = serde_json::from_value(tap(11, [5.0, 6.5])).unwrap();

    engine.begin(&drag).unwrap();

    assert_eq!(
        landing(&engine, 11, [5.0, 6.5]),
        Err(Refusal::of(Code::DragRunning))
    );

    engine.cancel().unwrap();

    assert_eq!(
        landing(&engine, 2, [5.0, 6.5]).map_err(|refusal| refusal.code),
        Err(Code::WrongKind)
    );

    let (untyped, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        landing(&untyped, 11, [5.0, 6.5]),
        Err(Refusal::of(Code::NoModuleType))
    );
}
