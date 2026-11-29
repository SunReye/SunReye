//! Lay row (ADR 31, ADR 34): a module laid by a tap, a row by a drag along its face's across or
//! up, each module 2 cm past the last, joining the face's field or making it.
//!
//! On the Satteldach of `placed`, face 11 falls south at 45° from its eave at z 8.5 to its ridge
//! at z 4, and runs from x −0.3 to 10.3. Its sheet runs across from x −0.3 and up from the eave:
//! a place `[x, z]` lies at `[x + 0.3, (8.5 − z) √2]`. The module type, 13, is 1.134 m by 1.757 m.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::module_types::module_type;
use super::openings::{apply, read, refused};
use super::placed;
use super::roof_chimneys::micro;
use super::standing::dormer;
use crate::{Answer, Code, Engine, Id, Operation, ReadyRoof, Refusal};

/// The Satteldach with module type 13.
pub(super) fn typed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    engine
}

pub(super) fn row(face: u64, start: [f64; 2], end: [f64; 2]) -> Value {
    json!({"op": "layRow", "face": face, "start": start, "end": end, "orientation": "portrait"})
}

pub(super) fn tap(face: u64, at: [f64; 2]) -> Value {
    row(face, at, at)
}

/// Where module `id` lies on its sheet, to the micrometre.
fn at(engine: &Engine, id: u64) -> Value {
    micro(&read(engine, id)["at"])
}

fn lay(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    apply(engine, call)
}

#[test]
fn a_tap_lays_one_module_centred_under_it_and_makes_the_faces_field() {
    let mut engine = typed();
    let answer = lay(&mut engine, &tap(11, [5.0, 6.5])).unwrap();
    let rise = 1.757 / SQRT_2;

    // The field first, so a drag's previews keep its id.
    assert_eq!(answer.created, [Id(14), Id(15)]);
    assert_eq!(
        read(&engine, 14),
        json!({
            "kind": "moduleField", "carrier": {"kind": "roofFace", "part": 2, "face": 11},
            "moduleType": 13, "orientation": "portrait", "needsNewPlace": false
        })
    );
    // Under the press at [5.3, 2.828427], on whole centimetres; drawn 2 cm proud of the roof,
    // which is `11 − z` high.
    let corner_z = 8.5 - 1.95 / SQRT_2;

    assert_eq!(
        micro(&read(&engine, 15)),
        micro(&json!({
            "kind": "module", "field": 14, "at": [4.73, 1.95], "orientation": "portrait",
            "corner": [4.43, 11.0 - corner_z + 0.02, corner_z],
            "across": [1.134, 0.0, 0.0],
            "up": [0.0, rise, -rise],
            "needsNewPlace": false
        }))
    );
    super::reloads(&engine);
}

#[test]
fn a_drag_lays_a_row_along_the_faces_across_each_module_2_cm_past_the_last() {
    let mut engine = typed();

    // Nearer across than up: never at a slant.
    let answer = lay(&mut engine, &row(11, [2.0, 6.5], [7.0, 6.4])).unwrap();

    assert_eq!(answer.created, (14..=19).map(Id).collect::<Vec<_>>());
    assert_eq!(
        (15..=19).map(|id| at(&engine, id)).collect::<Vec<_>>(),
        [1.73, 2.884, 4.038, 5.192, 6.346].map(|across| json!([across, 1.95]))
    );
}

#[test]
fn a_drag_back_lays_its_row_the_other_way_and_one_up_the_slope_runs_up() {
    let mut engine = typed();

    lay(&mut engine, &row(11, [7.0, 6.5], [4.0, 6.5])).unwrap();

    assert_eq!(
        (15..=17).map(|id| at(&engine, id)).collect::<Vec<_>>(),
        [6.73, 5.576, 4.422].map(|across| json!([across, 1.95]))
    );

    let mut engine = typed();

    lay(&mut engine, &row(11, [2.0, 7.5], [2.2, 5.0])).unwrap();

    assert_eq!(
        (15..=16).map(|id| at(&engine, id)).collect::<Vec<_>>(),
        [json!([1.73, 0.54]), json!([1.73, 2.317])]
    );
}

