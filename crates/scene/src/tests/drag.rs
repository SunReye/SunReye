use super::draw_rectangle::{beside, rectangle};
use super::r#move::{drawn, moved, points};
use crate::{Answer, Code, DrawLine, DrawRectangle, Engine, Id, Operation, Refusal};

/// A saved document's scene and its id counter, apart: a cancelled drag leaves the first as it
/// was and the second no lower.
pub(super) fn counted(document: &str) -> (serde_json::Value, u64) {
    let mut document: serde_json::Value = serde_json::from_str(document).unwrap();
    let counter = document["nextId"].take().as_u64().unwrap();

    (document, counter)
}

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

    // The first building goes back, the second moves: both are to draw again, and the grid
    // object by the first.
    let answer = engine.preview(&moved(&[12], [1.0, 0.0])).unwrap();

    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [0, 7, 8, 9, 10, 11, 18, 19, 20, 21, 22].map(Id)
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
fn a_cancelled_drag_leaves_the_saved_document_as_it_was_but_for_a_counter_no_lower() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.begin(&drawing([14.0, 5.0])).unwrap();
    engine.preview(&drawing([16.0, 7.0])).unwrap();

    let answer = engine.cancel().unwrap();
    let ((scene, counter), (after, risen)) = (counted(&before), counted(&engine.save().unwrap()));

    assert_eq!(after, scene);
    assert!(risen >= counter, "{risen} is under {counter}");
    assert_eq!(answer.deleted, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.changed.meshes.len(), 0);
}

#[test]
fn no_id_a_cancelled_drag_showed_is_given_out_again() {
    let mut engine = drawn();
    let mut shown = engine.begin(&drawing([14.0, 5.0])).unwrap().created;

    shown.extend(engine.preview(&drawing([16.0, 7.0])).unwrap().created);
    engine.cancel().unwrap();

    let created = engine.apply(&beside(20.0)).unwrap().created;

    assert_eq!(shown, (12..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(created, (23..=33).map(Id).collect::<Vec<_>>());
}

#[test]
fn no_id_an_earlier_preview_showed_is_given_out_again_after_a_smaller_one() {
    let mut engine = Engine::default();
    let line = |points: &[[f64; 2]]| {
        Operation::DrawLine(DrawLine {
            points: points.to_vec(),
        })
    };

    engine.begin(&line(&[[0.0, 0.0], [1.0, 0.0]])).unwrap();

    // Two lines more than the drag began with, then back to the one.
    let longer = line(&[[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]);
    let shown = engine.preview(&longer).unwrap().created;

    engine.preview(&line(&[[0.0, 0.0], [2.0, 0.0]])).unwrap();
    engine.cancel().unwrap();

    let created = engine.apply(&rectangle()).unwrap().created;

    assert_eq!(shown.len(), 4);
    // The grid object keeps its own id.
    assert!(
        created
            .iter()
            .filter(|id| id.0 != 0)
            .all(|id| !shown.contains(id) && id.0 > 4)
    );
}

#[test]
fn a_committed_drag_keeps_the_counter_past_every_id_its_previews_showed() {
    let mut engine = Engine::default();
    let line = |points: &[[f64; 2]]| {
        Operation::DrawLine(DrawLine {
            points: points.to_vec(),
        })
    };

    engine.begin(&line(&[[0.0, 0.0], [1.0, 0.0]])).unwrap();

    let longer = line(&[[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]);
    let shown = engine.preview(&longer).unwrap().created;

    engine.preview(&line(&[[0.0, 0.0], [2.0, 0.0]])).unwrap();
    engine.commit().unwrap();

    assert_eq!(shown, [5, 6, 7, 8].map(Id));
    assert_eq!(counted(&engine.save().unwrap()).1, 9);
}

#[test]
fn a_cancelled_move_answers_with_the_meshes_back_in_place_and_is_no_step() {
    let mut engine = drawn();
    let before = engine.save().unwrap();

    engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();

    let answer = engine.cancel().unwrap();

    assert_eq!(
        answer.changed.meshes,
        drawn().read(&[Id(0), Id(1)]).unwrap().meshes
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
