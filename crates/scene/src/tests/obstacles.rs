//! Obstacles (ADR 35): boxes, cylinders, trees and hedges on the ground, added at a ground spot,
//! read, drawn, struck, listed, saved and refused.

use serde_json::{Value, json};

use super::openings::{apply, read, refused};
use super::pick::down;
use super::{placed, reloads, sorted};
use crate::{Code, Engine, Finish, Id, Kind, ReadyRoof, Struck};

/// Adds an obstacle of `kind` with its middle at `ground`, with the sizes `sized` names and its
/// kind's usual ones for the rest.
pub(super) fn obstacle(kind: &str, ground: [f64; 2], sized: &Value) -> Value {
    let mut object = json!({"kind": kind});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({
        "op": "add",
        "object": {"kind": "obstacle", "obstacle": object},
        "place": {"ground": ground},
    })
}

/// An engine holding one obstacle of `kind` in its usual size, its middle at `ground`: id 1.
pub(super) fn standing(kind: &str, ground: [f64; 2]) -> Engine {
    let mut engine = Engine::default();

    apply(&mut engine, &obstacle(kind, ground, &json!({}))).unwrap();

    engine
}

/// The saved obstacles on the ground.
pub(super) fn saved(engine: &Engine) -> Value {
    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["ground"].clone()
}

#[test]
fn a_box_added_at_a_ground_spot_has_its_middle_there_in_its_usual_size_and_is_saved() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &obstacle("box", [5.0, 5.0], &json!({}))).unwrap();
    let values = json!({
        "kind": "box", "corner": [3.0, 4.5], "width": 4.0, "depth": 1.0, "height": 2.0,
        "rotation": 0.0
    });

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(1)], &vec![]));
    assert_eq!(
        json!(answer.changed.derived[&Id(1)]),
        json!({"kind": "obstacle", "obstacle": values, "along": [1.0, 0.0]})
    );
    assert_eq!(read(&engine, 1), json!(answer.changed.derived[&Id(1)]));
    assert_eq!(
        saved(&engine),
        json!([{"kind": "obstacle", "id": 1, "obstacle": values}])
    );
    reloads(&engine);
}

#[test]
fn each_obstacle_has_its_usual_size_with_its_middle_at_the_spot() {
    let mut engine = Engine::default();

    for kind in ["cylinder", "hedge"] {
        apply(&mut engine, &obstacle(kind, [0.0, 0.0], &json!({}))).unwrap();
    }

    for crown in ["broadleaf", "conifer"] {
        apply(
            &mut engine,
            &obstacle("tree", [1.0, 2.0], &json!({"crown": crown})),
        )
        .unwrap();
    }

    assert_eq!(
        saved(&engine),
        json!([
            {"kind": "obstacle", "id": 1, "obstacle":
                {"kind": "cylinder", "centre": [0.0, 0.0], "radius": 0.3, "height": 8.0}},
            {"kind": "obstacle", "id": 2, "obstacle": {"kind": "hedge", "corner": [-4.0, -0.4],
                "length": 8.0, "depth": 0.8, "height": 1.8, "rotation": 0.0}},
            {"kind": "obstacle", "id": 3, "obstacle": {"kind": "tree", "crown": "broadleaf",
                "centre": [1.0, 2.0], "radius": 2.0, "height": 8.0}},
            {"kind": "obstacle", "id": 4, "obstacle": {"kind": "tree", "crown": "conifer",
                "centre": [1.0, 2.0], "radius": 2.0, "height": 8.0}},
        ])
    );
    reloads(&engine);
}

#[test]
fn sizes_given_are_taken() {
    let mut engine = Engine::default();
    let sized = json!({"width": 2.0, "depth": 3.0, "height": 1.5});

    apply(&mut engine, &obstacle("box", [0.0, 0.0], &sized)).unwrap();

    assert_eq!(
        saved(&engine)[0]["obstacle"],
        json!({"kind": "box", "corner": [-1.0, -1.5], "width": 2.0, "depth": 3.0,
            "height": 1.5, "rotation": 0.0})
    );
}

