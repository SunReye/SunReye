//! Resize's eave-height handle (ADR 31): a part's walls' top, its faces keeping their pitch.

use super::draw_rectangle::beside;
use super::r#move::drawn;
use super::place_dormer::{dormer, on_a_satteldach};
use super::resize::resize;
use super::{close, face, heights, placed};
use crate::{
    Answer, Code, Engine, Id, ImportBuilding, Operation, ReadyDormer, ReadyRoof, Refusal, Resize,
};

fn refusal(code: Code, ids: &[u64]) -> Refusal {
    Refusal {
        code,
        ids: ids.iter().map(|&id| Id(id)).collect(),
    }
}

/// The part `part` of building 1 with its eaves at `value` metres.
fn raised(engine: &mut Engine, part: u64, value: f64) -> Result<Answer, Refusal> {
    engine.apply(&resize(&format!(
        r#""id":1,"handle":"eaveHeight","part":{part},"value":{value}"#
    )))
}

#[test]
fn a_level_roof_goes_up_with_its_parts_eaves() {
    let mut engine = drawn();
    let before = engine.save().unwrap();
    let answer = raised(&mut engine, 2, 4.0).unwrap();

    close(heights(&answer.changed, 2).0, 4.0);
    close(heights(&answer.changed, 2).1, 4.0);
    assert_eq!(
        engine.save().unwrap(),
        before
            .replace(r#""eaveHeight":2.5"#, r#""eaveHeight":4.0"#)
            .replace(r#""height":2.5"#, r#""height":4.0"#)
    );
}

#[test]
fn a_ready_roof_is_made_again_from_its_recipe_with_eaves_and_top_gone_as_far() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let answer = raised(&mut engine, 2, 4.5).unwrap();

    // Eaves from 3 m to 4.5 m: the ridge goes from 7 m to 8.5 m, and every id stays.
    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    close(heights(&answer.changed, 2).0, 4.5);
    close(heights(&answer.changed, 2).1, 8.5);
    assert_eq!(
        engine.save().unwrap(),
        before
            .replace(r#""eaveHeight":3.0"#, r#""eaveHeight":4.5"#)
            .replace(r#""top":7.0"#, r#""top":8.5"#)
    );
    assert!(before.contains(r#""generator":"readyRoof""#));

    for id in [11, 12] {
        close(face(&engine.read(&[Id(id)]).unwrap(), id).0, 45.0);
    }
}

#[test]
fn a_roof_without_a_recipe_keeps_its_pitches_and_takes_its_ridge_along() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let steeper = r#"{"op":"setPitch","face":11,"pitch":60.0}"#;

    // A typed pitch drops the recipe.
    engine
        .apply(&serde_json::from_str(steeper).unwrap())
        .unwrap();

    let before = engine.save().unwrap();
    let ridge = heights(&engine.read(&[Id(2)]).unwrap(), 2).1;
    let answer = raised(&mut engine, 2, 2.0).unwrap();

    close(heights(&answer.changed, 2).0, 2.0);
    close(heights(&answer.changed, 2).1, ridge - 1.0);
    close(face(&engine.read(&[Id(11)]).unwrap(), 11).0, 60.0);
    close(face(&engine.read(&[Id(12)]).unwrap(), 12).0, 45.0);
    assert_eq!(
        engine.save().unwrap(),
        before.replace(r#""eaveHeight":3.0"#, r#""eaveHeight":2.0"#)
    );
    assert!(!before.contains("recipe"));
}

#[test]
fn any_part_of_a_ready_roof_of_several_lifts_the_whole_roof() {
    // A Schleppdach's gabled part 2 has its eaves a third of the way up, at 4⅓ m; the part
    // its south face is dragged on over, part 13, at 3 m.
    let (mut engine, _) = placed(ReadyRoof::Schleppdach);
    let parts = |engine: &Engine| {
        let reading = engine.read(&[Id(2), Id(13)]).unwrap();

        [heights(&reading, 2), heights(&reading, 13)]
    };
    let [gabled, dragged] = parts(&engine);

    close(dragged.0, 3.0);
    raised(&mut engine, 13, 3.5).unwrap();

    let [lifted, low] = parts(&engine);

    close(low.0, 3.5);
    close(lifted.0, gabled.0 + 0.5);
    close(lifted.1, gabled.1 + 0.5);
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""eaveHeight":3.5,"top":7.5"#)
    );
}

#[test]
fn a_dormers_eaves_go_down_to_its_face_and_no_further() {
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Satteldachgaube, Some(1.0)));
    let ridge = heights(&engine.read(&[Id(13)]).unwrap(), 13).1;
    let answer = raised(&mut engine, 13, 0.0).unwrap();

    close(heights(&answer.changed, 13).0, 0.0);
    close(heights(&answer.changed, 13).1, ridge - 1.0);
    assert_eq!(
        raised(&mut engine, 13, -0.5),
        Err(refusal(Code::InvalidNumber, &[]))
    );
}

#[test]
fn eaves_on_the_ground_or_under_it_and_a_height_that_is_no_number_are_refused() {
    for value in [0.0, -1.0, f64::NAN, f64::INFINITY] {
        let mut engine = drawn();
        let before = engine.save().unwrap();
        let raised = Resize::EaveHeight {
            id: Id(1),
            part: Id(2),
            value,
        };

        assert_eq!(
            engine.apply(&Operation::Resize(raised)),
            Err(refusal(Code::InvalidNumber, &[])),
            "{value}"
        );
        assert_eq!(engine.save().unwrap(), before);
    }
}

#[test]
fn a_part_that_is_none_of_the_buildings_is_refused() {
    let mut engine = drawn();

    engine.apply(&beside(6.0)).unwrap();

    // No such element; a face; another building's part.
    assert_eq!(
        raised(&mut engine, 99, 3.0),
        Err(refusal(Code::UnknownId, &[99]))
    );
    assert_eq!(
        raised(&mut engine, 11, 3.0),
        Err(refusal(Code::WrongKind, &[11]))
    );
    assert_eq!(
        raised(&mut engine, 13, 3.0),
        Err(refusal(Code::WrongKind, &[13]))
    );
}

#[test]
fn a_part_under_a_fixed_face_keeps_its_eaves() {
    // A face that leans: no base edge and pitch give it, so it is kept fixed, face 11.
    let leaning = [
        [0.0, 3.5, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 0.0],
        [0.0, 7.0, 0.0],
    ];
    let model = ImportBuilding {
        wall_line: vec![[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
        eave_height: 3.0,
        faces: vec![leaning.to_vec()],
    };
    let mut engine = Engine::default();

    engine.apply(&Operation::ImportBuilding(model)).unwrap();

    let before = engine.save().unwrap();

    assert!(before.contains("fixedFaces"));
    assert_eq!(
        raised(&mut engine, 2, 4.0),
        Err(refusal(Code::FixedFace, &[11]))
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_drag_of_the_eaves_is_one_step_that_undo_takes_back() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);
    let before = engine.save().unwrap();
    let at = |value: f64| {
        resize(&format!(
            r#""id":1,"handle":"eaveHeight","part":2,"value":{value}"#
        ))
    };

    engine.begin(&at(3.0)).unwrap();
    engine.preview(&at(3.4)).unwrap();
    engine.preview(&at(5.0)).unwrap();
    engine.commit().unwrap();
    close(heights(&engine.read(&[Id(2)]).unwrap(), 2).0, 5.0);
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
}
