//! What shades is handed over (ADR 35 *Physics*, #952): the engine hands the `pv` crate the faces
//! and solids of buildings with their overhangs, open parts' roofs, roof chimneys, balconies and
//! obstacles, and nothing for openings, posts, drawings, what lies on the ground (ground surfaces,
//! car places, fences) or any kind not listed.

use std::collections::BTreeSet;

use serde_json::json;

use super::balconies::balcony;
use super::car_places::car_place;
use super::fences::fence;
use super::ground_surfaces::surface;
use super::obstacles::obstacle;
use super::openings::{apply, opening};
use super::roof_chimneys::chimney;
use super::roof_item_overlaps::existing;
use super::roof_windows::{metre, window};
use super::set::set;
use super::{placed, sorted};
use crate::{
    AddRoofItem, AddWallItem, Code, Delete, DrawLine, Engine, Id, ImportBuilding, Kind, Move,
    Operation, PlaceDormer, PlaceRoof, ReadyDormer, ReadyRoof, Refusal, Rotate, Shading, Solid,
};

fn face_ids(shading: &Shading) -> BTreeSet<Id> {
    shading.faces.iter().map(|face| face.id).collect()
}

fn solid_ids(shading: &Shading) -> BTreeSet<Id> {
    shading.solids.iter().map(|solid| solid.id).collect()
}

fn near(a: f64, b: f64) {
    assert!((a - b).abs() < 1e-9, "{a} != {b}");
}

fn near_point(a: [f64; 3], b: [f64; 3]) {
    for axis in 0..3 {
        near(a[axis], b[axis]);
    }
}

fn extent(shading: &Shading, id: Id, axis: usize) -> [f64; 2] {
    shading
        .faces
        .iter()
        .filter(|face| face.id == id)
        .flat_map(|face| face.corners.iter())
        .fold([f64::MAX, f64::MIN], |[low, high], at| {
            [low.min(at[axis]), high.max(at[axis])]
        })
}

fn solids_of(shading: &Shading, id: Id) -> Vec<Solid> {
    shading
        .solids
        .iter()
        .filter(|solid| solid.id == id)
        .map(|solid| solid.solid)
        .collect()
}

#[test]
fn an_empty_scene_and_a_drawing_without_parts_shade_nothing() {
    let mut engine = Engine::default();

    assert_eq!(engine.shading().unwrap(), Shading::default());

    engine
        .apply(&Operation::DrawLine(DrawLine {
            points: vec![[0.0, 0.0], [10.0, 0.0], [10.0, 8.0]],
        }))
        .unwrap();

    assert_eq!(engine.shading().unwrap(), Shading::default());
}

#[test]
fn a_building_shades_with_its_walls_and_roof_faces_overhangs_included() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let shading = engine.shading().unwrap();

    // West, south, east and north walls (7..=10) and south and north roof faces (11, 12).
    assert_eq!(face_ids(&shading), [7, 8, 9, 10, 11, 12].map(Id).into());
    assert_eq!(shading.solids, vec![]);

    // Roof overhangs: 0.5 m past south/north eaves (z = 8.5, -0.5) and 0.3 m past west/east
    // verges (x = -0.3, 10.3), dropping down the 45° slope from 3 m to 2.5 m at the eave edge.
    near(extent(&shading, Id(11), 2)[1], 8.5);
    near(extent(&shading, Id(11), 0)[0], -0.3);
    near(extent(&shading, Id(11), 0)[1], 10.3);
    near(extent(&shading, Id(11), 1)[0], 2.5);
}