#[test]
fn an_obstacle_without_a_positive_size_is_refused() {
    let mut engine = Engine::default();

    for (kind, sized) in [
        ("box", json!({"width": 0.0})),
        ("box", json!({"depth": -1.0})),
        ("cylinder", json!({"radius": 0.0})),
        ("hedge", json!({"height": 0.0})),
        ("tree", json!({"crown": "conifer", "height": -2.0})),
    ] {
        assert_eq!(
            apply(&mut engine, &obstacle(kind, [0.0, 0.0], &sized)),
            refused(Code::InvalidNumber, &[]),
            "{kind} {sized}"
        );
    }

    assert_eq!(saved(&engine), Value::Null);
}

#[test]
fn a_broadleaf_whose_crown_would_reach_the_ground_is_refused_and_a_conifer_never_is() {
    let mut engine = Engine::default();
    let tree = |crown, radius| json!({"crown": crown, "radius": radius, "height": 8.0});

    // A crown 8 m across under a top 8 m up touches the ground.
    assert_eq!(
        apply(
            &mut engine,
            &obstacle("tree", [0.0, 0.0], &tree("broadleaf", 4.0))
        ),
        refused(Code::CrownOnGround, &[])
    );
    apply(
        &mut engine,
        &obstacle("tree", [0.0, 0.0], &tree("broadleaf", 3.9)),
    )
    .unwrap();
    // A conifer's cone starts a fifth of the way up, whatever its radius.
    apply(
        &mut engine,
        &obstacle("tree", [0.0, 0.0], &tree("conifer", 6.0)),
    )
    .unwrap();
}

#[test]
fn nothing_on_the_ground_is_refused_for_what_it_overlaps() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // In the house, and twice in one place.
    for _ in 0..2 {
        apply(&mut engine, &obstacle("box", [5.0, 4.0], &json!({}))).unwrap();
    }
}

#[test]
fn an_opening_on_the_ground_and_an_obstacle_on_a_wall_are_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let opening = json!({
        "op": "add",
        "object": {"kind": "opening", "opening": "window"},
        "place": {"ground": [20.0, 20.0]},
    });
    let on_wall = json!({
        "op": "add",
        "object": {"kind": "obstacle", "obstacle": {"kind": "box"}},
        "place": {"part": 2, "edge": 8, "offset": 1.0},
    });

    assert_eq!(apply(&mut engine, &opening), refused(Code::WrongKind, &[]));
    assert_eq!(apply(&mut engine, &on_wall), refused(Code::WrongKind, &[]));
}

#[test]
fn an_obstacle_is_listed_by_its_kind_naming_itself() {
    let mut engine = standing("box", [0.0, 0.0]);

    apply(
        &mut engine,
        &obstacle("tree", [9.0, 9.0], &json!({"crown": "conifer"})),
    )
    .unwrap();

    assert_eq!(
        json!(engine.elements()),
        json!([
            {"id": 1, "kind": "obstacle", "building": 1, "obstacle": "box"},
            {"id": 2, "kind": "obstacle", "building": 2, "obstacle": "tree"},
        ])
    );
    assert_eq!(engine.elements()[0].kind, Kind::Obstacle);
}

#[test]
fn a_ray_strikes_an_obstacle_from_above() {
    let engine = standing("box", [0.0, 0.0]);
    let hit = engine.pick(&down(0.5, 0.2)).unwrap().unwrap();

    assert_eq!(
        (hit.id, hit.kind, hit.building, hit.part, hit.at),
        (Id(1), Struck::Obstacle, Id(1), Id(1), [0.5, 2.0, 0.2])
    );
    assert_eq!(engine.pick(&down(5.0, 5.0)).unwrap(), None);
}

#[test]
fn a_box_is_drawn_in_clay_as_its_four_sides_and_top() {
    let engine = standing("box", [0.0, 0.0]);
    let mesh = &engine.read(&[Id(1)]).unwrap().meshes[&Id(1)];
    let corners = sorted(mesh);

    assert_eq!(mesh.indices.len(), 5 * 6);
    assert_eq!(corners.first(), Some(&[-2000, 0, -500]));
    assert_eq!(corners.last(), Some(&[2000, 2000, 500]));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Frame]
    );
}

