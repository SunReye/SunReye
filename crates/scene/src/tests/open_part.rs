//! An open part (ADR 30, *An open part*): no walls, a post at each free corner, set and cleared
//! by `set`'s `open`.

use super::set::{sent, set};
use super::{placed, sorted};
use crate::{Answer, Derived, Engine, Id, Mesh, Ray, ReadyRoof};

/// How far a post reaches each way from its corner, and how far short of its roof it ends.
const RADIUS: f64 = 0.06;

/// The meshes `answer` drew under the ids of points: the posts.
fn posts(engine: &Engine, answer: &Answer) -> Vec<(Id, Mesh)> {
    let points: Vec<Id> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == crate::Kind::Point)
        .map(|element| element.id)
        .collect();
    let meshes = answer.changed.meshes.iter();

    meshes
        .filter(|(id, _)| points.contains(id))
        .map(|(id, mesh)| (*id, mesh.clone()))
        .collect()
}

/// The lowest and highest corner of `mesh`, and its plan's middle.
fn extent(mesh: &Mesh) -> (f64, f64, [f64; 2]) {
    let corners: Vec<[f64; 3]> = mesh
        .positions
        .chunks(3)
        .map(|at| [at[0], at[1], at[2]].map(f64::from))
        .collect();
    let low = corners.iter().map(|at| at[1]).fold(f64::INFINITY, f64::min);
    let high = corners
        .iter()
        .map(|at| at[1])
        .fold(f64::NEG_INFINITY, f64::max);
    #[expect(
        clippy::cast_precision_loss,
        reason = "a post has a handful of corners"
    )]
    let count = corners.len() as f64;
    let middle = [0, 2].map(|axis| corners.iter().map(|at| at[axis]).sum::<f64>() / count);

    (low, high, middle)
}

fn near(value: f64, to: f64) {
    assert!((value - to).abs() < 1e-5, "{value} is not {to}");
}

#[test]
fn a_part_marked_open_loses_its_walls_and_stands_on_a_post_at_each_corner() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, &[2], "open", Some("true")).unwrap();

    for wall in [7, 8, 9, 10] {
        assert_eq!(answer.changed.meshes[&Id(wall)].indices, Vec::<u32>::new());
    }

    let posts = posts(&engine, &answer);
    let corners = [[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]];

    assert_eq!(
        posts.iter().map(|post| post.0).collect::<Vec<_>>(),
        [3, 4, 5, 6].map(Id)
    );

    for ((_, post), corner) in posts.iter().zip(corners) {
        let (low, high, middle) = extent(post);

        // Up to the eave, where every corner of a Satteldach's wall line is, its radius short.
        near(low, 0.0);
        near(high, 3.0 - RADIUS);
        near(middle[0], corner[0]);
        near(middle[1], corner[1]);
        assert_ne!(post.indices, Vec::<u32>::new());
    }

    assert!(matches!(
        answer.changed.derived[&Id(2)],
        Derived::Part { open: true, .. }
    ));
}

#[test]
fn a_post_stands_upright_so_it_is_drawn_as_a_wall_is() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, &[2], "open", Some("true")).unwrap();
    let (_, post) = &posts(&engine, &answer)[0];
    let corner = |at: u32| {
        let at = usize::try_from(at).unwrap() * 3;

        [0, 1, 2].map(|axis| f64::from(post.positions[at + axis]))
    };
    let [a, b, c] = [0, 1, 2].map(|k| corner(post.indices[k]));
    // The first triangle's normal has no upward part.
    let rise = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);

    near(rise, 0.0);
}

#[test]
fn a_corner_on_another_part_s_wall_line_has_no_post() {
    let mut engine = Engine::default();

    engine
        .apply(&sent(
            r#"{"op":"placeTemplate","template":"lHouse","corner":[0,0]}"#,
        ))
        .unwrap();

    let parts: Vec<Id> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == crate::Kind::Part)
        .map(|element| element.id)
        .collect();
    // The wing south of the house's east half: one north corner is the house's own corner, the
    // other lies along the house's south wall.
    let answer = set(&mut engine, &[parts[1].0], "open", Some("true")).unwrap();
    let posts = posts(&engine, &answer);
    let south: Vec<f64> = posts.iter().map(|(_, post)| extent(post).2[1]).collect();

    assert_eq!(posts.len(), 2);
    assert!(south.iter().all(|&z| (z - 12.0).abs() < 1e-5), "{south:?}");
}

