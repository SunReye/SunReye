//! An opening's night light (ADR 35 *Night light per opening*): a glass opening's `light`, set
//! through `set`, saved, read and copied with it, and which panes glow (ADR 35 *Night*): the
//! engine names a lit pane's finish, the host lights it with the night.
//!
//! The Satteldach of `placed`: the south wall, edge 8, runs east for 10 m under a 3 m eave.

use serde_json::json;

use super::balconies::balcony;
use super::opening_look::finishes;
use super::openings::{apply, opening, read, refused, window};
use super::placed;
use super::set::set;
use crate::{Code, Duplicate, Engine, Finish, Id, Operation, ReadyRoof};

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

/// What the runs of opening `id`'s mesh are drawn as.
fn drawn(engine: &Engine, id: u64) -> Vec<Finish> {
    finishes(&engine.read(&[Id(id)]).unwrap().meshes[&Id(id)])
}

#[test]
fn on_auto_a_front_doors_fanlight_glows_unless_set_dark_and_a_garage_door_never() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &opening("frontDoor", 8, 2.0, &json!({}))).unwrap();
    apply(&mut engine, &opening("garageDoor", 8, 5.0, &json!({}))).unwrap();

    assert_eq!(
        drawn(&engine, 13),
        [Finish::Frame, Finish::Lit, Finish::Leaf]
    );
    assert_eq!(drawn(&engine, 14), [Finish::Frame, Finish::Leaf]);

    let dark = set(&mut engine, &[13], "light", Some(r#""off""#)).unwrap();

    // Set dark, its mesh is drawn again with plain glass.
    assert_eq!(
        finishes(&dark.changed.meshes[&Id(13)]),
        [Finish::Frame, Finish::Glass, Finish::Leaf]
    );
}

/// Whether a window in its usual size on the wall over `edge`, `offset` metres along, glows on
/// auto; the scene is left as it was.
fn glows(engine: &mut Engine, edge: u64, offset: f64) -> bool {
    let answer = apply(engine, &window(edge, offset)).unwrap();
    let id = answer.created[0];
    let lit = finishes(&answer.changed.meshes[&id]).contains(&Finish::Lit);

    engine.undo().unwrap();

    lit
}

#[test]
fn on_auto_about_three_windows_in_five_glow_the_same_ones_on_every_draw() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // Every 10 cm along the south and the north wall, each 10 m long.
    let places: Vec<(u64, f64)> = [8, 10]
        .into_iter()
        .flat_map(|edge| (0..=88).map(move |step| (edge, f64::from(step) / 10.0)))
        .collect();
    let first: Vec<bool> = places
        .iter()
        .map(|&(edge, at)| glows(&mut engine, edge, at))
        .collect();
    let again: Vec<bool> = places
        .iter()
        .map(|&(edge, at)| glows(&mut engine, edge, at))
        .collect();
    let lit = first.iter().filter(|&&lit| lit).count();
    let share =
        f64::from(u32::try_from(lit).unwrap()) / f64::from(u32::try_from(first.len()).unwrap());

    assert_eq!(first, again);
    assert!((0.5..=0.7).contains(&share), "{share}");
}

#[test]
fn a_window_set_lit_glows_and_one_set_dark_never() {
    let mut engine = windowed();

    set(&mut engine, &[13], "light", Some(r#""on""#)).unwrap();

    assert_eq!(drawn(&engine, 13), [Finish::Frame, Finish::Lit]);

    set(&mut engine, &[13], "light", Some(r#""off""#)).unwrap();

    assert_eq!(drawn(&engine, 13), [Finish::Frame, Finish::Glass]);
}

#[test]
fn a_light_set_is_loaded_back_with_its_opening() {
    let mut engine = windowed();

    set(&mut engine, &[13], "light", Some(r#""on""#)).unwrap();

    let saved = engine.save().unwrap();
    let mut loaded = Engine::default();

    loaded.load(&saved).unwrap();

    assert_eq!(read(&loaded, 13)["light"], json!("on"));
    assert_eq!(drawn(&loaded, 13), [Finish::Frame, Finish::Lit]);
}

#[test]
fn a_light_set_on_a_templates_door_survives_its_recipe_made_again() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "placeTemplate", "template": "detachedHouse", "corner": [0.0, 0.0]}),
    )
    .unwrap();
    // The front door, 13, set dark; then the eaves raised, so the house is made again.
    set(&mut engine, &[13], "light", Some(r#""off""#)).unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 3.5}),
    )
    .unwrap();

    assert_eq!(read(&engine, 13)["opening"], json!("frontDoor"));
    assert_eq!(read(&engine, 13)["light"], json!("off"));
}
