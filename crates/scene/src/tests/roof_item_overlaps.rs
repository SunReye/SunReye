//! What roof items may not overlap (ADR 35), on the south face of `placed`'s Satteldach: of the
//! three kinds only two roof chimneys may share a place. The box round a footprint is what
//! counts; boxes that only touch do not overlap.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::placed;
use super::roof_chimneys::{chimney, micro};
use super::roof_windows::{metre, window};
use crate::{Code, Engine, ReadyRoof};

/// Existing PV about `centre` on the face `face` of part 2: a metre across and a metre up it
/// seen from above, √2 m on the roof.
pub(super) fn existing(face: u64, centre: [f64; 2]) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "existingPv", "width": 1.0, "length": std::f64::consts::SQRT_2},
        "place": {"part": 2, "face": face, "centre": centre},
    })
}

/// A roof item of `kind`, about `centre` on the south face: a chimney 0.6 m square, a window or
/// existing PV a metre square seen from above.
fn item(kind: &str, centre: [f64; 2]) -> Value {
    match kind {
        "chimney" => chimney(11, centre, &json!({})),
        "window" => window(11, centre, &metre()),
        _ => existing(11, centre),
    }
}

#[test]
fn only_two_chimneys_may_overlap_each_other_of_the_three_kinds_of_roof_item() {
    let kinds = ["chimney", "window", "pv"];

    for first in kinds {
        for second in kinds {
            let (mut engine, _) = placed(ReadyRoof::Satteldach);

            apply(&mut engine, &item(first, [5.0, 6.0])).unwrap();

            let before = engine.save().unwrap();
            let added = apply(&mut engine, &item(second, [5.2, 6.1]));

            if (first, second) == ("chimney", "chimney") {
                assert!(added.is_ok(), "{first} then {second}");
            } else {
                assert_eq!(
                    added,
                    refused(Code::OverlappingRoofItem, &[13]),
                    "{second} on {first}"
                );
                assert_eq!(engine.save().unwrap(), before);
            }
        }
    }
}

#[test]
fn boxes_that_only_touch_and_items_on_another_face_do_not_overlap() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &item("chimney", [5.0, 6.0])).unwrap();
    // The chimney's box ends at x 5.3; a metre-wide window from 5.3 to 6.3 touches it.
    apply(&mut engine, &item("window", [5.8, 6.0])).unwrap();
    // Existing PV 1 mm closer to the window, whose box ends at x 6.3, overlaps it; touching
    // does not.
    assert_eq!(
        apply(&mut engine, &item("pv", [6.799, 6.0])),
        refused(Code::OverlappingRoofItem, &[14])
    );
    apply(&mut engine, &item("pv", [6.8, 6.0])).unwrap();
    // The north face is another face: the same place there is free.
    apply(&mut engine, &window(12, [5.0, 2.0], &metre())).unwrap();
    assert_eq!(
        apply(&mut engine, &existing(12, [5.0, 2.0])),
        refused(Code::OverlappingRoofItem, &[16])
    );
}

#[test]
fn the_box_round_a_turned_window_is_what_keeps_a_chimney_off_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let slim = json!({"width": 1.0, "length": std::f64::consts::SQRT_2 / 4.0});

    // A pane 1 m by 0.354 m on the roof, turned 45° in its face, lies along a diagonal: its box
    // seen from above is 0.957 m across, x 4.521 to 5.479, and 0.677 m up, z 5.662 to 6.338. Its
    // north-east corner is empty, so a chimney from x 5.4 and up to z 5.75 is clear of the pane
    // itself but not of its box.
    apply(&mut engine, &window(11, [5.0, 6.0], &slim)).unwrap();
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [13], "centre": [0.0, 0.0], "angle": 45.0}),
    )
    .unwrap();
    assert_eq!(
        apply(&mut engine, &chimney(11, [5.7, 5.45], &json!({}))),
        refused(Code::OverlappingRoofItem, &[13])
    );
    apply(&mut engine, &chimney(11, [6.0, 5.45], &json!({}))).unwrap();
    assert_eq!(
        micro(&read(&engine, 13))["turn"],
        json!(45.0),
        "the window is as it was"
    );
}

/// Whether reading flags the item `id`.
fn flagged(engine: &Engine, id: u64) -> bool {
    read(engine, id)["needsNewPlace"] == json!(true)
}

#[test]
fn an_edit_that_leaves_two_items_overlapping_flags_both_and_none_is_refused_for_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &item("window", [4.0, 6.0])).unwrap();
    apply(&mut engine, &item("pv", [5.0, 6.0])).unwrap();
    assert!(!flagged(&engine, 13) && !flagged(&engine, 14));

    // The same two overlapping, as a document written by hand (or an older one) holds them.
    let saved = engine.save().unwrap().replace(
        r#""id":14,"part":2,"face":11,"centre":[5.0,6.0]"#,
        r#""id":14,"part":2,"face":11,"centre":[4.5,6.0]"#,
    );
    let mut loaded = Engine::default();

    loaded.load(&saved).unwrap();
    assert!(flagged(&loaded, 13) && flagged(&loaded, 14));
}

#[test]
fn a_chimney_moved_onto_existing_pv_or_a_window_is_refused_but_onto_a_chimney_it_goes() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &item("chimney", [5.0, 6.0])).unwrap();
    apply(&mut engine, &item("pv", [8.0, 6.0])).unwrap();
    apply(&mut engine, &item("window", [5.0, 7.5])).unwrap();
    apply(&mut engine, &item("chimney", [2.0, 6.0])).unwrap();

    let before = engine.save().unwrap();
    let moved = |id: u64, offset: [f64; 2]| json!({"op": "move", "ids": [id], "offset": offset});

    assert_eq!(
        apply(&mut engine, &moved(13, [3.0, 0.0])),
        refused(Code::OverlappingRoofItem, &[13, 14])
    );
    assert_eq!(
        apply(&mut engine, &moved(13, [0.0, 1.5])),
        refused(Code::OverlappingRoofItem, &[13, 15])
    );
    assert_eq!(engine.save().unwrap(), before);
    apply(&mut engine, &moved(13, [-3.0, 0.0])).unwrap();
}