#[test]
fn clearing_the_mark_brings_the_walls_back_and_takes_the_posts_away() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let walls = engine.read(&[Id(7)]).unwrap().meshes[&Id(7)].clone();

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    let answer = set(&mut engine, &[2], "open", None).unwrap();

    assert_eq!(sorted(&answer.changed.meshes[&Id(7)]), sorted(&walls));

    for point in [3, 4, 5, 6] {
        assert_eq!(answer.changed.meshes[&Id(point)].indices, Vec::<u32>::new());
    }
}

#[test]
fn a_loaded_open_part_answers_an_empty_wall_under_every_wall_line_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    let saved = engine.save().unwrap();
    let loaded = Engine::default().load(&saved).unwrap();

    assert!(saved.contains(r#""open":true"#));

    for wall in [7, 8, 9, 10] {
        assert_eq!(loaded.changed.meshes[&Id(wall)].indices, Vec::<u32>::new());
    }

    assert_eq!(posts(&engine, &loaded).len(), 4);
    super::reloads(&engine);
}

#[test]
fn a_ray_under_an_open_part_s_roof_strikes_no_wall() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let ray = Ray {
        origin: [5.0, 1.5, 20.0],
        direction: [0.0, 0.0, -1.0],
    };

    assert!(engine.pick(&ray).unwrap().is_some());

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(engine.pick(&ray).unwrap(), None);
}

#[test]
fn an_open_part_s_wall_items_need_a_new_place_until_the_mark_is_cleared() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let added = engine
        .apply(&sent(
            r#"{"op":"addWallItem","part":2,"edge":8,"offset":1,"width":1}"#,
        ))
        .unwrap();
    let item = added.created[0];
    let placed = |engine: &Engine| match engine.read(&[item]).unwrap().derived[&item] {
        Derived::WallItem {
            needs_new_place, ..
        } => !needs_new_place,
        Derived::Part { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::Equipment { .. }
        | Derived::GroundEquipment { .. }
        | Derived::Face { .. }
        | Derived::Edge { .. }
        | Derived::Point { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::AcCircuit { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::RackField { .. }
        | Derived::Module { .. }
        | Derived::Fence { .. } => panic!("no wall item"),
    };

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert!(!placed(&engine));

    set(&mut engine, &[2], "open", Some("false")).unwrap();

    assert!(placed(&engine));
}

#[test]
fn a_building_made_again_from_its_recipe_stays_open() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[2], "open", Some("true")).unwrap();
    engine
        .apply(&sent(
            r#"{"op":"resize","id":1,"handle":"edge","edge":9,"value":2.0}"#,
        ))
        .unwrap();

    assert!(engine.save().unwrap().contains(r#""open":true"#));
}

#[test]
fn a_turned_house_and_a_part_at_a_height_have_a_post_at_every_corner() {
    let mut turned = super::roof(ReadyRoof::Satteldach);

    turned.turn = 30.0;

    let mut engine = Engine::default();

    engine.apply(&crate::Operation::PlaceRoof(turned)).unwrap();

    let answer = set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(posts(&engine, &answer).len(), 4);

    // The same house standing 2 m up: its posts go from there to under its eaves.
    let (raised, _) = placed(ReadyRoof::Satteldach);
    let document =
        raised
            .save()
            .unwrap()
            .replacen(r#""id":2,"#, r#""id":2,"standing":{"height":2.0},"#, 1);
    let mut engine = Engine::default();

    engine.load(&document).unwrap();

    let answer = set(&mut engine, &[2], "open", Some("true")).unwrap();
    let posts = posts(&engine, &answer);

    assert_eq!(posts.len(), 4);

    for (_, post) in &posts {
        let (low, high, _) = extent(post);

        near(low, 2.0);
        near(high, 5.0 - RADIUS);
    }
}
