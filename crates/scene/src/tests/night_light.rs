//! An opening's night light (ADR 35 *Night light per opening*): a glass opening's `light`, set
//! through `set`, saved, read and copied with it.
//!
//! The Satteldach of `placed`: the south wall, edge 8, runs east for 10 m under a 3 m eave.

use serde_json::json;

use super::balconies::balcony;
use super::openings::{apply, opening, read, refused, window};
use super::placed;
use super::set::set;
use crate::{Code, Duplicate, Engine, Id, Operation, ReadyRoof};

/// The Satteldach with a window on its south wall, 13, 2 m along.
fn windowed() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    engine
}

#[test]
fn a_glass_opening_is_lit_automatically_until_set_and_cleared_back() {
    let mut engine = windowed();
    let before = engine.save().unwrap();

    assert_eq!(read(&engine, 13)["light"], json!("auto"));

    set(&mut engine, &[13], "light", Some(r#""on""#)).unwrap();

    assert_eq!(read(&engine, 13)["light"], json!("on"));
    assert!(engine.save().unwrap().contains(r#""light":"on""#));

    set(&mut engine, &[13], "light", Some(r#""off""#)).unwrap();

    assert_eq!(read(&engine, 13)["light"], json!("off"));

    set(&mut engine, &[13], "light", None).unwrap();

    assert_eq!(read(&engine, 13)["light"], json!("auto"));
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_garage_door_a_balcony_or_a_part_has_no_light_to_set() {
    let mut engine = windowed();

    // A garage door, 14, on the west wall; a balcony, 15, on the north one.
    apply(&mut engine, &opening("garageDoor", 7, 1.0, &json!({}))).unwrap();
    apply(&mut engine, &balcony(10, 2.0, &json!({}))).unwrap();

    let before = engine.save().unwrap();

    assert_eq!(read(&engine, 14).get("light"), None);
    assert_eq!(
        set(&mut engine, &[13, 14, 15, 2], "light", Some(r#""on""#)),
        refused(Code::WrongKind, &[14, 15, 2])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_copy_of_an_opening_keeps_its_light() {
    let mut engine = windowed();

    set(&mut engine, &[13], "light", Some(r#""off""#)).unwrap();
    engine
        .apply(&Operation::Duplicate(Duplicate { ids: vec![Id(13)] }))
        .unwrap();

    assert_eq!(read(&engine, 14)["light"], json!("off"));
}
