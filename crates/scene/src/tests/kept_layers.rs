//! The kept layers across sessions (ADR 37, #999): the shading table and each unit's year, as the
//! browser stores them, handed to a fresh engine on the same scene answer its year with nothing
//! computed afresh, and to the bytes of a run with nothing kept.

use serde_json::json;

use super::openings::apply;
use super::profile_plant::profile_plant;
use super::year_run::{bytes, clear, run, year};
use crate::{Engine, YearRun};

/// 00:00 UTC on 2026-06-20.
const JUNE: i64 = 1_781_913_600;

/// Three June days at the hour.
fn june() -> YearRun {
    run(clear(JUNE, 3600, 3 * 24), &json!({"soiling": 2.0}))
}

/// A fresh engine on `engine`'s scene.
fn loaded(engine: &Engine) -> Engine {
    let mut fresh = Engine::default();
    fresh.load(&engine.save().unwrap()).unwrap();
    fresh
}

#[test]
fn a_fresh_engine_handed_the_kept_layers_computes_nothing_afresh_and_answers_the_same_bytes() {
    let mut first = profile_plant();
    let answered = year(&mut first, &june());
    assert!(!answered.ran.inputs.is_empty() && !answered.ran.traced.is_empty());

    let mut second = loaded(&first);
    assert!(second.keep(&first.kept_table(), &first.kept_years()));
    let again = year(&mut second, &june());

    assert_eq!(again.ran, crate::results::RecomputedIds::default());
    assert!(!again.traced);
    assert_eq!(bytes(&again), bytes(&answered));
}

#[test]
fn a_table_traced_for_another_scene_is_not_taken_and_the_run_traces_its_own() {
    let mut first = profile_plant();
    year(&mut first, &june());
    let mut second = loaded(&first);
    apply(
        &mut second,
        &json!({"op": "move", "ids": [18], "offset": [0.4, 0.0]}),
    )
    .unwrap();

    assert!(!second.keep(&first.kept_table(), &first.kept_years()));
    let again = year(&mut second, &june());

    assert!(again.traced);
    assert_eq!(bytes(&again), bytes(&year(&mut loaded(&second), &june())));
}

#[test]
fn bytes_that_are_no_kept_layers_are_refused() {
    let mut engine = profile_plant();

    assert!(!engine.keep(b"no table", b"no years"));
    assert!(!engine.keep(&[], &[]));
}
