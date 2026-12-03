//! A ready roof placed by a pitch, and a pitch typed for a whole generated building (ADR 30,
//! *The pitch makes the top*).

use serde_json::{Value, json};

use super::{close, heights, reloads};
use crate::{Answer, Code, Derived, Engine, Id, Operation, Refusal};

/// tan 35°.
const SLOPE: f64 = 0.700_207_538_209_709_7;

fn apply(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    let operation: Operation = serde_json::from_value(call.clone()).unwrap();

    engine.apply(&operation)
}

/// A ready roof of `roof` from the origin, `width` along x and `depth` along z, eaves at 3 m,
/// at 35°.
fn by_pitch(roof: &str, [width, depth]: [f64; 2]) -> Value {
    json!({
        "op": "placeRoof", "roof": roof, "corner": [0, 0], "width": width, "depth": depth,
        "eaveHeight": 3, "pitch": 35
    })
}

/// Every roof face's pitch of building 1.
fn pitches(engine: &Engine) -> Vec<f64> {
    let reading = engine.read(&[Id(1)]).unwrap();

    reading
        .derived
        .values()
        .filter_map(|derived| match *derived {
            Derived::Face { pitch, .. } => Some(pitch),
            _ => None,
        })
        .collect()
}

#[test]
fn a_satteldach_placed_by_a_pitch_has_its_top_where_that_pitch_reaches_the_middle() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &by_pitch("satteldach", [10.0, 8.0])).unwrap();

    // Its ridge 4 m in from either eave.
    close(heights(&answer.changed, 2).1, 3.0 + 4.0 * SLOPE);
    assert_eq!(pitches(&engine).len(), 2);

    for pitch in pitches(&engine) {
        close(pitch, 35.0);
    }
}

#[test]
fn every_kind_of_one_pitch_is_placed_at_that_pitch_on_every_face() {
    let kinds = [
        ("satteldach", [6.0, 10.0]),
        ("pultdach", [10.0, 8.0]),
        ("pultdach", [6.0, 10.0]),
        ("walmdach", [10.0, 8.0]),
        ("walmdach", [6.0, 10.0]),
        ("sheddach", [10.0, 9.0]),
        ("schmetterlingsdach", [10.0, 8.0]),
        ("zeltdach", [9.0, 9.0]),
        ("krueppelwalmdach", [10.0, 8.0]),
    ];

    for (roof, size) in kinds {
        let mut engine = Engine::default();

        apply(&mut engine, &by_pitch(roof, size)).unwrap();
        assert!(!pitches(&engine).is_empty(), "{roof}");

        for pitch in pitches(&engine) {
            assert!((pitch - 35.0).abs() < 1e-9, "{roof} {size:?}: {pitch}");
        }
    }
}

#[test]
fn a_kind_without_one_pitch_to_name_takes_no_pitch() {
    let kinds = [
        ("flachdach", [10.0, 8.0]),
        ("flachdachMitAttika", [10.0, 8.0]),
        ("mansarddach", [10.0, 8.0]),
        ("mansardwalmdach", [10.0, 8.0]),
        ("tonnendach", [10.0, 8.0]),
        ("versetztesPultdach", [10.0, 8.0]),
        ("schleppdach", [10.0, 8.0]),
        // Its long faces lie flatter than its short ones.
        ("zeltdach", [10.0, 8.0]),
        // Its hips are steeper than its faces.
        ("krueppelwalmdach", [6.0, 10.0]),
    ];

    for (roof, size) in kinds {
        let mut engine = Engine::default();

        assert_eq!(
            apply(&mut engine, &by_pitch(roof, size)),
            Err(Refusal::of(Code::WrongKind)),
            "{roof} {size:?}"
        );
        assert_eq!(engine.save().unwrap(), Engine::default().save().unwrap());
    }
}

#[test]
fn a_pitch_beside_a_top_or_out_of_range_is_refused() {
    let mut both = by_pitch("satteldach", [10.0, 8.0]);

    both["top"] = json!(7);

    for call in [
        both,
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10,
            "depth": 8, "eaveHeight": 3}),
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10,
            "depth": 8, "eaveHeight": 3, "pitch": 90}),
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10,
            "depth": 8, "eaveHeight": 3, "pitch": 0}),
    ] {
        let mut engine = Engine::default();

        assert_eq!(
            apply(&mut engine, &call),
            Err(Refusal::of(Code::InvalidNumber)),
            "{call}"
        );
    }
}

#[test]
fn a_roof_placed_by_a_pitch_keeps_its_top_as_its_argument_never_the_pitch() {
    let mut engine = Engine::default();

    apply(&mut engine, &by_pitch("satteldach", [10.0, 8.0])).unwrap();

    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let recipe = &saved["scene"]["buildings"][0]["recipe"];

    assert_eq!(recipe["generator"], "readyRoof");
    assert!(recipe.get("pitch").is_none(), "{recipe}");
    close(recipe["top"].as_f64().unwrap(), 3.0 + 4.0 * SLOPE);
    reloads(&engine);
}
