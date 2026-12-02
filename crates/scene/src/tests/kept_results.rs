//! A year's results kept between runs (ADR 37, #998): after any one edit a run reruns only the
//! units whose inputs changed, and answers to the byte what a run with nothing kept answers.

use serde_json::{Value, json};

use super::obstacles::obstacle;
use super::openings::apply;
use super::profile_plant::profile_plant;
use super::year_run::{bytes, clear, run, year};
use crate::{Engine, Id, YearResults, YearRun};

/// 00:00 UTC on 2026-06-20.
const JUNE: i64 = 1_781_913_600;
const HOUR: i64 = 3600;
/// The profile's plant's one inverter, and its inputs.
const DEVICE: u32 = 8;
const BOTH: [(u32, u32); 2] = [(DEVICE, 1), (DEVICE, 2)];

/// Three June days at the hour, soiled, every string and the inverter cabled, with `more` given.
fn june(more: &Value) -> YearRun {
    let copper = json!({"length": 30.0, "crossSection": 4.0});
    let mut given = json!({
        "soiling": 2.0,
        "cables": {
            "dc": {"67": copper, "68": copper, "69": copper},
            "ac": {"8": {"length": 25.0, "crossSection": 6.0, "threePhase": true}},
        },
    });
    for (key, value) in more.as_object().into_iter().flatten() {
        given[key] = value.clone();
    }
    run(clear(JUNE, HOUR, 3 * 24), &given)
}

/// What an engine loaded from `engine`'s saved document answers, nothing kept.
fn fresh(engine: &Engine, given: &YearRun) -> YearResults {
    let mut anew = Engine::default();
    anew.load(&engine.save().unwrap()).unwrap();
    year(&mut anew, given)
}

/// The profile's plant's saved document, changed by `change`, loaded into `engine`.
fn reload(engine: &mut Engine, change: impl Fn(&mut Value)) {
    let mut document: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    change(&mut document);
    engine.load(&document.to_string()).unwrap();
}

/// One edit: what it does to the engine, the run after it, and the inputs that run must compute
/// afresh, by device and input.
struct Edit {
    name: &'static str,
    apply: fn(&mut Engine),
    given: fn() -> YearRun,
    reruns: &'static [(u32, u32)],
}

fn unchanged() -> YearRun {
    june(&json!({}))
}

const EDITS: &[Edit] = &[
    Edit {
        name: "nothing changed",
        apply: |_| {},
        given: unchanged,
        reruns: &[],
    },
    Edit {
        name: "a module of Süd 2 moved",
        apply: |engine| {
            let moved = json!({"op": "move", "ids": [49], "offset": [1.5, 0.0]});
            apply(engine, &moved).unwrap();
        },
        given: unchanged,
        reruns: &[(DEVICE, 2)],
    },
    Edit {
        name: "a module unwired from Süd 2",
        apply: |engine| {
            apply(engine, &json!({"op": "unwire", "ids": [49]})).unwrap();
        },
        given: unchanged,
        reruns: &[(DEVICE, 2)],
    },
    Edit {
        name: "the pole moved",
        apply: |engine| {
            let moved = json!({"op": "move", "ids": [18], "offset": [0.4, 0.0]});
            apply(engine, &moved).unwrap();
        },
        given: unchanged,
        reruns: &BOTH,
    },
    Edit {
        name: "a DC cable changed",
        apply: |_| {},
        given: || {
            let copper = json!({"length": 30.0, "crossSection": 4.0});
            let longer = json!({"length": 60.0, "crossSection": 4.0});
            june(&json!({"cables": {
                "dc": {"67": longer, "68": copper, "69": copper},
                "ac": {"8": {"length": 25.0, "crossSection": 6.0, "threePhase": true}},
            }}))
        },
        reruns: &[],
    },
    Edit {
        name: "a warranty given",
        apply: |_| {},
        given: || june(&json!({"warranty": {"firstYear": 98.0, "yearly": 0.5, "years": 25}})),
        reruns: &[],
    },
    Edit {
        name: "the inverter's AC rating and efficiency changed",
        apply: |engine| {
            reload(engine, |document| {
                let kind = &mut document["scene"]["inverterTypes"]["8"];
                kind["acRating"] = json!(5000.0);
                kind["efficiency"] = json!(96.0);
            });
        },
        given: unchanged,
        reruns: &[],
    },
    Edit {
        name: "the inverter's inputs' current limit changed",
        apply: |engine| {
            reload(engine, |document| {
                let kind = &mut document["scene"]["inverterTypes"]["8"];
                for input in kind["inputs"].as_array_mut().unwrap() {
                    input["maxCurrent"] = json!(9.0);
                }
            });
        },
        given: unchanged,
        reruns: &BOTH,
    },
    Edit {
        name: "soiling changed",
        apply: |_| {},
        given: || june(&json!({"soiling": 3.0})),
        reruns: &BOTH,
    },
];

#[test]
fn after_any_one_edit_the_kept_answer_is_byte_identical_to_one_with_nothing_kept() {
    for edit in EDITS {
        let mut engine = profile_plant();
        year(&mut engine, &unchanged());

        (edit.apply)(&mut engine);
        let given = (edit.given)();
        let kept = year(&mut engine, &given);

        assert_eq!(
            bytes(&kept),
            bytes(&fresh(&engine, &given)),
            "{}",
            edit.name
        );
        assert_eq!(kept.ran.inputs, edit.reruns, "{}", edit.name);
    }
}

#[test]
fn an_undone_edit_answers_as_before_it() {
    let mut engine = profile_plant();
    let before = year(&mut engine, &unchanged());
    let moved = json!({"op": "move", "ids": [49], "offset": [1.5, 0.0]});
    apply(&mut engine, &moved).unwrap();
    year(&mut engine, &unchanged());

    engine.undo().unwrap();
    let undone = year(&mut engine, &unchanged());

    assert_eq!(bytes(&undone), bytes(&before));
    assert_eq!(bytes(&undone), bytes(&fresh(&engine, &unchanged())));
}

#[test]
fn a_moved_module_retraces_itself_alone() {
    let mut engine = profile_plant();
    year(&mut engine, &unchanged());
    let moved = json!({"op": "move", "ids": [49], "offset": [1.5, 0.0]});
    apply(&mut engine, &moved).unwrap();

    let results = year(&mut engine, &unchanged());

    assert_eq!(results.ran.traced, [Id(49)]);
}

/// The profile's plant with a shed north of the house, which the north face's modules alone see.
fn shed_to_the_north() -> (Engine, u64) {
    let mut engine = profile_plant();
    let shed = obstacle(
        "box",
        [9.0, -3.0],
        &json!({"width": 3.0, "depth": 2.0, "height": 6.0}),
    );
    let id = apply(&mut engine, &shed).unwrap().created[0].0;
    (engine, id)
}

#[test]
fn a_moved_occluder_retraces_only_the_modules_its_outlines_can_cover_and_reruns_their_input() {
    let (mut engine, shed) = shed_to_the_north();
    year(&mut engine, &unchanged());
    let moved = json!({"op": "move", "ids": [shed], "offset": [1.0, 0.0]});
    apply(&mut engine, &moved).unwrap();

    let results = year(&mut engine, &unchanged());

    let north = 51..=66;
    assert_ne!(results.ran.traced, []);
    assert!(
        results.ran.traced.iter().all(|id| north.contains(&id.0)),
        "{:?}",
        results.ran.traced
    );
    assert_eq!(results.ran.inputs, [(DEVICE, 1)]);
    assert_eq!(bytes(&results), bytes(&fresh(&engine, &unchanged())));
}
