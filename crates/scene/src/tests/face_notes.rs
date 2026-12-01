//! What is known of a face (ADR 35): its covering and whether its pitch is confirmed, at most
//! one note a face, set by `set` and gone with its face.

use super::fixed_face::fixed;
use super::placed;
use super::set::{sent, set};
use crate::{Code, Derived, Engine, Id, Operation, ReadyRoof, Refusal};

/// What face `id` reads of its covering and its pitch's confirmation.
fn known(engine: &Engine, id: u64) -> (Option<String>, bool) {
    match &engine.read(&[Id(id)]).unwrap().derived[&Id(id)] {
        Derived::Face {
            covering,
            pitch_confirmed,
            ..
        } => (
            covering.map(|covering| serde_json::to_string(&covering).unwrap()),
            *pitch_confirmed,
        ),
        Derived::Part { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::Equipment { .. }
        | Derived::GroundEquipment { .. }
        | Derived::Edge { .. }
        | Derived::Point { .. }
        | Derived::WallItem { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::AcCircuit { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::RackField { .. }
        | Derived::Module { .. }
        | Derived::Fence { .. } => panic!("{id} is no face"),
    }
}

#[test]
fn a_face_that_says_nothing_has_an_unknown_covering_and_an_estimated_pitch() {
    let (engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(known(&engine, 11), (None, false));
}

#[test]
fn a_face_s_covering_and_confirmed_pitch_are_one_note_gone_once_both_are_cleared() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let answer = set(&mut engine, &[11], "covering", Some(r#""sheetMetal""#)).unwrap();

    // A note changes no mesh, only what the face reads.
    assert_eq!(answer.changed.meshes.len(), 0);
    assert_eq!(
        answer.changed.derived.keys().copied().collect::<Vec<_>>(),
        [Id(11)]
    );

    set(&mut engine, &[11], "pitchConfirmed", Some("true")).unwrap();

    assert_eq!(known(&engine, 11), (Some(r#""sheetMetal""#.into()), true));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""faceNotes":[{"face":11,"covering":"sheetMetal","pitchConfirmed":true}]"#)
    );

    set(&mut engine, &[11], "covering", None).unwrap();

    assert_eq!(known(&engine, 11), (None, true));

    set(&mut engine, &[11], "pitchConfirmed", None).unwrap();

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn every_covering_is_taken_and_any_other_is_no_operation() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for covering in ["tiles", "slate", "sheetMetal", "bitumen", "glass"] {
        set(
            &mut engine,
            &[11, 12],
            "covering",
            Some(&format!(r#""{covering}""#)),
        )
        .unwrap();

        assert_eq!(known(&engine, 12).0, Some(format!(r#""{covering}""#)));
    }

    assert!(
        serde_json::from_str::<Operation>(
            r#"{"op":"set","ids":[11],"property":"covering","value":"thatch"}"#
        )
        .is_err()
    );
}

#[test]
fn only_a_roof_face_takes_a_note() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        set(&mut engine, &[1, 2, 7, 11], "pitchConfirmed", Some("true")),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(1), Id(2), Id(7)],
        })
    );
}

#[test]
fn a_typed_pitch_leaves_the_confirmation_as_it_was() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[11], "pitchConfirmed", Some("true")).unwrap();
    engine
        .apply(&sent(r#"{"op":"setPitch","face":11,"pitch":30}"#))
        .unwrap();

    assert_eq!(known(&engine, 11), (None, true));
}

#[test]
fn a_note_goes_with_its_deleted_face() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[11], "covering", Some(r#""tiles""#)).unwrap();
    engine
        .apply(&sent(r#"{"op":"delete","ids":[11]}"#))
        .unwrap();

    assert!(!engine.save().unwrap().contains("faceNotes"));
}

#[test]
fn a_fixed_face_takes_a_note() {
    let mut engine = fixed();

    set(&mut engine, &[12], "covering", Some(r#""glass""#)).unwrap();

    assert_eq!(known(&engine, 12).0, Some(r#""glass""#.into()));
    super::reloads(&engine);
}

#[test]
fn a_copied_building_s_notes_name_its_copied_faces() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[11], "covering", Some(r#""slate""#)).unwrap();

    let copied = engine
        .apply(&sent(r#"{"op":"duplicate","ids":[1]}"#))
        .unwrap();
    let faces = engine.elements().into_iter().filter(|element| {
        element.kind == crate::Kind::Face && copied.created.contains(&element.id)
    });
    let slate = faces.filter(|face| known(&engine, face.id.0).0.is_some());

    assert_eq!(slate.count(), 1);
    super::reloads(&engine);
}

#[test]
fn a_document_with_a_note_on_no_face_or_two_on_one_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[11], "covering", Some(r#""tiles""#)).unwrap();

    let saved = engine.save().unwrap();
    let note = r#"{"face":11,"covering":"tiles"}"#;
    let elsewhere = saved.replacen(note, r#"{"face":7,"covering":"tiles"}"#, 1);
    let twice = saved.replacen(note, &format!("{note},{note}"), 1);

    assert_eq!(
        Engine::default().load(&elsewhere),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(7)],
        })
    );
    assert_eq!(
        Engine::default().load(&twice),
        Err(Refusal {
            code: Code::DuplicateId,
            ids: vec![Id(11)],
        })
    );
}
