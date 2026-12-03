//! What edits of the roof under modules do to them (ADR 31, ADR 34): a shape edit leaves them
//! where they lie on the roof, a move of their building takes them along, a roof item or a part
//! laid onto them removes them in the same step, and a face lost or shrunk flags them.
//!
//! On the Satteldach of `placed`, face 11 falls south at 45° from its eave at z 8.5 and runs from
//! x −0.3 to 10.3: a place `[x, z]` lies at `[x + 0.3, (8.5 − z) √2]` on its sheet.

use serde_json::{Value, json};

use super::lay_row::{tap, typed};
use super::openings::{apply, read};
use super::roof_chimneys::micro;
use crate::{Engine, Id};

/// The typed Satteldach with one module, 15, of field 14 tapped at x 5, z 6.5.
fn one() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    engine
}

/// Module `id`'s place on its sheet and its lower left corner on the roof, to the micrometre.
fn lying(engine: &Engine, id: u64) -> (Value, Value) {
    let read = read(engine, id);

    (micro(&read["at"]), micro(&read["corner"]))
}

pub(super) fn modules(engine: &Engine) -> Vec<Id> {
    let elements = engine.elements();
    let modules = elements.iter().filter(|element| element.field.is_some());

    modules.map(|element| element.id).collect()
}

#[test]
fn an_overhang_that_moves_the_outlines_lower_left_leaves_a_module_where_it_lies_on_the_roof() {
    let mut engine = one();
    let (_, corner) = lying(&engine, 15);

    apply(
        &mut engine,
        &json!({"op": "setOverhang", "edge": 7, "overhang": 1.0}),
    )
    .unwrap();

    // The sheet now starts at x −1: the place counts 0.7 m further across.
    assert_eq!(lying(&engine, 15), (json!([5.43, 1.95]), corner));
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(false));
    super::reloads(&engine);
}

#[test]
fn a_building_moved_takes_its_modules_along_their_places_unchanged() {
    let mut engine = one();
    let (at, corner) = lying(&engine, 15);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [1.0, -2.0]}),
    )
    .unwrap();

    let moved = |corner: &Value| {
        let [x, y, z] = [0, 1, 2].map(|at| corner[at].as_f64().unwrap());

        micro(&json!([x + 1.0, y, z - 2.0]))
    };

    assert_eq!(lying(&engine, 15), (at, moved(&corner)));
    assert_eq!(modules(&engine), [Id(15)]);
}

#[test]
fn a_setback_made_larger_leaves_a_module_where_it_lies_and_flags_it() {
    let mut engine = one();
    let place = lying(&engine, 15);

    // The module's lower side lies 1.95 m up the face.
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [11], "property": "setback", "value": 2.0}),
    )
    .unwrap();

    assert_eq!(lying(&engine, 15), place);
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
}

#[test]
fn a_deleted_face_keeps_its_field_and_modules_and_flags_them() {
    let mut engine = one();

    apply(&mut engine, &json!({"op": "delete", "ids": [11]})).unwrap();

    assert_eq!(modules(&engine), [Id(15)]);
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
    super::reloads(&engine);
}

#[test]
fn a_field_on_a_face_merged_away_lies_on_the_larger_one_its_modules_where_they_lay() {
    let (mut engine, _) = super::placed(crate::ReadyRoof::Walmdach);

    apply(&mut engine, &super::module_types::module_type("AIKO 440")).unwrap();
    // On the west hip end 11: type 15, field 16, module 17.
    apply(&mut engine, &tap(11, [1.0, 4.0])).unwrap();

    let (_, corner) = lying(&engine, 17);

    // The north-west corner goes: the hip end merges into the long north face 14.
    engine.apply(&super::delete_point::deleted(3)).unwrap();

    assert_eq!(
        read(&engine, 16)["carrier"],
        json!({"kind": "roofFace", "part": 2, "face": 14})
    );
    let (_, moved) = lying(&engine, 17);

    // A place is kept on the micrometre.
    for at in [0, 2] {
        let off = moved[at].as_f64().unwrap() - corner[at].as_f64().unwrap();

        assert!(off.abs() <= 2e-6, "{moved} is not {corner}");
    }
    super::reloads(&engine);
}

/// The typed Satteldach with a row of three on face 11 about z 6.5, field 14 and modules 15 to
/// 17 from x 1.43 on, each 1.134 m wide and 2 cm apart.
fn three() -> Engine {
    let mut engine = typed();

    apply(
        &mut engine,
        &super::lay_row::row(11, [2.0, 6.5], [4.4, 6.5]),
    )
    .unwrap();

    engine
}

#[test]
fn a_roof_chimney_added_onto_modules_removes_those_it_covers_in_the_same_step() {
    let mut engine = three();
    // Its usual footprint about x 2.6 covers the gap between 15 and 16 and both their edges.
    let chimney = super::roof_chimneys::chimney(11, [2.574, 6.5], &json!({}));
    let answer = apply(&mut engine, &chimney).unwrap();

    assert_eq!(answer.created, [Id(18)]);
    assert_eq!(answer.deleted, [Id(15), Id(16)]);
    assert_eq!(modules(&engine), [Id(17)]);

    engine.undo().unwrap();

    assert_eq!(modules(&engine), [Id(15), Id(16), Id(17)]);
}

#[test]
fn a_roof_window_moved_onto_modules_removes_them_and_the_last_takes_its_field() {
    let mut engine = one();
    let window = super::roof_windows::window(11, [8.0, 6.5], &super::roof_windows::metre());

    apply(&mut engine, &window).unwrap();
    assert_eq!(modules(&engine), [Id(15)]);

    let answer = apply(
        &mut engine,
        &json!({"op": "move", "ids": [16], "offset": [-3.0, 0.0]}),
    )
    .unwrap();

    assert_eq!(answer.deleted, [Id(14), Id(15)]);
    assert!(engine.elements().iter().all(|element| element.id != Id(14)));
}

#[test]
fn a_dormer_placed_onto_modules_removes_those_its_wall_line_covers_and_flags_those_near_it() {
    let mut engine = three();
    // 1 m wide about x 4, z 6: over module 17 from x 3.738, 0.17 m off 16's side at x 3.718.
    let dormer = crate::PlaceDormer {
        middle: [4.5, 6.0],
        width: 1.5,
        ..super::place_dormer::dormer(crate::ReadyDormer::Schleppgaube, None)
    };
    let answer = engine
        .apply(&crate::Operation::PlaceDormer(dormer))
        .unwrap();

    assert!(answer.deleted.contains(&Id(17)));
    assert_eq!(modules(&engine), [Id(15), Id(16)]);
    assert_eq!(read(&engine, 16)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(false));
}

#[test]
fn the_modules_that_need_a_new_place_are_named_for_a_save_to_refuse() {
    let mut engine = three();

    assert_eq!(engine.unplaced().unwrap(), []);

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [11], "property": "setback", "value": 1.8}),
    )
    .unwrap();

    // The setback now reaches past 15's left side at 1.73; 16 and 17 lie beyond it.
    assert_eq!(engine.unplaced().unwrap(), [Id(15)]);
}