#[test]
fn a_hedge_is_drawn_in_the_crowns_tone() {
    let engine = standing("hedge", [0.0, 0.0]);
    let mesh = &engine.read(&[Id(1)]).unwrap().meshes[&Id(1)];

    assert_eq!(sorted(mesh).last(), Some(&[4000, 1800, 400]));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Crown]
    );
}

/// The lowest and highest point of the crown's run, and the trunk's widest reach from the
/// centre, of the tree `id`.
fn tree(engine: &Engine, id: u64) -> ([f64; 2], f64) {
    let mesh = &engine.read(&[Id(id)]).unwrap().meshes[&Id(id)];
    let [trunk, crown] = [0, 1].map(|at| mesh.finishes[at]);
    let corners = |from: u32, count: u32| {
        let indices = &mesh.indices[from as usize..(from + count) as usize];

        indices.iter().map(|&index| {
            let at = index as usize * 3;

            [at, at + 1, at + 2].map(|at| f64::from(mesh.positions[at]))
        })
    };
    let ys = corners(trunk.count, crown.count).map(|[_, y, _]| y);
    let [low, high] = ys.fold([f64::MAX, f64::MIN], |[low, high], y| {
        [low.min(y), high.max(y)]
    });
    let reach = corners(0, trunk.count).map(|[x, _, z]| x.hypot(z));

    assert_eq!((trunk.finish, crown.finish), (Finish::Trunk, Finish::Crown));

    ([low, high], reach.fold(0.0, f64::max))
}

/// Within a millimetre.
fn near((ys, reach): ([f64; 2], f64), (to_ys, to_reach): ([f64; 2], f64)) {
    for (value, to) in ys
        .iter()
        .chain(&[reach])
        .zip(to_ys.iter().chain(&[to_reach]))
    {
        assert!((value - to).abs() < 1e-3, "{value} is not {to}");
    }
}

#[test]
fn a_broadleafs_crown_is_a_ball_whose_top_is_the_trees_height_on_a_trunk_a_tenth_its_radius() {
    let engine = standing("tree", [0.0, 0.0]);

    // A crown 2 m in radius under a top 8 m up: from 4 m to 8 m, a trunk 20 cm in radius.
    near(tree(&engine, 1), ([4.0, 8.0], 0.2));
}

#[test]
fn a_conifers_crown_is_a_cone_from_a_fifth_of_its_height() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &obstacle("tree", [0.0, 0.0], &json!({"crown": "conifer"})),
    )
    .unwrap();

    near(tree(&engine, 1), ([1.6, 8.0], 0.2));
}

#[test]
fn a_cylinder_is_drawn_in_clay_up_to_its_height() {
    let engine = standing("cylinder", [0.0, 0.0]);
    let mesh = &engine.read(&[Id(1)]).unwrap().meshes[&Id(1)];
    let corners = sorted(mesh);

    assert_eq!(corners.last().map(|at| at[1]), Some(8000));
    assert_eq!(corners.first().map(|at| at[1]), Some(0));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Frame]
    );
}

#[test]
fn a_document_with_an_obstacle_that_could_not_have_been_added_is_refused() {
    let mut engine = Engine::default();
    let document = |obstacle: &Value| {
        json!({
            "version": 1, "nextId": 2,
            "scene": {"buildings": [], "ground": [{"kind": "obstacle", "id": 1, "obstacle": obstacle}]},
        })
        .to_string()
    };
    let tree = json!({"kind": "tree", "crown": "broadleaf", "centre": [0.0, 0.0], "radius": 4.0,
        "height": 8.0});
    let flat = json!({"kind": "cylinder", "centre": [0.0, 0.0], "radius": 0.3, "height": 0.0});
    let unknown = json!({"kind": "cylinder", "centre": [0.0, 0.0], "radius": 0.3, "height": 1.0,
        "colour": "#000000"});

    assert_eq!(
        engine.load(&document(&tree)),
        refused(Code::CrownOnGround, &[1])
    );
    assert_eq!(
        engine.load(&document(&flat)),
        refused(Code::InvalidNumber, &[1])
    );
    assert_eq!(
        engine
            .load(&document(&unknown))
            .map(|_| ())
            .unwrap_err()
            .code,
        Code::UnknownField
    );
}