#[test]
fn a_landscape_row_lays_its_long_side_across() {
    let mut engine = typed();
    let mut call = tap(11, [5.0, 6.5]);

    call["orientation"] = json!("landscape");
    lay(&mut engine, &call).unwrap();

    assert_eq!(read(&engine, 14)["orientation"], "landscape");
    assert_eq!(
        micro(&read(&engine, 15)["across"]),
        micro(&json!([1.757, 0.0, 0.0]))
    );
}

#[test]
fn a_row_on_a_face_with_a_field_joins_it_and_is_one_undo_step() {
    let mut engine = typed();

    lay(&mut engine, &tap(11, [2.0, 6.5])).unwrap();

    let answer = lay(&mut engine, &row(11, [5.0, 6.5], [7.0, 6.5])).unwrap();

    assert_eq!(answer.created, [Id(16), Id(17)]);
    assert_eq!(read(&engine, 16)["field"], 14);

    engine.undo().unwrap();

    assert_eq!(
        engine.read(&[Id(16)]).unwrap_err(),
        Refusal {
            code: Code::UnknownId,
            ids: vec![Id(16)]
        }
    );
    assert_eq!(read(&engine, 15)["field"], 14);
}

#[test]
fn a_drags_previews_keep_their_ids_and_a_refused_one_keeps_the_last_valid_row() {
    let mut engine = typed();
    let operation =
        |end: [f64; 2]| -> Operation { serde_json::from_value(row(11, [2.0, 6.5], end)).unwrap() };

    assert_eq!(
        engine.begin(&operation([2.0, 6.5])).unwrap().created,
        [Id(14), Id(15)]
    );
    assert_eq!(
        engine.preview(&operation([4.5, 6.5])).unwrap().created,
        [Id(16), Id(17)]
    );

    // Past the face's far end: the module that would leave it, the eighth, named.
    assert_eq!(
        engine.preview(&operation([30.0, 6.5])),
        refused(Code::OffFace, &[22, 11])
    );

    engine.commit().unwrap();

    assert_eq!(
        (15..=17).map(|id| at(&engine, id)).collect::<Vec<_>>(),
        [1.73, 2.884, 4.038].map(|across| json!([across, 1.95]))
    );

    engine.undo().unwrap();

    assert!(engine.elements().iter().all(|element| element.id.0 < 14));
}

#[test]
fn a_module_crossing_the_setback_or_off_the_face_is_refused_naming_it_and_the_face() {
    let mut engine = typed();
    let before = engine.save().unwrap();

    // Its lower edge 0.27 m up the roof from the eave: inside the 0.3 m setback.
    assert_eq!(
        lay(&mut engine, &tap(11, [5.0, 8.5 - (0.27 + 0.8785) / SQRT_2])),
        refused(Code::CrossedSetback, &[15, 11])
    );
    assert_eq!(
        lay(&mut engine, &tap(11, [5.0, 9.0])),
        refused(Code::OffFace, &[15, 11])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn modules_closer_than_2_cm_or_over_a_roof_item_are_refused_naming_what_is_in_the_way() {
    let mut engine = typed();

    lay(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    // 1 cm right of module 15, which ends at across 5.864.
    let right = 5.874 + 0.567 - 0.3;

    // Snapped 2 cm off it and in line: no refusal.
    lay(&mut engine, &tap(11, [right, 6.5])).unwrap();

    assert_eq!(at(&engine, 16), json!([5.884, 1.95]));

    let mut engine = typed();

    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "roofChimney"}, "place": {"part": 2, "face": 11, "centre": [5.0, 6.5]}}),
    )
    .unwrap();

    assert_eq!(
        lay(&mut engine, &row(11, [2.0, 6.5], [8.0, 6.5])),
        refused(Code::OverlappingRoofItem, &[18, 14])
    );
}

