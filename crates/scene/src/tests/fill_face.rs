//! Fill face (ADR 35): the free roof of a face filled row by row from the lower left in its
//! field's orientation, by fill rules passed with the call and never stored: a gap of at least
//! 2 cm, lower left or centred, and a keep-out margin round what lies or stands on the face.
//!
//! On the Satteldach of `placed`, face 11's sheet runs 10.6 m across and 4.5 √2 = 6.364 m up; a
//! place `[x, z]` lies at `[x + 0.3, (8.5 − z) √2]`. Module type 13 is 1.134 m by 1.757 m.

use serde_json::{Value, json};

use super::lay_row::{tap, typed};
use super::openings::{apply, read, refused};
use super::roof_chimneys::{chimney, micro};
use crate::{Code, Engine, Id, ImportBuilding, Operation};

fn fill(face: u64, rules: Option<Value>) -> Value {
    let mut call = json!({"op": "fillFace", "face": face});

    if let Some(rules) = rules {
        call["rules"] = rules;
    }

    call
}

/// The places of the modules of field `field`, in id order.
fn places(engine: &Engine, field: u64) -> Vec<Value> {
    let elements = engine.elements();
    let modules = elements
        .iter()
        .filter(|element| element.field == Some(Id(field)));

    modules
        .map(|element| micro(&read(engine, element.id.0)["at"]))
        .collect()
}

/// `columns` across from `across` and `rows` up from `up`, `pitch` apart, row by row.
fn grid(across: &[f64], up: &[f64]) -> Vec<Value> {
    up.iter()
        .flat_map(|up| across.iter().map(move |across| micro(&json!([across, up]))))
        .collect()
}

/// `count` lines from `start`, each `pitch` past the last.
fn lines(start: f64, pitch: f64, count: u32) -> Vec<f64> {
    (0..count)
        .map(|line| start + pitch * f64::from(line))
        .collect()
}

#[test]
fn a_fill_lays_the_free_roof_row_by_row_from_the_setbacks_lower_left_as_one_step() {
    let mut engine = typed();
    let answer = apply(&mut engine, &fill(11, None)).unwrap();

    // Eight columns 1.154 m apart and three rows 1.777 m apart inside the 0.3 m setback; the
    // field first.
    assert_eq!(answer.created, (14..=38).map(Id).collect::<Vec<_>>());
    assert_eq!(
        places(&engine, 14),
        grid(&lines(0.3, 1.154, 8), &lines(0.3, 1.777, 3))
    );
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(false));

    engine.undo().unwrap();

    assert!(engine.elements().iter().all(|element| element.id != Id(14)));
}

#[test]
fn a_fill_joins_the_faces_field_and_keeps_2_cm_off_its_modules_and_off_a_roof_chimney() {
    let mut engine = typed();

    // Module 15 of field 14 at [4.73, 1.95]; chimney 16 about [8.3, 3.536] on the sheet.
    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();
    apply(&mut engine, &chimney(11, [8.0, 6.0], &json!({}))).unwrap();
    apply(&mut engine, &fill(11, None)).unwrap();

    let laid = places(&engine, 14);

    assert_eq!(laid[0], json!([4.73, 1.95]));
    // The lowest row passes under the module: columns from 0.3 up to its left side less 2 cm,
    // and on from its right side.
    assert!(laid.contains(&json!([0.3, 0.3])));
    assert!(!laid.contains(&json!([3.762, 0.3])));
    assert!(
        engine
            .elements()
            .iter()
            .filter(|element| element.field.is_some())
            .all(|element| read(&engine, element.id.0)["needsNewPlace"] == json!(false))
    );
    assert!(laid.len() < 24);
}