#[test]
fn a_fixed_face_shades_with_its_imported_polygon() {
    let mut engine = Engine::default();
    // South-west corner 0.5 m off the plane so the fit keeps it fixed (id 11).
    let polygon = vec![
        [0.0, 3.5, 8.0],
        [10.0, 3.0, 8.0],
        [10.0, 7.0, 0.0],
        [0.0, 7.0, 0.0],
    ];

    engine
        .apply(&Operation::ImportBuilding(ImportBuilding {
            wall_line: vec![[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]],
            eave_height: 3.0,
            faces: vec![polygon.clone()],
        }))
        .unwrap();

    let shading = engine.shading().unwrap();

    assert_eq!(face_ids(&shading), [7, 8, 9, 10, 11].map(Id).into());
    assert_eq!(
        shading
            .faces
            .iter()
            .find(|face| face.id == Id(11))
            .map(|face| face.corners.clone()),
        Some(polygon)
    );
}

#[test]
fn shading_is_refused_during_a_drag() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    engine
        .begin(&Operation::Move(Move {
            ids: vec![Id(1)],
            offset: [1.0, 0.0],
            up: 0.0,
        }))
        .unwrap();

    assert_eq!(engine.shading(), Err(Refusal::of(Code::DragRunning)));
    engine.cancel().unwrap();
    assert!(engine.shading().is_ok());
}

#[test]
fn an_open_part_shades_with_its_roof_only_and_never_with_walls_or_posts() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Mark the part open (carport / terrace roof) and cover its south face with glass: a glass
    // roof still shades as solid (ADR 35), while walls and posts (drawn under point ids 3..=6)
    // shade nothing.
    set(&mut engine, &[2], "open", Some("true")).unwrap();
    set(&mut engine, &[11], "covering", Some(r#""glass""#)).unwrap();

    let shading = engine.shading().unwrap();

    assert_eq!(face_ids(&shading), [11, 12].map(Id).into());
    assert_eq!(shading.solids, vec![]);
}

/// Adds a dormer on `face` about `middle` and returns its roof face and non-empty wall ids.
fn add_dormer(engine: &mut Engine, face: Id, middle: [f64; 2]) -> (BTreeSet<Id>, BTreeSet<Id>) {
    let added = engine
        .apply(&Operation::PlaceDormer(PlaceDormer {
            dormer: ReadyDormer::Schleppgaube,
            face,
            middle,
            width: 2.0,
            depth: 1.5,
            eave_height: None,
        }))
        .unwrap();
    let part = engine
        .elements()
        .into_iter()
        .find(|el| el.kind == Kind::Part && added.created.contains(&el.id))
        .unwrap()
        .id;
    let faces: BTreeSet<Id> = engine
        .elements()
        .into_iter()
        .filter(|el| el.kind == Kind::Face && el.part == Some(part))
        .map(|el| el.id)
        .collect();
    let walls: BTreeSet<Id> = engine
        .read(&[part])
        .unwrap()
        .meshes
        .iter()
        .filter(|(id, mesh)| !faces.contains(id) && !mesh.indices.is_empty())
        .map(|(&id, _)| id)
        .collect();

    (faces, walls)
}

#[test]
fn a_dormer_shades_with_its_roof_and_walls_beside_the_house() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let (dormer_faces, dormer_walls) = add_dormer(&mut engine, Id(11), [5.0, 6.0]);

    assert_eq!(dormer_faces.len(), 1);
    assert_eq!(dormer_walls.len(), 3);

    let shading = engine.shading().unwrap();
    let mut expected: BTreeSet<Id> = [7, 8, 9, 10, 11, 12].map(Id).into();

    expected.extend(dormer_faces);
    expected.extend(dormer_walls);

    assert_eq!(face_ids(&shading), expected);
}

