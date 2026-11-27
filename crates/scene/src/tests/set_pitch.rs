use super::{close, corners, face, heights, placed};
use crate::{Code, Engine, Id, Operation, ReadyRoof, Refusal, SetPitch};

fn set(engine: &mut Engine, face: u64, pitch: f64) -> Result<crate::Answer, Refusal> {
    engine.apply(&Operation::SetPitch(SetPitch {
        face: Id(face),
        pitch,
    }))
}

#[test]
fn a_typed_pitch_keeps_the_base_edge_and_moves_the_ridge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, 11, 30.0).unwrap();
    let reading = &answer.changed;
    // Where 3 + (8 - z) tan 30° meets 3 + z.
    let rise = 30.0_f64.to_radians().tan();
    let ridge = 8.0 * rise / (1.0 + rise);

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    // The answer reports the new heights: the eave stays, the ridge comes down and north.
    close(heights(reading, 2).0, 3.0);
    close(heights(reading, 2).1, 3.0 + ridge);
    assert_eq!(face(reading, 11).0, 30.0);
    close(
        face(reading, 11).1,
        10.6 * (8.5 - ridge) / 30.0_f64.to_radians().cos(),
    );
    close(face(reading, 12).0, 45.0);
    close(
        face(reading, 12).1,
        10.6 * (ridge + 0.5) * std::f64::consts::SQRT_2,
    );

    // The eave end of the face is where it was, on the base edge's line carried out 0.5 m.
    let south = corners(&reading.meshes[&Id(11)]);

    assert_eq!(south[1][2], 8500);
    assert_eq!(south[2][2], 8500);
    assert_eq!(south[0][1], south[3][1]);
    assert_eq!(south[0][1], corners(&reading.meshes[&Id(7)])[3][1]);
    // Both faces and both gable walls changed, the eave walls did not.
    assert_eq!(
        reading.meshes.keys().copied().collect::<Vec<_>>(),
        [7, 9, 11, 12].map(Id)
    );
}

#[test]
fn a_typed_pitch_is_stored_on_its_face_alone_and_drops_the_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    set(&mut engine, 11, 30.0).unwrap();

    let saved = engine.save().unwrap();
    let recipe = before.find(r#","recipe""#).unwrap();

    assert_eq!(
        saved,
        before[..recipe].replacen(
            r#"{"id":11,"pitch":45.0,"baseEdge":8}"#,
            r#"{"id":11,"pitch":30.0,"baseEdge":8}"#,
            1
        ) + "}]}}"
    );
}

#[test]
fn a_face_without_a_base_edge_takes_no_pitch() {
    let (mut engine, _) = placed(ReadyRoof::Flachdach);
    let before = engine.save().unwrap();

    assert_eq!(
        set(&mut engine, 11, 30.0),
        Err(Refusal {
            code: Code::NoBaseEdge,
            ids: vec![Id(11)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_pitch_of_no_face_or_no_slope_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        set(&mut engine, 8, 30.0),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(8)]
        })
    );

    for pitch in [0.0, -5.0, 90.0, f64::NAN] {
        assert_eq!(
            set(&mut engine, 11, pitch),
            Err(Refusal {
                code: Code::InvalidNumber,
                ids: vec![]
            })
        );
    }
}

#[test]
fn a_document_whose_face_is_not_pitched_from_a_base_edge_or_level_at_a_height_is_refused() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let face = r#"{"id":11,"pitch":45.0,"baseEdge":8}"#;
    let refusal = |to: &str, code| {
        assert_eq!(
            Engine::default().load(&engine.save().unwrap().replacen(face, to, 1)),
            Err(Refusal {
                code,
                ids: vec![Id(11)]
            })
        );
    };

    refusal(r#"{"id":11,"pitch":45.0}"#, Code::MalformedDocument);
    refusal(
        r#"{"id":11,"pitch":45.0,"baseEdge":8,"height":3.0}"#,
        Code::MalformedDocument,
    );
    refusal(
        r#"{"id":11,"pitch":90.0,"baseEdge":8}"#,
        Code::InvalidNumber,
    );
    refusal(r#"{"id":11,"pitch":0.0,"baseEdge":8}"#, Code::InvalidNumber);
    refusal(r#"{"id":11,"pitch":5.0,"height":3.0}"#, Code::InvalidNumber);
}
