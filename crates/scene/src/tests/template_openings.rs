//! A template's openings (ADR 35 *Openings*): each starts with a front door and windows in their
//! usual sizes, stood by the opening's own rule.
//!
//! A template's sides run west, south, east, north; each wall is measured from its start, as
//! seen from outside from the left.

use serde_json::json;

use super::reloads;
use crate::{Derived, Engine, Id, Operation};

fn template(name: &str, turn: f64) -> Operation {
    serde_json::from_value(
        json!({"op": "placeTemplate", "template": name, "corner": [0.0, 0.0], "turn": turn}),
    )
    .unwrap()
}

/// An engine with the template `name` placed, turned by `turn` degrees.
fn placed(name: &str, turn: f64) -> Engine {
    let mut engine = Engine::default();

    engine.apply(&template(name, turn)).unwrap();

    engine
}

/// The openings of the engine's one building, in their order: each its kind, its part, its
/// wall's edge, its middle along the wall in millimetres, and whether it needs a new place.
fn openings(engine: &Engine) -> Vec<(String, u64, u64, i64, bool)> {
    let reading = engine.read(&[Id(1)]).unwrap();

    reading
        .derived
        .values()
        .filter_map(|value| match value {
            Derived::Opening {
                opening,
                part,
                edge,
                offset,
                width,
                needs_new_place,
                ..
            } => {
                let kind = json!(opening).as_str().unwrap().to_owned();
                #[expect(clippy::cast_possible_truncation, reason = "a few metres")]
                let middle = ((offset + width / 2.0) * 1000.0).round() as i64;

                Some((kind, part.0, edge.0, middle, *needs_new_place))
            }
            Derived::Part { .. }
            | Derived::Face { .. }
            | Derived::Edge { .. }
            | Derived::Point { .. }
            | Derived::WallItem { .. }
            | Derived::Balcony { .. }
            | Derived::Equipment { .. }
            | Derived::GroundEquipment { .. }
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
            | Derived::Fence { .. } => None,
        })
        .collect()
}

/// `openings` without what never differs in a sound template: each its kind, edge and middle.
fn stood(engine: &Engine) -> Vec<(String, u64, i64)> {
    openings(engine)
        .into_iter()
        .map(|(kind, _, edge, middle, _)| (kind, edge, middle))
        .collect()
}

fn planned(openings: &[(&str, u64, i64)]) -> Vec<(String, u64, i64)> {
    openings
        .iter()
        .map(|&(kind, edge, middle)| (kind.to_owned(), edge, middle))
        .collect()
}

#[test]
fn a_detached_house_starts_with_a_front_door_in_the_middle_of_its_south_wall_and_windows() {
    let mut engine = Engine::default();
    let answer = engine.apply(&template("detachedHouse", 0.0)).unwrap();

    // The grid object, the house's twelve elements, then its seven openings.
    assert_eq!(answer.created, (0..20).map(Id).collect::<Vec<_>>());
    assert_eq!(
        stood(&engine),
        planned(&[
            // South, 10 m: the door in the middle, a window in the middle of each side of it.
            ("frontDoor", 8, 5000),
            ("window", 8, 2250),
            ("window", 8, 7750),
            // North: a window in each half. West and east, under the gables: one each.
            ("window", 10, 2500),
            ("window", 10, 7500),
            ("window", 7, 4000),
            ("window", 9, 4000),
        ])
    );
    // The door stands on the ground, 1 m wide and 2.1 m high, from 4.5 m along its wall.
    assert_eq!(
        json!(answer.changed.derived[&Id(13)]),
        json!({
            "kind": "opening", "opening": "frontDoor", "part": 2, "edge": 8, "offset": 4.5,
            "width": 1.0, "height": 2.1, "sill": 0.0, "light": "auto",
            "at": [4.5, 0.0, 8.0], "along": [1.0, 0.0], "needsNewPlace": false
        })
    );
    reloads(&engine);
}

#[test]
fn every_template_starts_with_one_front_door_and_windows_that_all_stand_by_their_rule() {
    for (name, count) in [
        ("detachedHouse", 7),
        ("bungalow", 7),
        ("hipRoofHouse", 7),
        ("lHouse", 9),
        ("terraceEnd", 6),
    ] {
        // Turned too: an opening is measured along its wall, wherever that runs.
        for turn in [0.0, 30.0] {
            let engine = placed(name, turn);
            let all = openings(&engine);
            let doors = all.iter().filter(|opening| opening.0 == "frontDoor");

            assert_eq!(all.len(), count, "{name}");
            assert_eq!(doors.count(), 1, "{name}");
            assert!(all.iter().all(|opening| !opening.4), "{name}");
            reloads(&engine);
        }
    }
}

#[test]
fn a_bungalow_has_a_french_window_on_its_south_wall() {
    assert_eq!(
        stood(&placed("bungalow", 0.0))[..3],
        planned(&[
            ("frontDoor", 8, 6000),
            ("frenchWindow", 8, 2750),
            ("window", 8, 9250),
        ])
    );
}

#[test]
fn an_l_houses_front_door_stands_beside_its_wing_and_the_wing_has_openings_of_its_own() {
    let all = openings(&placed("lHouse", 0.0));
    // The house, part 2: its south wall, edge 8, is free for 6 m, then the wing stands on it.
    let south: Vec<_> = all.iter().filter(|opening| opening.2 == 8).collect();
    let wing: Vec<_> = all.iter().filter(|opening| opening.1 == 13).collect();

    assert_eq!(
        south
            .iter()
            .map(|opening| (opening.0.as_str(), opening.3))
            .collect::<Vec<_>>(),
        [("frontDoor", 4500), ("window", 1750)]
    );
    // The wing's west, south and east walls, edges 18 to 20; none where it stands on the house.
    assert_eq!(
        wing.iter()
            .map(|opening| (opening.0.as_str(), opening.2, opening.3))
            .collect::<Vec<_>>(),
        [
            ("window", 18, 2000),
            ("frenchWindow", 19, 3000),
            ("window", 20, 2000)
        ]
    );
}

#[test]
fn a_terrace_end_has_no_opening_in_its_east_wall_where_its_neighbour_stands() {
    let engine = placed("terraceEnd", 0.0);

    assert!(openings(&engine).iter().all(|opening| opening.2 != 9));
    assert_eq!(
        stood(&engine)[..2],
        planned(&[("frontDoor", 8, 1500), ("window", 8, 4200)])
    );
}

#[test]
fn a_template_and_its_openings_are_one_undo_step() {
    let mut engine = placed("detachedHouse", 0.0);

    engine.undo().unwrap();

    assert_eq!(engine.elements().len(), 0);
}