#[test]
fn a_roof_chimney_shades_with_its_four_sides_and_lid_unless_its_face_is_gone() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // Usual chimney 0.6 m x 0.6 m, 1 m high above its highest footing corner, about [5, 6] on
    // face 11 (where y = 11 - z): footing z runs 5.7..=6.3, so highest foot is 5.3, top is 6.3.
    let chimney_id = apply(&mut engine, &chimney(11, [5.0, 6.0], &json!({})))
        .unwrap()
        .created[0];
    let bare = engine
        .apply(&Operation::AddRoofItem(AddRoofItem {
            part: Id(2),
            face: Id(11),
            centre: [2.0, 6.0],
        }))
        .unwrap()
        .created[0];

    let shading = engine.shading().unwrap();

    assert_eq!(
        shading.faces.iter().filter(|f| f.id == chimney_id).count(),
        5
    );
    assert!(!face_ids(&shading).contains(&bare));
    near(extent(&shading, chimney_id, 1)[0], 4.7);
    near(extent(&shading, chimney_id, 1)[1], 6.3);

    // Delete face 11: the chimney stays as "needs a new place", is not drawn, and shades nothing.
    engine
        .apply(&Operation::Delete(Delete { ids: vec![Id(11)] }))
        .unwrap();

    assert!(!face_ids(&engine.shading().unwrap()).contains(&chimney_id));
}

/// Adds all four opening kinds and a bare wall item on part 2 of `engine`; returns their ids.
fn add_non_shading_wall_items(engine: &mut Engine) -> [Id; 5] {
    [
        apply(engine, &opening("window", 7, 1.0, &json!({})))
            .unwrap()
            .created[0],
        apply(engine, &opening("frenchWindow", 7, 4.0, &json!({})))
            .unwrap()
            .created[0],
        apply(engine, &opening("frontDoor", 9, 1.0, &json!({})))
            .unwrap()
            .created[0],
        apply(engine, &opening("garageDoor", 9, 3.0, &json!({})))
            .unwrap()
            .created[0],
        engine
            .apply(&Operation::AddWallItem(AddWallItem {
                part: Id(2),
                edge: Id(10),
                offset: 1.0,
                width: 1.0,
            }))
            .unwrap()
            .created[0],
    ]
}

#[test]
fn balconies_shade_with_slab_and_railing_while_openings_and_bare_wall_items_shade_nothing() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // Balcony with railing (4 boxes = 24 quads) and slab-only balcony (1 box = 6 quads).
    let with_railing = apply(&mut engine, &balcony(8, 2.0, &json!({})))
        .unwrap()
        .created[0];
    let slab_only = apply(&mut engine, &balcony(8, 6.0, &json!({"railing": 0.0})))
        .unwrap()
        .created[0];
    let excluded = add_non_shading_wall_items(&mut engine);

    let shading = engine.shading().unwrap();
    let ids = face_ids(&shading);

    assert!(ids.contains(&with_railing));
    assert!(ids.contains(&slab_only));

    for id in excluded {
        assert!(!ids.contains(&id), "{id:?} must not shade");
    }

    assert_eq!(
        shading
            .faces
            .iter()
            .filter(|f| f.id == with_railing)
            .count(),
        24
    );
    assert_eq!(
        shading.faces.iter().filter(|f| f.id == slab_only).count(),
        6
    );
    near(extent(&shading, with_railing, 1)[0], 2.6);
    near(extent(&shading, with_railing, 1)[1], 3.8);
    near(extent(&shading, with_railing, 2)[1], 9.2);

    // Marking the part open drops its walls: its balconies are not drawn and shade nothing.
    set(&mut engine, &[2], "open", Some("true")).unwrap();

    let open_ids = face_ids(&engine.shading().unwrap());

    assert!(!open_ids.contains(&with_railing));
    assert!(!open_ids.contains(&slab_only));
}