#[test]
fn a_module_overlapping_another_is_refused_naming_both() {
    let mut engine = typed();

    lay(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    let mut moved = tap(11, [5.5, 6.5]);

    moved["orientation"] = json!("landscape");

    assert_eq!(
        lay(&mut engine, &moved),
        refused(Code::OverlappingModule, &[16, 15])
    );
}

#[test]
fn a_module_reaching_toward_a_dormer_crosses_its_setback() {
    // A dormer on face 11, part 21, its wall line x 4 to 6 and z 5 to 7.
    let mut engine = dormer();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    // 0.1 m east of its wall line, beside it: under the 0.3 m setback off it.
    assert_eq!(
        lay(&mut engine, &tap(11, [6.1 + 0.567, 6.0])),
        refused(Code::CrossedSetback, &[25, 21])
    );
    // Over it.
    assert_eq!(
        lay(&mut engine, &tap(11, [5.0, 6.0])),
        refused(Code::CrossedSetback, &[25, 21])
    );
    // 0.3 m off it.
    lay(&mut engine, &tap(11, [6.3 + 0.567, 6.0])).unwrap();
}

#[test]
fn lay_row_takes_the_type_laid_last_else_the_first_and_without_one_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        lay(&mut engine, &tap(11, [5.0, 6.5])),
        refused(Code::NoModuleType, &[])
    );

    apply(&mut engine, &module_type("first")).unwrap();
    apply(&mut engine, &module_type("second")).unwrap();
    lay(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    assert_eq!(read(&engine, 15)["moduleType"], 13);

    // The field's type set to the second by hand, as the inspector will: the north face then
    // lays it.
    let saved = engine
        .save()
        .unwrap()
        .replace(r#""moduleType":13"#, r#""moduleType":14"#);

    engine.load(&saved).unwrap();
    lay(&mut engine, &tap(12, [5.0, 1.5])).unwrap();

    assert_eq!(read(&engine, 17)["moduleType"], 14);
}

#[test]
fn a_type_in_use_is_not_deleted_and_the_last_module_deleted_takes_its_field() {
    let mut engine = typed();

    lay(&mut engine, &row(11, [2.0, 6.5], [3.5, 6.5])).unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [13]})),
        refused(Code::TypeInUse, &[14])
    );

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(answer.deleted, [Id(15)]);

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [16]})).unwrap();

    assert_eq!(answer.deleted, [Id(14), Id(16)]);
    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [13]}))
            .unwrap()
            .deleted,
        [Id(13)]
    );
}

#[test]
fn lay_row_on_no_face_is_refused() {
    let mut engine = typed();

    assert_eq!(
        lay(&mut engine, &tap(99, [5.0, 6.5])),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        lay(&mut engine, &tap(2, [5.0, 6.5])),
        refused(Code::WrongKind, &[2])
    );
}

#[test]
fn a_module_lies_across_the_seams_between_its_faces_pieces() {
    // The benchmark house's face 30 is cut into pieces along its wall line at z 7: a module
    // from z 6.84 to 7.96 lies over that seam, 0.53 m up the roof from its eave at z 6.5.
    let mut engine = super::benchmark::house();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();

    let laid = lay(&mut engine, &tap(30, [8.5, 7.4])).unwrap();
    let module = laid.created.last().unwrap().0;

    assert_eq!(read(&engine, module)["needsNewPlace"], false);
}

#[test]
fn a_row_named_no_orientation_takes_its_fields_else_portrait() {
    let mut engine = typed();
    let bare = |at: [f64; 2]| json!({"op": "layRow", "face": 11, "start": at, "end": at});

    lay(&mut engine, &bare([2.0, 6.5])).unwrap();

    assert_eq!(read(&engine, 15)["orientation"], "portrait");

    let mut engine = typed();
    let mut landscape = tap(11, [2.0, 6.5]);

    landscape["orientation"] = json!("landscape");
    lay(&mut engine, &landscape).unwrap();
    lay(&mut engine, &bare([6.0, 6.5])).unwrap();

    assert_eq!(read(&engine, 16)["orientation"], "landscape");
}
