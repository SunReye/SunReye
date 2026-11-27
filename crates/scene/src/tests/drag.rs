use super::draw_rectangle::{beside, rectangle};
use super::r#move::{drawn, moved, points};
use crate::{Answer, Code, DrawRectangle, Id, Operation, Refusal};

fn refusal(code: Code) -> Result<Answer, Refusal> {
    Err(Refusal { code, ids: vec![] })
}

fn drawing(far: [f64; 2]) -> Operation {
    Operation::DrawRectangle(DrawRectangle {
        corners: [[10.0, 0.0], far],
        eave_height: 3.0,
    })
}

#[test]
fn beginning_a_drag_answers_as_its_operation_does() {
    let mut engine = drawn();

    assert_eq!(
        engine.begin(&moved(&[1], [1.0, 0.0])),
        drawn().apply(&moved(&[1], [1.0, 0.0]))
    );
}

#[test]
fn a_preview_runs_its_arguments_on_the_scene_from_before_the_drag() {
    let mut engine = drawn();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.preview(&moved(&[1], [2.0, 0.0])).unwrap();
    engine.preview(&moved(&[1], [3.0, 1.0])).unwrap();
    engine.commit().unwrap();

    // Moved by the last offset, not by the three one after the other.
    assert_eq!(engine.save().unwrap(), {
        let mut once = drawn();

        once.apply(&moved(&[1], [3.0, 1.0])).unwrap();
        once.save().unwrap()
    });
}

#[test]
fn a_preview_answers_with_what_changed_since_the_one_shown_before() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();
    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();

    // The first building goes back, the second moves: both are to draw again.
    let answer = engine.preview(&moved(&[12], [1.0, 0.0])).unwrap();

    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [7, 8, 9, 10, 11, 18, 19, 20, 21, 22].map(Id)
    );
    assert_eq!(
        answer.changed.meshes[&Id(11)].positions,
        [
            4.3, 2.5, -3.3, -0.3, 2.5, -3.3, -0.3, 2.5, 0.3, 4.3, 2.5, 0.3
        ]
    );

    let same = engine.preview(&moved(&[12], [1.0, 0.0])).unwrap();

    assert_eq!(same, Answer::default());
}

#[test]
fn a_refused_preview_keeps_the_last_valid_one_and_returns_the_refusal() {
    let mut engine = drawn();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.preview(&moved(&[1], [2.0, 0.0])).unwrap();

    assert_eq!(
        engine.preview(&moved(&[1], [f64::NAN, 0.0])),
        refusal(Code::InvalidNumber)
    );

    // The drag goes on from the last valid preview, which the same arguments leave as it is,
    // and commits it.
    assert_eq!(
        engine.preview(&moved(&[1], [2.0, 0.0])).unwrap(),
        Answer::default()
    );
    engine.commit().unwrap();
    assert_eq!(engine.save().unwrap(), {
        let mut once = drawn();

        once.apply(&moved(&[1], [2.0, 0.0])).unwrap();
        once.save().unwrap()
    });
}

#[test]
fn a_committed_drag_is_one_undo_step() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.preview(&moved(&[1], [2.0, 0.0])).unwrap();
    engine.preview(&moved(&[1], [3.0, 0.0])).unwrap();

    // Committing changes nothing a host has not drawn.
    assert_eq!(engine.commit().unwrap(), Answer::default());

    let after = engine.save().unwrap();

    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);

    engine.redo().unwrap();
    assert_eq!(engine.save().unwrap(), after);
}

#[test]
fn a_cancelled_drag_leaves_the_saved_document_byte_identical() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.begin(&drawing([14.0, 5.0])).unwrap();
    engine.preview(&drawing([16.0, 7.0])).unwrap();

    let answer = engine.cancel().unwrap();

    // The id counter included: the drawn ids were never the scene's.
    assert_eq!(engine.save().unwrap(), before);
    assert_eq!(answer.deleted, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.changed.meshes.len(), 0);
}