#[test]
fn box_and_hedge_obstacles_shade_as_faces() {
    let mut engine = Engine::default();
    let box_id = apply(
        &mut engine,
        &obstacle(
            "box",
            [5.0, 2.0],
            &json!({"width": 4.0, "depth": 2.0, "height": 3.0}),
        ),
    )
    .unwrap()
    .created[0];
    // Turn 90° clockwise about its middle [5, 2]: width 4 runs along z (0..=4), depth 2 along x (4..=6).
    engine
        .apply(&Operation::Rotate(Rotate {
            ids: vec![box_id],
            centre: [5.0, 2.0],
            angle: 90.0,
        }))
        .unwrap();
    let hedge_id = apply(
        &mut engine,
        &obstacle(
            "hedge",
            [15.0, 0.0],
            &json!({"length": 6.0, "depth": 1.0, "height": 2.0}),
        ),
    )
    .unwrap()
    .created[0];

    let shading = engine.shading().unwrap();

    assert_eq!(face_ids(&shading), [box_id, hedge_id].into());
    assert_eq!(shading.solids, vec![]);
    assert_eq!(shading.faces.iter().filter(|f| f.id == box_id).count(), 5);
    assert_eq!(shading.faces.iter().filter(|f| f.id == hedge_id).count(), 5);
    near(extent(&shading, box_id, 0)[0], 4.0);
    near(extent(&shading, box_id, 0)[1], 6.0);
    near(extent(&shading, box_id, 1)[0], 0.0);
    near(extent(&shading, box_id, 1)[1], 3.0);
    near(extent(&shading, box_id, 2)[0], 0.0);
    near(extent(&shading, box_id, 2)[1], 4.0);
}

#[test]
fn cylinder_and_tree_obstacles_shade_as_analytical_solids() {
    let mut engine = Engine::default();
    let cylinder = apply(
        &mut engine,
        &obstacle(
            "cylinder",
            [-4.0, 3.0],
            &json!({"radius": 0.4, "height": 6.0}),
        ),
    )
    .unwrap()
    .created[0];
    let broadleaf = apply(
        &mut engine,
        &obstacle(
            "tree",
            [10.0, -5.0],
            &json!({"crown": "broadleaf", "radius": 2.0, "height": 8.0}),
        ),
    )
    .unwrap()
    .created[0];
    let conifer = apply(
        &mut engine,
        &obstacle(
            "tree",
            [-10.0, -5.0],
            &json!({"crown": "conifer", "radius": 1.5, "height": 10.0}),
        ),
    )
    .unwrap()
    .created[0];

    let shading = engine.shading().unwrap();

    assert_eq!(shading.faces, vec![]);
    assert_eq!(solid_ids(&shading), [cylinder, broadleaf, conifer].into());
    assert_cylinder(
        &solids_of(&shading, cylinder)[0],
        [-4.0, 0.0, 3.0],
        0.4,
        6.0,
    );
    assert_broadleaf(&solids_of(&shading, broadleaf), [10.0, -5.0], 2.0, 8.0);
    assert_conifer(&solids_of(&shading, conifer), [-10.0, -5.0], 1.5, 10.0);
}

fn assert_cylinder(solid: &Solid, expected_base: [f64; 3], expected_r: f64, expected_h: f64) {
    match *solid {
        Solid::Cylinder {
            base,
            radius,
            height,
        } => {
            near_point(base, expected_base);
            near(radius, expected_r);
            near(height, expected_h);
        }
        Solid::Sphere { .. } | Solid::Cone { .. } => panic!("expected cylinder, got {solid:?}"),
    }
}

fn assert_broadleaf(solids: &[Solid], [x, z]: [f64; 2], r: f64, h: f64) {
    assert_eq!(solids.len(), 2);
    assert_cylinder(&solids[0], [x, 0.0, z], 0.1 * r, h - r);
    match solids[1] {
        Solid::Sphere { centre, radius } => {
            near_point(centre, [x, h - r, z]);
            near(radius, r);
        }
        Solid::Cylinder { .. } | Solid::Cone { .. } => {
            panic!("expected sphere, got {:?}", solids[1])
        }
    }
}

fn assert_conifer(solids: &[Solid], [x, z]: [f64; 2], r: f64, h: f64) {
    assert_eq!(solids.len(), 2);
    assert_cylinder(&solids[0], [x, 0.0, z], 0.1 * r, 0.2 * h);
    match solids[1] {
        Solid::Cone {
            base,
            radius,
            height,
        } => {
            near_point(base, [x, 0.2 * h, z]);
            near(radius, r);
            near(height, 0.8 * h);
        }
        Solid::Sphere { .. } | Solid::Cylinder { .. } => {
            panic!("expected cone, got {:?}", solids[1])
        }
    }
}

