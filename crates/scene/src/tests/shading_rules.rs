//! Each shading rule through the year's run (ADR 35 *Physics*, ADR 37, #994): what shades raises
//! the run's beam shading loss, what never shades leaves every result as it was, neighbours
//! shade hidden or shown, and a horizon closes the sky above a flat module by cos²h.
//!
//! The house is `year_run::house`: modules 15 to 17 lie about x 3, z 6.5 on the south face 11 of
//! a Satteldach whose south wall, edge 8, stands at z 8; south is +z.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};
use sunreye_pv::{Horizon, Plan};

use super::car_places::car_place;
use super::fences::fence;
use super::ground_surfaces::surface;
use super::lay_row::{row, tap};
use super::obstacles::obstacle;
use super::openings::{apply, window as opening};
use super::racks::flat;
use super::roof_chimneys::chimney;
use super::roof_windows::{metre, window};
use super::strings::{set, string};
use super::wiring::wire;
use super::year_run::{bytes, house, lost, winter, year};
use crate::{Engine, Neighbour, Shown, YearResults};

/// The winter run of `engine`.
fn ran(mut engine: Engine) -> YearResults {
    year(&mut engine, &winter())
}

/// The house with what `steps` add.
fn with(steps: &[Value]) -> Engine {
    let mut engine = house();

    for step in steps {
        apply(&mut engine, step).unwrap();
    }

    engine
}

/// The run's beam shading loss over its light on the planes.
fn beam_shading(results: &YearResults) -> f64 {
    lost(results, "beam_shading").unwrap_or(0.0) / results.chain.planes.total
}

#[test]
fn each_kind_that_shades_raises_the_beam_shading_loss_of_the_modules_north_of_it() {
    let bare = beam_shading(&ran(house()));
    let tall = |kind: &str, sized: Value| obstacle(kind, [3.2, 12.0], &sized);
    let cases = [
        ("a roof chimney", chimney(11, [3.2, 7.6], &json!({}))),
        (
            "a box",
            tall("box", json!({"width": 4.0, "depth": 1.0, "height": 9.0})),
        ),
        (
            "a cylinder",
            tall("cylinder", json!({"radius": 0.6, "height": 12.0})),
        ),
        (
            "a broadleaf tree",
            tall(
                "tree",
                json!({"crown": "broadleaf", "radius": 2.0, "height": 10.0}),
            ),
        ),
        (
            "a conifer",
            tall(
                "tree",
                json!({"crown": "conifer", "radius": 2.0, "height": 12.0}),
            ),
        ),
        (
            "a hedge",
            tall("hedge", json!({"length": 8.0, "depth": 0.8, "height": 7.0})),
        ),
        (
            "another building",
            json!({
                "op": "placeRoof", "roof": "flachdach", "corner": [0, 11], "width": 10,
                "depth": 4, "eaveHeight": 8, "top": 8.3
            }),
        ),
    ];

    for (what, added) in cases {
        let shaded = beam_shading(&ran(with(&[added])));

        assert!(shaded > bare + 0.01, "{what}: {shaded} against {bare}");
    }
}

#[test]
fn what_never_shades_leaves_every_result_as_it_was() {
    let bare = bytes(&ran(house()));
    let ground = |at: [f64; 2]| at;
    let cases = [
        ("a roof window", window(11, [7.0, 6.0], &metre())),
        (
            "existing PV",
            json!({
                "op": "add", "object": {"kind": "existingPv", "width": 1.0, "length": SQRT_2},
                "place": {"part": 2, "face": 11, "centre": [7.0, 6.0]},
            }),
        ),
        ("an opening", opening(8, 2.0)),
        ("a ground surface", surface(ground([3.0, 11.0]), &json!({}))),
        ("a fence", fence(ground([3.0, 10.0]), &json!({}))),
        ("a car place", car_place(ground([3.0, 12.0]), &json!({}))),
        ("a module lying on the roof", tap(11, [7.0, 6.0])),
    ];

    for (what, added) in cases {
        let mut found = ran(with(&[added]));
        // A module added is in the answer, producing nothing.
        found
            .modules
            .retain(|module| module.id.0 <= 17 || module.energy != 0.0);
        assert_eq!(bytes(&found), bare, "{what}");
    }
}

/// A wall 9 m tall along z 11, 10 m long, the face of a neighbour south of the house.
fn neighbour(shown: Shown) -> Neighbour {
    Neighbour {
        id: "DEHE0001".into(),
        faces: vec![vec![
            [0.0, 0.0, 11.0],
            [10.0, 0.0, 11.0],
            [10.0, 9.0, 11.0],
            [0.0, 9.0, 11.0],
        ]],
        shown,
    }
}

#[test]
fn a_neighbour_shades_hidden_or_shown_and_a_deleted_one_does_not() {
    let around = |shown: Shown| {
        let mut engine = house();

        engine.surround(vec![neighbour(shown)]);

        ran(engine)
    };
    let bare = ran(house());

    let shown = around(Shown::Shown);

    assert!(beam_shading(&shown) > beam_shading(&bare) + 0.01);
    assert_eq!(bytes(&around(Shown::Hidden)), bytes(&shown));
    assert_eq!(bytes(&around(Shown::Deleted)), bytes(&bare));
}

#[test]
fn a_neighbour_is_never_saved() {
    let mut engine = house();
    let saved = engine.save().unwrap();

    engine.surround(vec![neighbour(Shown::Shown)]);

    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_uniform_horizon_at_h_leaves_a_flat_module_cos_squared_h_of_the_sky() {
    let mut engine = flat();

    // Field 13 and its one module, 14, lying level on the Flachdach.
    apply(&mut engine, &row(11, [5.0, 4.0], [5.0, 4.0])).unwrap();
    let id = apply(&mut engine, &string("S")).unwrap().created[0].0;
    apply(&mut engine, &wire(&[14], &json!(id))).unwrap();
    for (property, value) in [("device", json!(8)), ("input", json!(1))] {
        apply(&mut engine, &set(id, property, &value)).unwrap();
    }
    let mut plan = Plan::compile(&engine.plant());

    for h in [10.0_f64, 20.0, 40.0] {
        let profile: Vec<[f64; 2]> = (-180..180).map(|degree| [f64::from(degree), h]).collect();
        let views = plan.sky_views(Some(&Horizon::new(&profile).unwrap()));
        let expected = h.to_radians().cos().powi(2);

        assert_eq!(views[0].len(), 3, "{views:?}");
        for view in &views[0] {
            assert!(
                (view - expected).abs() <= 0.002,
                "{h}°: {view} against {expected}"
            );
        }
    }
}