#[test]
fn a_wider_gap_lays_fewer_columns_and_a_gap_under_2_cm_is_2_cm() {
    let mut engine = typed();

    apply(&mut engine, &fill(11, Some(json!({"gap": 0.2})))).unwrap();

    // 1.334 m apart: seven columns.
    assert_eq!(
        places(&engine, 14),
        grid(&lines(0.3, 1.334, 7), &lines(0.3, 1.957, 3))
    );

    let mut engine = typed();

    apply(&mut engine, &fill(11, Some(json!({"gap": 0.0})))).unwrap();

    assert_eq!(places(&engine, 14).len(), 24);
    assert_eq!(places(&engine, 14)[1], json!([1.454, 0.3]));
}

#[test]
fn a_centred_fill_shares_the_spare_roof_out_on_both_sides() {
    let mut engine = typed();

    apply(
        &mut engine,
        &fill(11, Some(json!({"alignment": "centred"}))),
    )
    .unwrap();

    // Across 10 m inside the setback hold eight columns and 0.788 m to spare; up 5.764 m hold
    // three rows and 0.433 m.
    let laid = places(&engine, 14);

    assert_eq!(laid[0], json!([0.694, 0.526_481]));
    assert_eq!(laid.len(), 24);
}

#[test]
fn a_keep_out_margin_holds_filled_modules_off_a_roof_chimney() {
    let filled = |margin: f64| {
        let mut engine = typed();

        apply(&mut engine, &chimney(11, [5.3, 6.0], &json!({}))).unwrap();
        // Field 15, after chimney 14.
        apply(&mut engine, &fill(11, Some(json!({"keepOut": margin})))).unwrap();

        places(&engine, 15).len()
    };

    // The chimney takes two modules; a metre round it, six.
    assert_eq!((filled(0.0), filled(1.0)), (22, 18));
}

#[test]
fn a_fill_leaves_a_dormers_wall_line_and_its_setback_free() {
    let mut engine = super::standing::dormer();
    let typed = super::module_types::module_type("AIKO 440");

    apply(&mut engine, &typed).unwrap();

    let answer = apply(&mut engine, &fill(11, None)).unwrap();

    assert!(answer.created.len() > 1);
    assert!(
        engine
            .elements()
            .iter()
            .filter(|element| element.field.is_some())
            .all(|element| read(&engine, element.id.0)["needsNewPlace"] == json!(false))
    );
}

#[test]
fn a_traced_face_a_little_off_square_moves_its_first_column_in_a_centimetre_at_a_time() {
    let mut engine = crate::Engine::default();
    // The south face's west side leans 3 cm in towards the ridge.
    let face = vec![
        [0.0, 3.0, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 4.0],
        [0.03, 7.0, 4.0],
    ];

    engine
        .apply(&Operation::ImportBuilding(ImportBuilding {
            wall_line: vec![[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
            eave_height: 3.0,
            faces: vec![face],
        }))
        .unwrap();

    let face = engine
        .elements()
        .iter()
        .find(|element| element.kind == crate::Kind::Face)
        .unwrap()
        .id;

    apply(&mut engine, &super::module_types::module_type("AIKO 440")).unwrap();

    let answer = apply(&mut engine, &fill(face.0, None)).unwrap();
    let field = answer.created[0].0;

    // At 0.3 m the first column crosses the setback all along; at 0.32 m it holds the lower
    // row, and moves no further.
    let mut laid = grid(&lines(0.32, 1.154, 8), &[0.3]);

    laid.extend(grid(&lines(1.474, 1.154, 7), &[2.077]));
    assert_eq!(places(&engine, field), laid);
}

#[test]
fn a_fill_is_refused_without_a_type_or_without_room_and_off_a_roof_face() {
    let (mut engine, _) = super::placed(crate::ReadyRoof::Satteldach);

    assert_eq!(
        apply(&mut engine, &fill(11, None)),
        refused(Code::NoModuleType, &[])
    );

    let mut engine = typed();

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [11], "property": "setback", "value": 3.0}),
    )
    .unwrap();

    assert_eq!(
        apply(&mut engine, &fill(11, None)),
        refused(Code::NoRoom, &[11])
    );
    assert_eq!(
        apply(&mut engine, &fill(7, None)),
        refused(Code::WrongKind, &[7])
    );
}
