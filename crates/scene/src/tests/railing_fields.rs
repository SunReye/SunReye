//! A module field on a balcony's railing side (ADR 35): Fill face and Lay row hang one row of
//! modules vertical along it, each place an offset along the side.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z; its south wall, edge 8, runs east
//! along z = 8. A balcony 2 m along it takes its usual size: 3 m wide, 1.2 m out, its floor 2.8 m
//! up and its railing 1 m high, so its front side runs from x 2 to 5 at z 9.2, its left side
//! (west, azimuth 90) from the wall out at x 2 and its right side (east, azimuth −90) from the
//! front back at x 5. `hung` has module type 13 of 0.4 m by 0.8 m; `typed`'s is 1.134 m by
//! 1.757 m: too tall for a railing.

use serde_json::{Value, json};

use super::balconies::balcony;
use super::module_types::datasheet;
use super::openings::{apply, read};
use super::placed;
use super::roof_chimneys::micro;
use crate::{Engine, Id, ReadyRoof};

const BALCONY: u64 = 14;

/// The Satteldach with module type 13 of 0.4 m by 0.8 m and a balcony 14.
fn hung() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut small = datasheet("SMALL");

    small["width"] = json!(0.4);
    small["height"] = json!(0.8);
    small["kind"] = json!("module");
    apply(&mut engine, &json!({"op": "addType", "type": small})).unwrap();
    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    engine
}

fn fill(side: &str) -> Value {
    json!({"op": "fillFace", "face": BALCONY, "side": side, "orientation": "portrait"})
}

#[test]
fn fill_hangs_one_row_of_modules_along_the_front_side() {
    let mut engine = hung();
    let answer = apply(&mut engine, &fill("front")).unwrap();

    // The field first, then 7 modules: 7 × 0.4 and 6 gaps of 2 cm make 2.92 m of the 3.
    assert_eq!(answer.created, (15..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(
        read(&engine, 15),
        json!({
            "kind": "moduleField",
            "carrier": {"kind": "balconyRailing", "part": 2, "balcony": BALCONY, "side": "front"},
            "moduleType": 13, "orientation": "portrait", "needsNewPlace": false
        })
    );
    // Hung 2 cm outside the railing's outer face at z 9.2, from its floor up.
    assert_eq!(
        micro(&read(&engine, 16)),
        micro(&json!({
            "kind": "module", "field": 15, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [2.0, 2.8, 9.22], "across": [0.4, 0.0, 0.0], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    assert_eq!(micro(&read(&engine, 17))["at"], json!([0.42, 0.0]));
    super::reloads(&engine);
}

#[test]
fn the_left_and_right_sides_run_out_from_the_wall_and_back_seen_from_outside() {
    let mut engine = hung();

    apply(&mut engine, &fill("left")).unwrap();
    apply(&mut engine, &fill("right")).unwrap();

    // The left side stands at x 2 and faces west; across runs out from the wall: 1.2 m hold 2
    // modules, the first from the wall.
    assert_eq!(
        micro(&read(&engine, 15)),
        micro(&json!({
            "kind": "moduleField",
            "carrier": {"kind": "balconyRailing", "part": 2, "balcony": BALCONY, "side": "left"},
            "moduleType": 13, "orientation": "portrait", "needsNewPlace": false
        }))
    );
    assert_eq!(
        micro(&read(&engine, 16)),
        micro(&json!({
            "kind": "module", "field": 15, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [1.98, 2.8, 8.0], "across": [0.0, 0.0, 0.4], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    // The right side stands at x 5 and faces east; across runs back toward the wall from the
    // front, at z 9.2.
    assert_eq!(
        micro(&read(&engine, 19)),
        micro(&json!({
            "kind": "module", "field": 18, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [5.02, 2.8, 9.2], "across": [0.0, 0.0, -0.4], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    super::reloads(&engine);
}

#[test]
fn a_module_on_a_railing_reads_back_a_vertical_plane_at_its_sides_outward_azimuth() {
    let mut engine = hung();

    for side in ["front", "left", "right"] {
        apply(&mut engine, &fill(side)).unwrap();
    }

    let plant = engine.plant();

    // Front 15..22 faces south, left 23.. west, right east; each vertical.
    let planes: Vec<(f64, f64)> = plant
        .modules
        .iter()
        .map(|module| (module.plane.tilt, module.plane.azimuth))
        .collect();

    assert_eq!(planes.len(), 7 + 2 + 2);
    assert!(planes[..7].iter().all(|&plane| plane == (90.0, 0.0)));
    assert!(planes[7..9].iter().all(|&plane| plane == (90.0, 90.0)));
    assert!(planes[9..].iter().all(|&plane| plane == (90.0, -90.0)));
}
