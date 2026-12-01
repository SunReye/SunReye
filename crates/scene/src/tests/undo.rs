use super::draw_rectangle::{beside, rectangle};
use super::r#move::{drawn, moved};
use crate::{Code, Engine, Id, Refusal};

const EMPTY: &str = r#"{"version":1,"nextId":1,"scene":{"buildings":[]}}"#;

fn refusal(code: Code) -> Result<crate::Answer, Refusal> {
    Err(Refusal { code, ids: vec![] })
}

#[test]
fn undo_takes_back_one_step_and_redo_gives_it_again() {
    let mut engine = drawn();
    let first = engine.save().unwrap();

    engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();

    let second = engine.save().unwrap();

    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), first);

    engine.redo().unwrap();
    assert_eq!(engine.save().unwrap(), second);
}

#[test]
fn undo_and_redo_answer_as_the_operation_that_would_do_the_same() {
    let mut engine = drawn();
    let there = engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();
    let back = engine.undo().unwrap();

    assert_eq!(back.created, []);
    assert_eq!(back.deleted, []);
    // The grid object follows its building back.
    assert_eq!(
        back.changed.meshes,
        drawn().read(&[Id(0), Id(1)]).unwrap().meshes
    );
    assert_eq!(
        back.changed.derived,
        drawn()
            .read(&[Id(0), Id(3), Id(4), Id(5), Id(6)])
            .unwrap()
            .derived
    );
    assert_eq!(engine.redo().unwrap(), there);
}

#[test]
fn undoing_a_drawing_deletes_its_ids_and_redo_creates_the_same_ones() {
    let mut engine = drawn();
    let drawing = engine.apply(&beside(10.0)).unwrap();
    let undone = engine.undo().unwrap();

    assert_eq!(undone.deleted, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(undone.created, []);
    assert_eq!(undone.changed.meshes.len(), 0);
    assert_eq!(engine.redo().unwrap(), drawing);
}

#[test]
fn an_id_is_never_reused_after_undo() {
    let mut engine = drawn();

    engine.undo().unwrap();

    // The scene is back, the counter is not.
    assert_eq!(
        engine.save().unwrap(),
        r#"{"version":1,"nextId":12,"scene":{"buildings":[]}}"#
    );
    assert_eq!(
        engine.apply(&rectangle()).unwrap().created,
        std::iter::once(0)
            .chain(12..=22)
            .map(Id)
            .collect::<Vec<_>>()
    );
}

#[test]
fn a_new_step_after_an_undo_drops_what_could_be_redone() {
    let mut engine = drawn();

    engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.undo().unwrap();
    engine.apply(&moved(&[1], [0.0, 1.0])).unwrap();

    assert_eq!(engine.redo(), refusal(Code::NothingToRedo));
}

#[test]
fn with_no_step_to_take_back_or_give_again_undo_and_redo_are_refused() {
    let mut engine = Engine::default();

    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
    assert_eq!(engine.redo(), refusal(Code::NothingToRedo));

    engine.apply(&rectangle()).unwrap();
    engine.undo().unwrap();

    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
    assert_eq!(engine.save().unwrap().replace("12", "1"), EMPTY);
}

#[test]
fn a_refused_operation_is_no_step() {
    let mut engine = drawn();

    engine.apply(&moved(&[40], [1.0, 0.0])).unwrap_err();
    engine.undo().unwrap();

    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
}

#[test]
fn the_last_200_steps_are_kept() {
    let mut engine = drawn();

    for _ in 0..201 {
        engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();
    }

    for _ in 0..200 {
        engine.undo().unwrap();
    }

    // The drawing and the first move are past taking back.
    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#"{"id":3,"x":5.0,"z":-3.0}"#)
    );

    for _ in 0..200 {
        engine.redo().unwrap();
    }

    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#"{"id":3,"x":205.0,"z":-3.0}"#)
    );
}

#[test]
fn loading_a_document_forgets_the_steps_before_it() {
    let mut engine = drawn();
    let saved = engine.save().unwrap();

    engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.undo().unwrap();
    engine.load(&saved).unwrap();

    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
    assert_eq!(engine.redo(), refusal(Code::NothingToRedo));
}
