//! Openings and open parts (ADR 30 *An open part*, ADR 35 *Openings*): an open part has no wall,
//! so none is added, moved or sized on it; one that stood there needs a new place.

use serde_json::json;

use super::openings::{apply, read, refused, window};
use super::placed;
use super::set::set;
use crate::{Code, Id, ReadyRoof};

#[test]
fn an_opening_is_not_added_on_an_open_part_at_a_place_at_a_wall_spot_or_in_a_free_one() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    let before = engine.save().unwrap();
    let object = json!({"kind": "opening", "opening": "window"});
    let spot = json!({"part": 2, "wall": 8, "along": 5.0, "height": 1.5});

    // It names the part: its edges have no wall to show.
    assert_eq!(
        apply(&mut engine, &window(8, 2.0)),
        refused(Code::OpenPart, &[2])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "add", "object": object, "place": {"spot": spot}})
        ),
        refused(Code::OpenPart, &[2])
    );
    // No wall of it has room.
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "add", "object": object, "place": {"on": 1}})
        ),
        refused(Code::NoRoom, &[1])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_part_marked_open_flags_its_openings_and_draws_them_no_more_until_the_mark_is_cleared() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    // The mark goes through for the opening's sake (ADR 30).
    let opened = set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 13)["at"], json!(null));
    assert_eq!(opened.changed.meshes[&Id(13)].indices.len(), 0);
    assert_eq!(engine.read(&[Id(13)]).unwrap().meshes.len(), 0);
    super::reloads(&engine);

    let closed = set(&mut engine, &[2], "open", None).unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    assert_eq!(read(&engine, 13)["at"], json!([2.0, 0.9, 8.0]));
    assert_ne!(closed.changed.meshes[&Id(13)].indices.len(), 0);
}

#[test]
fn an_opening_on_an_open_part_is_neither_moved_nor_sized_and_is_deleted_as_any() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();
    set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13], "offset": [1.0, 0.0]})
        ),
        refused(Code::OpenPart, &[13, 2])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "resize", "id": 13, "handle": "width", "value": 1.0})
        ),
        refused(Code::OpenPart, &[13, 2])
    );

    let deleted = apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();

    assert_eq!(deleted.deleted, [Id(13)]);
}