#[test]
fn a_cancelled_move_answers_with_the_meshes_back_in_place_and_is_no_step() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();

    let answer = engine.cancel().unwrap();

    assert_eq!(
        answer.changed.meshes,
        drawn().read(&[Id(1)]).unwrap().meshes
    );
    assert_eq!(engine.save().unwrap(), before);

    // The one step is the drawing.
    engine.undo().unwrap();
    assert_eq!(engine.undo(), refusal(Code::NothingToUndo));
}

#[test]
fn a_dragged_drawing_keeps_its_ids_from_preview_to_preview() {
    let mut engine = drawn();
    let begun = engine.begin(&drawing([14.0, 5.0])).unwrap();
    let previewed = engine.preview(&drawing([16.0, 7.0])).unwrap();

    assert_eq!(begun.created, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(previewed.created, []);
    assert_eq!(previewed.deleted, []);
    assert_eq!(previewed.changed.meshes.len(), 5);

    engine.commit().unwrap();

    assert!(
        engine
            .save()
            .unwrap()
            .starts_with(r#"{"version":1,"nextId":23,"#)
    );
    assert_eq!(
        engine.apply(&beside(20.0)).unwrap().created,
        (23..=33).map(Id).collect::<Vec<_>>()
    );
}

#[test]
fn only_one_drag_runs_and_every_other_call_is_refused_meanwhile() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.apply(&moved(&[1], [0.0, 1.0])).unwrap();
    engine.undo().unwrap();
    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();

    assert_eq!(
        engine.begin(&moved(&[1], [5.0, 0.0])),
        refusal(Code::DragRunning)
    );
    assert_eq!(engine.apply(&rectangle()), refusal(Code::DragRunning));
    assert_eq!(engine.load(&before), refusal(Code::DragRunning));
    assert_eq!(engine.undo(), refusal(Code::DragRunning));
    assert_eq!(engine.redo(), refusal(Code::DragRunning));
    assert_eq!(
        engine.read(&[Id(1)]),
        Err(Refusal {
            code: Code::DragRunning,
            ids: vec![]
        })
    );
    // A save mid-drag would write a scene no step stands for.
    assert_eq!(engine.save(), Err(Refusal::of(Code::DragRunning)));

    engine.cancel().unwrap();

    // Nothing of the refused calls took hold, and the step taken back is still there.
    assert_eq!(engine.save().unwrap(), before);
    engine.redo().unwrap();
    engine.read(&[Id(1)]).unwrap();
}

#[test]
fn without_a_drag_preview_commit_and_cancel_are_refused() {
    let mut engine = drawn();

    assert_eq!(
        engine.preview(&moved(&[1], [1.0, 0.0])),
        refusal(Code::NoDrag)
    );
    assert_eq!(engine.commit(), refusal(Code::NoDrag));
    assert_eq!(engine.cancel(), refusal(Code::NoDrag));
    assert_eq!(engine.save().unwrap(), drawn().save().unwrap());

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();
    engine.commit().unwrap();

    assert_eq!(engine.commit(), refusal(Code::NoDrag));
}

#[test]
fn a_refused_begin_begins_no_drag() {
    let mut engine = drawn();

    assert_eq!(
        engine.begin(&moved(&[40], [1.0, 0.0])),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(40)]
        })
    );
    assert_eq!(engine.cancel(), refusal(Code::NoDrag));
    engine.apply(&moved(&[1], [1.0, 0.0])).unwrap();
}

#[test]
fn a_preview_of_another_operation_than_the_drags_is_refused() {
    let mut engine = drawn();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();

    assert_eq!(engine.preview(&rectangle()), refusal(Code::OtherOperation));

    engine.commit().unwrap();

    assert!(points(&engine).starts_with(r#"[{"id":3,"x":5.0,"z":-3.0}"#));
    assert!(
        engine
            .save()
            .unwrap()
            .starts_with(r#"{"version":1,"nextId":12,"#)
    );
}