/// Adds an open Pultdach carport beside the house; returns `(roof_face, non_shading_ids)`.
fn add_carport(engine: &mut Engine) -> (Id, Vec<Id>) {
    let created = engine
        .apply(&Operation::PlaceRoof(PlaceRoof {
            roof: ReadyRoof::Pultdach,
            corner: [15.0, 0.0],
            width: 6.0,
            depth: 4.0,
            eave_height: 2.5,
            pitch: None,
            top: 3.0,
            turn: 0.0,
            turned_ridge: false,
            against: None,
        }))
        .unwrap()
        .created;
    let part = engine
        .elements()
        .into_iter()
        .find(|el| el.kind == Kind::Part && created.contains(&el.id))
        .unwrap()
        .id;
    let face = engine
        .elements()
        .into_iter()
        .find(|el| el.kind == Kind::Face && el.part == Some(part))
        .unwrap()
        .id;
    let excluded: Vec<Id> = engine
        .elements()
        .into_iter()
        .filter(|el| el.part == Some(part) && matches!(el.kind, Kind::Edge | Kind::Point))
        .map(|el| el.id)
        .collect();

    set(engine, &[part.0], "open", Some("true")).unwrap();
    set(engine, &[face.0], "covering", Some(r#""glass""#)).unwrap();

    (face, excluded)
}

/// Adds an imported building with a fixed face; returns its shading face and wall ids.
fn add_imported_fixed(engine: &mut Engine) -> BTreeSet<Id> {
    let created = engine
        .apply(&Operation::ImportBuilding(ImportBuilding {
            wall_line: vec![[-15.0, 0.0], [-15.0, 6.0], [-5.0, 6.0], [-5.0, 0.0]],
            eave_height: 3.0,
            faces: vec![vec![
                [-15.0, 3.5, 6.0],
                [-5.0, 3.0, 6.0],
                [-5.0, 6.0, 0.0],
                [-15.0, 6.0, 0.0],
            ]],
        }))
        .unwrap()
        .created;
    let part = engine
        .elements()
        .into_iter()
        .find(|el| el.kind == Kind::Part && created.contains(&el.id))
        .unwrap()
        .id;

    engine
        .elements()
        .into_iter()
        .filter(|el| el.part == Some(part) && matches!(el.kind, Kind::Face | Kind::Edge))
        .map(|el| el.id)
        .collect()
}

/// Adds all five obstacle kinds; returns `(face_obstacle_ids, solid_obstacle_ids)`.
fn add_all_obstacles(engine: &mut Engine) -> ([Id; 2], [Id; 3]) {
    let faces = [
        apply(engine, &obstacle("box", [0.0, 15.0], &json!({})))
            .unwrap()
            .created[0],
        apply(engine, &obstacle("hedge", [8.0, 15.0], &json!({})))
            .unwrap()
            .created[0],
    ];
    let solids = [
        apply(engine, &obstacle("cylinder", [-6.0, 15.0], &json!({})))
            .unwrap()
            .created[0],
        apply(
            engine,
            &obstacle("tree", [16.0, 15.0], &json!({"crown": "broadleaf"})),
        )
        .unwrap()
        .created[0],
        apply(
            engine,
            &obstacle("tree", [-14.0, 15.0], &json!({"crown": "conifer"})),
        )
        .unwrap()
        .created[0],
    ];

    (faces, solids)
}

/// Verifies every face-shading id's corners match its drawn mesh (single precision).
fn assert_matches_drawn(engine: &Engine, shading: &Shading, ids: &BTreeSet<Id>) {
    #[expect(clippy::cast_possible_truncation, reason = "millimetres of a house")]
    let mm = |at: [f64; 3]| at.map(|coord| (f64::from(coord as f32) * 1000.0).round() as i64);

    for &id in ids {
        let mut shaded: Vec<[i64; 3]> = shading
            .faces
            .iter()
            .filter(|face| face.id == id)
            .flat_map(|face| face.corners.iter().copied().map(mm))
            .collect();
        let mut drawn = sorted(&engine.read(&[id]).unwrap().meshes[&id]);

        shaded.sort_unstable();
        shaded.dedup();
        drawn.dedup();

        assert_eq!(shaded, drawn, "mismatch for {id:?}");
    }
}

/// Adds a roof chimney, balcony, openings and bare wall/roof items on part 2; returns
/// `(shading_ids, non_shading_ids)`.
fn add_house_items(engine: &mut Engine) -> ([Id; 2], Vec<Id>) {
    let chimney_id = apply(engine, &chimney(11, [5.0, 6.0], &json!({})))
        .unwrap()
        .created[0];
    let balcony_id = apply(engine, &balcony(8, 2.0, &json!({}))).unwrap().created[0];
    let bare_roof = engine
        .apply(&Operation::AddRoofItem(AddRoofItem {
            part: Id(2),
            face: Id(11),
            centre: [2.0, 6.0],
        }))
        .unwrap()
        .created[0];
    let pane = apply(engine, &window(11, [8.0, 5.0], &metre()))
        .unwrap()
        .created[0];
    let field = apply(engine, &existing(11, [8.0, 7.5])).unwrap().created[0];
    let excluded = add_non_shading_wall_items(engine)
        .into_iter()
        .chain([bare_roof, pane, field])
        .collect();

    ([chimney_id, balcony_id], excluded)
}

/// Adds a ground surface, a car place and a fence, which lie on the ground and shade nothing;
/// returns every id they hold, a fence's points and lines included.
fn add_ground_items(engine: &mut Engine) -> Vec<Id> {
    [
        surface([20.0, 20.0], &json!({})),
        car_place([26.0, 20.0], &json!({})),
        fence([20.0, 28.0], &json!({})),
    ]
    .iter()
    .flat_map(|operation| apply(engine, operation).unwrap().created)
    .collect()
}

#[test]
fn a_scene_with_every_kind_hands_over_only_the_shading_ids_matching_what_is_drawn() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let (dormer_faces, dormer_walls) = add_dormer(&mut engine, Id(12), [5.0, 2.0]);
    let (carport_face, carport_excluded) = add_carport(&mut engine);
    let imported = add_imported_fixed(&mut engine);
    let drawing = engine
        .apply(&Operation::DrawLine(DrawLine {
            points: vec![[0.0, -10.0], [5.0, -10.0], [5.0, -14.0]],
        }))
        .unwrap()
        .created;
    let (house_items, item_excluded) = add_house_items(&mut engine);
    let (face_obstacles, solid_obstacles) = add_all_obstacles(&mut engine);
    let ground = add_ground_items(&mut engine);

    let shading = engine.shading().unwrap();
    let (got_faces, got_solids) = (face_ids(&shading), solid_ids(&shading));
    let mut expected_faces: BTreeSet<Id> =
        [Id(7), Id(8), Id(9), Id(10), Id(11), Id(12), carport_face].into();

    expected_faces.extend(house_items);
    expected_faces.extend(face_obstacles);
    expected_faces.extend(&dormer_faces);
    expected_faces.extend(&dormer_walls);
    expected_faces.extend(&imported);

    assert_eq!(got_faces, expected_faces);
    assert_eq!(got_solids, solid_obstacles.into());

    for id in item_excluded
        .into_iter()
        .chain(carport_excluded)
        .chain(drawing)
        .chain(ground)
    {
        assert!(!got_faces.contains(&id), "{id:?} must not shade as a face");
        assert!(
            !got_solids.contains(&id),
            "{id:?} must not shade as a solid"
        );
    }

    assert_matches_drawn(&engine, &shading, &got_faces);
}
