use super::{close, corners, face, heights, placed};
use crate::{Code, Engine, Id, Operation, ReadyRoof, Refusal, SetOverhang};

fn set(engine: &mut Engine, edge: u64, overhang: f64) -> Result<crate::Answer, Refusal> {
    engine.apply(&Operation::SetOverhang(SetOverhang {
        edge: Id(edge),
        overhang,
    }))
}

#[test]
fn an_overhang_carries_its_face_on_down_its_plane_and_changes_no_pitch_or_ridge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, 8, 1.0).unwrap();
    let reading = &answer.changed;

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    // Only the south face changed: 1 m past its wall and 1 m under its eave height.
    assert_eq!(reading.meshes.keys().copied().collect::<Vec<_>>(), [Id(11)]);
    assert_eq!(
        corners(&reading.meshes[&Id(11)]),
        [
            [-300, 7000, 4000],
            [-300, 2000, 9000],
            [10300, 2000, 9000],
            [10300, 7000, 4000]
        ]
    );
    assert_eq!(
        reading.derived.keys().copied().collect::<Vec<_>>(),
        [Id(11)]
    );
    close(face(reading, 11).0, 45.0);
    close(face(reading, 11).1, 10.6 * 5.0 * std::f64::consts::SQRT_2);

    let part = engine.read(&[Id(2)]).unwrap();

    close(heights(&part, 2).0, 3.0);
    close(heights(&part, 2).1, 7.0);
}

#[test]
fn an_overhang_is_set_on_one_edge_alone_and_keeps_the_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    set(&mut engine, 7, 0.0).unwrap();

    assert_eq!(
        engine.save().unwrap(),
        before.replacen(
            r#"{"edge":7,"overhang":0.3}"#,
            r#"{"edge":7,"overhang":0.0}"#,
            1
        )
    );
}

#[test]
fn a_verge_without_overhang_ends_its_faces_over_the_wall() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, 7, 0.0).unwrap();

    assert_eq!(
        corners(&answer.changed.meshes[&Id(11)]),
        [
            [0, 7000, 4000],
            [0, 2500, 8500],
            [10300, 2500, 8500],
            [10300, 7000, 4000]
        ]
    );
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [Id(11), Id(12)]
    );
}

#[test]
fn a_negative_overhang_is_refused_and_names_its_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    assert_eq!(
        set(&mut engine, 8, -0.1),
        Err(Refusal {
            code: Code::NegativeOverhang,
            ids: vec![Id(8)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn an_overhang_of_no_roof_outline_edge_or_no_number_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // A face is no edge.
    assert_eq!(
        set(&mut engine, 11, 0.4),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(11)]
        })
    );
    assert_eq!(
        set(&mut engine, 8, f64::NAN),
        Err(Refusal {
            code: Code::InvalidNumber,
            ids: vec![]
        })
    );
}

#[test]
fn a_document_with_a_negative_overhang_is_refused() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let saved = engine
        .save()
        .unwrap()
        .replacen(r#""overhang":0.5"#, r#""overhang":-0.5"#, 1);

    assert_eq!(
        Engine::default().load(&saved),
        Err(Refusal {
            code: Code::NegativeOverhang,
            ids: vec![Id(8)]
        })
    );
}
