//! Edit shape's four operations as drags, and on every roof there is.

use super::delete::deleted;
use super::delete_point::deleted as point_deleted;
use super::drag::counted;
use super::draw_rectangle::{beside, rectangle};
use super::insert_point::inserted;
use super::move_point::moved;
use super::valley::house;
use super::{placed, reloads};
use crate::{Code, Derived, Engine, Id, Operation, ReadyRoof, Refusal};

#[test]
fn a_dragged_point_is_one_step_and_a_refused_preview_keeps_the_last_valid_one() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    engine.begin(&moved(4, [0.0, 9.0])).unwrap();
    engine.preview(&moved(4, [-1.0, 10.0])).unwrap();

    // Carried across the north eave.
    assert_eq!(
        engine.preview(&moved(4, [5.0, -2.0])),
        Err(Refusal {
            code: Code::CrossingFace,
            ids: vec![Id(11), Id(12)]
        })
    );
    engine.commit().unwrap();
    assert_eq!(engine.save().unwrap(), {
        let (mut once, _) = placed(ReadyRoof::Satteldach);

        once.apply(&moved(4, [-1.0, 10.0])).unwrap();
        once.save().unwrap()
    });
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dragged_insert_keeps_its_ids_from_preview_to_preview_and_a_cancel_takes_its_point_back() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    assert_eq!(
        engine.begin(&inserted(8, 2.0)).unwrap().created,
        [13, 14].map(Id)
    );

    let slid = engine.preview(&inserted(8, 4.0)).unwrap();

    assert_eq!((&slid.created, &slid.deleted), (&vec![], &vec![]));
    // The start piece, from the south-west corner to the point slid along.
    assert!(matches!(
        slid.changed.derived[&Id(8)],
        Derived::Edge { length: 4.0, .. }
    ));
    assert_eq!(engine.cancel().unwrap().deleted, [13, 14].map(Id));
    // The shape is back; the counter stays past the ids the drag showed.
    assert_eq!(counted(&engine.save().unwrap()).0, counted(&before).0);
    assert_eq!(counted(&engine.save().unwrap()).1, 15);
}

#[test]
fn an_undone_delete_gives_the_same_ids_back_and_the_next_id_is_still_new() {
    for delete in [point_deleted(5), deleted(&[5]), deleted(&[1])] {
        let mut engine = Engine::default();

        engine.apply(&rectangle()).unwrap();

        let before = engine.save().unwrap();
        let gone = engine.begin(&delete).unwrap().deleted;

        engine.commit().unwrap();
        assert_eq!(engine.undo().unwrap().created, gone);
        assert_eq!(engine.save().unwrap(), before);
        assert_eq!(engine.apply(&beside(10.0)).unwrap().created[0], Id(12));
    }
}

#[test]
fn a_point_moved_to_where_it_is_is_taken_on_every_roof() {
    let roofs = [
        ReadyRoof::Satteldach,
        ReadyRoof::Pultdach,
        ReadyRoof::Flachdach,
        ReadyRoof::Walmdach,
        ReadyRoof::Zeltdach,
    ];
    let corners = [[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]];

    for roof in roofs {
        let (mut engine, _) = placed(roof);
        let before = engine.read(&[Id(1)]);

        for (point, to) in (3..).zip(corners) {
            engine.apply(&moved(point, to)).unwrap();
        }

        // No pitch is solved and no mesh moves: only the recipe is gone.
        assert_eq!(engine.read(&[Id(1)]), before);
        reloads(&engine);
    }

    let mut engine = Engine::default();

    engine.load(&house()).unwrap();

    for (point, to) in (2..).zip([[0, 0], [0, 12], [12, 12], [12, 6], [6, 6], [6, 0]]) {
        let to = to.map(f64::from);

        assert_eq!(
            engine.apply(&moved(point, to)).unwrap().changed,
            crate::Reading::default()
        );
    }
}

#[test]
fn the_operations_are_named_as_a_host_writes_them() {
    let named = |json: &str| serde_json::from_str::<Operation>(json).unwrap();
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for operation in [
        r#"{"op":"movePoint","point":4,"to":[0,9]}"#,
        r#"{"op":"insertPoint","edge":8,"offset":2.5}"#,
        r#"{"op":"deletePoint","point":13}"#,
        r#"{"op":"delete","ids":[11,3]}"#,
    ] {
        engine.apply(&named(operation)).unwrap();
    }

    assert!(serde_json::from_str::<Operation>(r#"{"op":"delete","ids":[1],"all":true}"#).is_err());
}
