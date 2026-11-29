//! The free ground nearest a point (ADR 35, #953): what stands on the ground, added from a list
//! under the screen's middle, takes the nearest place where it stands clear of every building
//! and of everything already on the ground, 20 cm apart; a free point takes it exactly.

use serde_json::{Value, json};

use super::openings::{apply, read};
use crate::{Engine, Id};

/// A house of one part drawn over x 0 to 10 and z 0 to 8, 3 m high: building 1.
fn housed() -> Engine {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &json!({"op": "drawRectangle", "corners": [[0.0, 0.0], [10.0, 8.0]], "eaveHeight": 3.0}),
    )
    .unwrap();

    engine
}

/// Adds `object` on the free ground nearest `near`.
fn near(object: &Value, near: [f64; 2]) -> Value {
    json!({"op": "add", "object": object, "place": {"near": near}})
}

const TREE: &str = r#"{"kind": "obstacle", "obstacle": {"kind": "tree", "crown": "broadleaf"}}"#;

fn tree() -> Value {
    serde_json::from_str(TREE).unwrap()
}

/// The box round everything drawn of `ids`, seen from above: its least and its most x and z.
fn plan_box(engine: &Engine, ids: &[u64]) -> [[f64; 2]; 2] {
    let ids: Vec<Id> = ids.iter().copied().map(Id).collect();
    let reading = engine.read(&ids).unwrap();
    let corners = reading.meshes.values().flat_map(|mesh| {
        mesh.positions
            .chunks(3)
            .map(|at| [f64::from(at[0]), f64::from(at[2])])
    });

    corners.fold(
        [[f64::INFINITY; 2], [f64::NEG_INFINITY; 2]],
        |[low, high], [x, z]| {
            [
                [low[0].min(x), low[1].min(z)],
                [high[0].max(x), high[1].max(z)],
            ]
        },
    )
}

/// Metres between two boxes seen from above, along the axis they are furthest apart on; under 0
/// where they overlap.
fn apart([a_low, a_high]: [[f64; 2]; 2], [b_low, b_high]: [[f64; 2]; 2]) -> f64 {
    (0..2)
        .map(|axis| (b_low[axis] - a_high[axis]).max(a_low[axis] - b_high[axis]))
        .fold(f64::NEG_INFINITY, f64::max)
}

fn centre(engine: &Engine, id: u64) -> [f64; 2] {
    serde_json::from_value(read(engine, id)["obstacle"]["centre"].clone()).unwrap()
}

#[test]
fn a_tree_near_a_point_inside_a_house_takes_the_nearest_free_ground_clear_of_it() {
    let mut engine = housed();
    let house = plan_box(&engine, &[1]);
    let answer = apply(&mut engine, &near(&tree(), [5.0, 1.0])).unwrap();
    let id = answer.created[0].0;
    let [x, z] = centre(&engine, id);

    // Out of the house by its nearest side, the north one, its crown 20 cm off the roof.
    assert!((x - 5.0).abs() < 1e-9, "{x}");
    assert!(z < house[0][1], "{z}");
    let gap = apart(plan_box(&engine, &[id]), house);

    assert!((0.2 - 1e-5..0.3 + 1e-5).contains(&gap), "{gap}");
}

#[test]
fn a_second_one_near_the_same_point_stands_clear_of_the_first() {
    let mut engine = housed();
    let house = plan_box(&engine, &[1]);
    let first = apply(&mut engine, &near(&tree(), [5.0, 1.0]))
        .unwrap()
        .created[0]
        .0;
    let lawn = json!({"kind": "groundSurface"});
    let second = apply(&mut engine, &near(&lawn, [5.0, 1.0]))
        .unwrap()
        .created[0]
        .0;
    let boxes = [first, second].map(|id| plan_box(&engine, &[id]));

    assert!(apart(boxes[1], boxes[0]) >= 0.2 - 1e-5);
    assert!(apart(boxes[1], house) >= 0.2 - 1e-5);
}

#[test]
fn free_ground_takes_it_exactly_and_the_ground_spot_still_takes_it_anywhere() {
    let mut engine = housed();
    let free = apply(&mut engine, &near(&tree(), [20.0, -7.5]))
        .unwrap()
        .created[0]
        .0;
    let spot = json!({"op": "add", "object": tree(), "place": {"ground": [5.0, 1.0]}});
    let inside = apply(&mut engine, &spot).unwrap().created[0].0;

    assert_eq!(centre(&engine, free), [20.0, -7.5]);
    assert_eq!(centre(&engine, inside), [5.0, 1.0]);
}

#[test]
fn a_fence_and_a_car_place_near_a_point_inside_a_house_stand_clear_of_it() {
    let mut engine = housed();
    let house = plan_box(&engine, &[1]);

    for kind in ["fence", "carPlace"] {
        let answer = apply(&mut engine, &near(&json!({"kind": kind}), [5.0, 4.0])).unwrap();

        assert!(apart(plan_box(&engine, &[answer.created[0].0]), house) >= 0.2 - 1e-5);
    }
}
