//! How an opening is drawn, struck and listed (ADR 35 *Look*, ADR 31): a mesh under its id with
//! what each run of its triangles is drawn as, in front of a wall that is not cut.

use serde_json::json;

use super::openings::{apply, opening, window};
use super::pick::ray;
use super::placed;
use crate::{Element, Finish, Id, Kind, Mesh, OpeningKind, ReadyRoof, Struck};

/// The least and the most of a mesh's corners along x, y and z, in millimetres.
pub(super) fn bounds(mesh: &Mesh) -> [[i64; 2]; 3] {
    let corners = super::corners(mesh);

    [0, 1, 2].map(|axis| {
        let along = corners.iter().map(|corner| corner[axis]);

        [along.clone().min().unwrap(), along.max().unwrap()]
    })
}

pub(super) fn finishes(mesh: &Mesh) -> Vec<Finish> {
    mesh.finishes.iter().map(|run| run.finish).collect()
}

/// Whether `mesh` is a window's: a frame round a pane, lit at night or not.
fn glazed(mesh: &Mesh) -> bool {
    matches!(
        finishes(mesh)[..],
        [Finish::Frame, Finish::Glass | Finish::Lit]
    )
}

/// Whether the runs of `mesh` take all its triangles, whole.
fn run_whole(mesh: &Mesh) -> bool {
    let runs = mesh.finishes.iter();

    runs.clone().all(|run| run.count > 0 && run.count % 3 == 0)
        && runs.map(|run| run.count as usize).sum::<usize>() == mesh.indices.len()
}

#[test]
fn a_window_is_a_clay_frame_on_a_sill_round_glass_and_its_wall_is_not_cut() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // From 2 m to 3.2 m along the south wall, at z = 8, from 0.9 m to 2.3 m up.
    let answer = apply(&mut engine, &window(8, 2.0)).unwrap();
    let mesh = &answer.changed.meshes[&Id(13)];

    // Nothing else is drawn again: the wall behind it stays whole.
    assert_eq!(answer.changed.meshes.keys().collect::<Vec<_>>(), [&Id(13)]);
    assert!(glazed(mesh));
    assert!(run_whole(mesh));
    // Its sill reaches 6 cm past it, 4 cm under it and 12 cm out of the wall.
    assert_eq!(bounds(mesh), [[1940, 3260], [860, 2300], [8000, 8120]]);
    assert_eq!(engine.read(&[Id(13)]).unwrap().meshes[&Id(13)], *mesh);
}

#[test]
fn a_front_door_is_a_leaf_under_a_fanlight_and_a_canopy_and_a_garage_door_a_leaf() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &opening("frontDoor", 8, 2.0, &json!({}))).unwrap();
    apply(&mut engine, &opening("garageDoor", 8, 5.0, &json!({}))).unwrap();
    apply(&mut engine, &opening("frenchWindow", 10, 2.0, &json!({}))).unwrap();

    let read = engine.read(&[Id(1)]).unwrap();
    let [door, garage, french] = [13, 14, 15].map(|id| &read.meshes[&Id(id)]);

    // Its fanlight glows at night, as every front door's does on auto.
    assert_eq!(finishes(door), [Finish::Frame, Finish::Lit, Finish::Leaf]);
    // 1 m by 2.1 m; its canopy 25 cm past it each side, from 12 cm over it, 6 cm thick, 80 cm out.
    assert_eq!(bounds(door), [[1750, 3250], [0, 2280], [8000, 8800]]);
    assert_eq!(finishes(garage), [Finish::Frame, Finish::Leaf]);
    assert_eq!(bounds(garage), [[5000, 7500], [0, 2100], [8000, 8050]]);
    // A French window is glazed as a window is, its pane lit or not by where it sits. The north
    // wall runs west from x = 10.
    assert!(glazed(french));
    assert_eq!(bounds(french)[0], [10000 - 2000 - 1800 - 60, 8000 + 60]);
    assert!([door, garage, french].into_iter().all(run_whole));
}

#[test]
fn an_opening_is_drawn_while_its_wall_stands_and_not_once_it_is_gone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    // The eaves lowered under its upper side: it needs a new place, and still shows where.
    let lowered = json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 2.0});

    apply(&mut engine, &lowered).unwrap();
    assert_eq!(
        bounds(&engine.read(&[Id(13)]).unwrap().meshes[&Id(13)])[1],
        [860, 2300]
    );

    // Its wall deleted: the answer draws it as nothing.
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [8]})).unwrap();

    assert_eq!(answer.changed.meshes[&Id(13)], Mesh::default());
    assert!(engine.read(&[Id(13)]).unwrap().meshes.is_empty());
}

#[test]
fn a_ray_strikes_an_opening_before_its_wall() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &window(8, 2.0)).unwrap();

    // From the south onto the pane, and onto the wall beside it.
    let pane = engine
        .pick(&ray([2.3, 1.5, 20.0], [0.0, 0.0, -1.0]))
        .unwrap()
        .unwrap();
    let wall = engine
        .pick(&ray([4.0, 1.5, 20.0], [0.0, 0.0, -1.0]))
        .unwrap()
        .unwrap();

    assert_eq!(
        (pane.id, pane.kind, pane.building, pane.part, pane.wall_spot),
        (Id(13), Struck::Opening, Id(1), Id(2), None)
    );
    // The pane lies 12 mm out of the wall, as a mesh in single precision has it.
    assert!((pane.at[2] - 8.012).abs() < 1e-6);
    assert_eq!((wall.id, wall.kind), (Id(8), Struck::Wall));
    assert!(wall.wall_spot.is_some());
}

#[test]
fn an_opening_is_listed_with_its_kind_and_its_part() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &opening("garageDoor", 8, 2.0, &json!({}))).unwrap();
    // A wall item that is only a place stays one.
    apply(
        &mut engine,
        &json!({"op": "addWallItem", "part": 2, "edge": 8, "offset": 6.0, "width": 1.0}),
    )
    .unwrap();

    let listed = engine.elements();
    let element = |id: u64, kind: Kind, opening: Option<OpeningKind>| Element {
        id: Id(id),
        kind,
        building: Id(1),
        part: Some(Id(2)),
        standing: None,
        opening,
        obstacle: None,
        name: None,
        field: None,
        device: None,
        roof: None,
        turned_ridge: false,
    };

    assert_eq!(
        listed[13..],
        [
            element(13, Kind::Opening, Some(OpeningKind::GarageDoor)),
            element(14, Kind::WallItem, None),
        ]
    );
    assert_eq!(
        json!(listed[13]),
        json!({"id": 13, "kind": "opening", "building": 1, "part": 2, "opening": "garageDoor"})
    );
}
