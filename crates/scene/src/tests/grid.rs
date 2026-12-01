//! The grid object (ADR 34 *The grid object and flow lines*, #983): the grid connection, an
//! equipment object on the ground naming no device, one in every scene with a building. Until
//! moved the engine stands it on the free ground nearest the first building and stores nothing.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z from the origin.

use serde_json::{Value, json};

use super::obstacles::saved;
use super::openings::{apply, read, refused};
use super::pick::down;
use super::{placed, reloads};
use crate::{Code, Engine, Id, Kind, ReadyRoof};

/// The grid object's id: always the same, as nothing is stored for it until moved.
const GRID: u64 = 0;

/// The elements of `engine` that are a grid object.
fn grids(engine: &Engine) -> Vec<Value> {
    engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == Kind::Grid)
        .map(|element| json!(element))
        .collect()
}

/// Whether `middle` lies clear of the house's wall line, by 20 cm, to one side.
fn outside([x, z]: [f64; 2]) -> bool {
    !(-0.2..=10.2).contains(&x) || !(-0.2..=8.2).contains(&z)
}

fn middle(engine: &Engine) -> [f64; 2] {
    let value = read(engine, GRID);

    [0, 1].map(|at| value["middle"][at].as_f64().unwrap())
}

#[test]
fn a_scene_with_a_building_has_one_grid_object_on_the_free_ground_nearest_it_storing_nothing() {
    let mut empty = Engine::default();

    assert_eq!(grids(&empty), Vec::<Value>::new());
    apply(
        &mut empty,
        &json!({"op": "add", "object": {"kind": "carPlace"}, "place": {"ground": [0.0, 0.0]}}),
    )
    .unwrap();
    assert_eq!(grids(&empty), Vec::<Value>::new());

    let (engine, answer) = placed(ReadyRoof::Satteldach);
    let value = read(&engine, GRID);

    assert!(answer.changed.meshes.contains_key(&Id(GRID)));
    assert_eq!(
        grids(&engine),
        [json!({"id": 0, "kind": "grid", "building": 0})]
    );
    assert_eq!(
        (&value["kind"], &value["equipment"], value.get("device")),
        (&json!("groundEquipment"), &json!("grid"), None)
    );
    assert_eq!(
        [&value["width"], &value["height"], &value["depth"]],
        [&json!(0.5), &json!(1.1), &json!(0.3)]
    );
    assert!(outside(middle(&engine)), "{value}");
    // Within a metre of the house: the free ground nearest its middle.
    let [x, z] = middle(&engine);
    assert!(
        (-1.5..=11.5).contains(&x) && (-1.5..=9.5).contains(&z),
        "{value}"
    );
    assert!(!engine.save().unwrap().contains("grid"));
    reloads(&engine);
}

#[test]
fn a_document_saved_before_loads_unchanged_and_shows_one() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let document = engine.save().unwrap();
    let mut loaded = Engine::default();
    let answer = loaded.load(&document).unwrap();

    assert!(answer.created.contains(&Id(GRID)));
    assert_eq!(grids(&loaded).len(), 1);
    assert_eq!(loaded.save().unwrap(), document);
}

#[test]
fn a_document_giving_another_object_its_id_is_refused() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let document = engine.save().unwrap();
    let taken = document.replacen(r#""id":1,"#, r#""id":0,"#, 1);

    assert_ne!(taken, document);
    assert_eq!(
        Engine::default().load(&taken).unwrap_err().code,
        Code::DuplicateId
    );
}

#[test]
fn until_moved_it_follows_its_building_and_once_moved_or_turned_its_place_is_stored() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = middle(&engine);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [20.0, 0.0]}),
    )
    .unwrap();
    assert_eq!(middle(&engine), [before[0] + 20.0, before[1]]);
    assert!(!engine.save().unwrap().contains("grid"));

    let at = middle(&engine);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [GRID], "offset": [0.0, -3.0]}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [GRID], "centre": [at[0], at[1] - 3.0], "angle": 90.0}),
    )
    .unwrap();

    let stored = saved(&engine);

    assert_eq!(stored[0]["equipment"], json!("grid"));
    assert_eq!(stored[0]["id"], json!(0));
    assert_eq!(stored[0]["rotation"], json!(90.0));
    assert_eq!(stored[0].get("device"), None);
    reloads(&engine);

    // Moved, it stays where it was put when its building moves.
    let put = middle(&engine);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [-20.0, 0.0]}),
    )
    .unwrap();
    assert_eq!(middle(&engine), put);

    // Undone to before it was moved, it is the engine's to place again, and stored nowhere.
    for _ in 0..3 {
        engine.undo().unwrap();
    }

    assert!(!engine.save().unwrap().contains("grid"));
}

#[test]
fn delete_refuses_it_and_deleting_the_last_building_takes_it_in_one_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [GRID], "offset": [0.0, -3.0]}),
    )
    .unwrap();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [GRID]})),
        refused(Code::GridStays, &[GRID])
    );
    assert_eq!(
        apply(&mut engine, &json!({"op": "delete", "ids": [1, GRID]})),
        refused(Code::GridStays, &[GRID])
    );

    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert!(answer.deleted.contains(&Id(GRID)));
    assert_eq!(grids(&engine), Vec::<Value>::new());
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
    assert_eq!(grids(&engine).len(), 1);
}

#[test]
fn it_is_never_copied_added_or_resized_and_a_ray_strikes_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let [x, z] = middle(&engine);

    assert_eq!(
        apply(&mut engine, &json!({"op": "duplicate", "ids": [GRID]})),
        refused(Code::WrongKind, &[GRID])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "add", "object": {"kind": "equipment", "equipment": "grid", "device": 1},
                "place": {"ground": [-20.0, -20.0]}}),
        ),
        refused(Code::WrongKind, &[])
    );
    assert_eq!(
        engine.apply(&super::resize::resize(
            r#""id":0,"handle":"width","value":0.8"#
        )),
        refused(Code::WrongKind, &[GRID])
    );

    let hit = engine.pick(&down(x, z)).unwrap().unwrap();

    assert_eq!((json!(hit.kind), hit.id), (json!("grid"), Id(GRID)));
}

#[test]
fn duplicate_leaves_it_out_of_a_selection_with_more() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": [1, GRID]})).unwrap();

    assert!(!answer.created.contains(&Id(GRID)));
    assert_eq!(grids(&engine).len(), 1);
    assert_eq!(
        engine
            .elements()
            .iter()
            .filter(|element| element.kind == Kind::Building)
            .count(),
        2
    );
}
