//! A ready roof placed by a pitch, and a pitch typed for a whole generated building (ADR 30,
//! *The pitch makes the top*).

use serde_json::{Value, json};

use super::{close, heights, reloads};
use crate::{Answer, Code, Derived, Engine, Id, Operation, Refusal};

/// tan 35°.
const SLOPE: f64 = 0.700_207_538_209_709_7;

/// An operation as a host sends it.
fn operation(call: &Value) -> Operation {
    serde_json::from_value(call.clone()).unwrap()
}

fn apply(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    engine.apply(&operation(call))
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
        .filter_map(|derived| {
            let Derived::Face { pitch, .. } = *derived else {
                return None;
            };

            Some(pitch)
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
fn a_sloped_roof_placed_with_neither_top_nor_pitch_is_placed_at_35_degrees() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10,
            "depth": 8, "eaveHeight": 3}),
    )
    .unwrap();

    for value in engine.read(&[Id(1)]).unwrap().derived.values() {
        if let Derived::Face { pitch, .. } = value {
            close(*pitch, 35.0);
        }
    }
}

#[test]
fn a_pitch_beside_a_top_or_out_of_range_is_refused() {
    let mut both = by_pitch("satteldach", [10.0, 8.0]);

    both["top"] = json!(7);

    for call in [
        both,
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

/// The saved recipe of building 1, `null` where it has none.
fn recipe(engine: &Engine) -> Value {
    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"][0]["recipe"].clone()
}

fn typed(pitch: f64) -> Value {
    json!({"op": "resize", "id": 1, "handle": "roofPitch", "value": pitch})
}

/// A ready roof of `roof`, 10 m by 8 m, eaves at 3 m, top at 7 m: building 1.
fn by_top(roof: &str) -> Engine {
    let mut engine = Engine::default();
    let call = json!({
        "op": "placeRoof", "roof": roof, "corner": [0, 0], "width": 10, "depth": 8,
        "eaveHeight": 3, "top": 7
    });

    apply(&mut engine, &call).unwrap();

    engine
}

#[test]
fn a_pitch_typed_for_a_generated_building_sets_its_top_and_keeps_its_arguments() {
    let mut engine = by_top("walmdach");
    let answer = apply(&mut engine, &typed(30.0)).unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));

    for pitch in pitches(&engine) {
        close(pitch, 30.0);
    }

    // Its ridge 4 m in from the long eaves.
    let rise = 4.0 * 30.0_f64.to_radians().tan();

    close(recipe(&engine)["top"].as_f64().unwrap(), 3.0 + rise);
    assert_eq!(recipe(&engine)["roof"], "walmdach");
    reloads(&engine);

    // Still made from its arguments: sized wider, it is made again at its pitch.
    let wider = json!({"op": "resize", "id": 1, "handle": "edge", "edge": 9, "value": 2});

    apply(&mut engine, &wider).unwrap();
    close(recipe(&engine)["width"].as_f64().unwrap(), 12.0);

    for pitch in pitches(&engine) {
        close(pitch, 30.0);
    }
}

#[test]
fn a_pitch_typed_for_an_l_house_sets_both_its_parts() {
    let mut engine = Engine::default();
    let call = json!({"op": "placeTemplate", "template": "lHouse", "corner": [0, 0]});

    apply(&mut engine, &call).unwrap();
    apply(&mut engine, &typed(40.0)).unwrap();

    assert_eq!(recipe(&engine)["generator"], "lHouse");
    // The house's ridge over the middle of its 8 m depth.
    close(
        recipe(&engine)["top"].as_f64().unwrap(),
        5.5 + 4.0 * 40.0_f64.to_radians().tan(),
    );
    assert!(pitches(&engine).len() > 2);

    for pitch in pitches(&engine) {
        close(pitch, 40.0);
    }
}

#[test]
fn a_pitch_typed_for_a_building_of_several_pitches_or_none_kept_is_refused() {
    let named = Err(Refusal {
        code: Code::WrongKind,
        ids: vec![Id(1)],
    });
    let mut mansard = by_top("mansarddach");
    let before = mansard.save().unwrap();

    assert_eq!(apply(&mut mansard, &typed(30.0)), named);
    assert_eq!(mansard.save().unwrap(), before);

    // A pitch typed on one face drops the arguments.
    let mut by_hand = by_top("satteldach");
    let face = json!({"op": "setPitch", "face": 11, "pitch": 30});

    apply(&mut by_hand, &face).unwrap();
    assert_eq!(recipe(&by_hand), Value::Null);
    assert_eq!(apply(&mut by_hand, &typed(30.0)), named);
}

#[test]
fn a_typed_building_pitch_out_of_range_is_refused() {
    let mut engine = by_top("satteldach");

    for pitch in [0.0, 90.0, -5.0] {
        assert_eq!(
            apply(&mut engine, &typed(pitch)),
            Err(Refusal::of(Code::InvalidNumber)),
            "{pitch}"
        );
    }
}

#[test]
fn a_stored_ready_roof_with_a_pitch_or_without_its_top_is_refused() {
    let engine = by_top("satteldach");
    let saved = engine.save().unwrap();
    let top = r#""top":7.0"#;

    assert!(saved.contains(top), "{saved}");

    for broken in [
        saved.replacen(top, r#""top":7.0,"pitch":35.0"#, 1),
        saved.replacen(top, r#""pitch":35.0"#, 1),
        saved.replacen(&format!(",{top}"), "", 1),
    ] {
        assert_eq!(
            Engine::default().load(&broken),
            Err(Refusal {
                code: Code::MalformedDocument,
                ids: vec![Id(1)]
            }),
            "{broken}"
        );
    }
}
