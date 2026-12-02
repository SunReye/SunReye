//! Each shading rule through the year's run (ADR 35 *Physics*, ADR 37, #994): what shades raises
//! the run's beam shading loss (a dormer, a fixed face, a balcony and a carport roof among them),
//! what never shades leaves every result as it was, neighbours shade hidden or shown, and a
//! horizon closes the sky above a flat module by cos²h, each read from the run's answer alone.
//!
//! The house is `year_run::house`: modules 15 to 17 lie about x 3, z 6.5 on the south face 11 of
//! a Satteldach whose south wall, edge 8, stands at z 8; south is +z.

use std::f64::consts::SQRT_2;

use serde_json::{Value, json};

use super::balconies::balcony;
use super::car_places::car_place;
use super::fences::fence;
use super::ground_surfaces::surface;
use super::lay_row::{row, tap};
use super::obstacles::obstacle;
use super::openings::{apply, window as opening};
use super::racks::flat;
use super::roof_chimneys::chimney;
use super::roof_windows::{metre, window};
use super::set::set as set_open;
use super::strings::{set, string};
use super::wiring::wire;
use super::year_run::{bytes, house, lost, run, winter, year};
use crate::{Engine, Kind, Neighbour, Shown, YearResults};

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

/// A flat-roofed building south of the house, 10 m by `depth` from z 10, its eaves at `eave`; the
/// house with it, and the new part's id.
fn south(depth: f64, eave: f64) -> (Engine, u64) {
    let mut engine = house();
    let created = apply(
        &mut engine,
        &json!({
            "op": "placeRoof", "roof": "flachdach", "corner": [0, 10], "width": 10,
            "depth": depth, "eaveHeight": eave, "top": eave + 0.3
        }),
    )
    .unwrap()
    .created;
    let part = engine
        .elements()
        .into_iter()
        .find(|one| one.kind == Kind::Part && created.contains(&one.id))
        .unwrap()
        .id
        .0;

    (engine, part)
}

/// `engine`'s scene loaded again with a fixed face over `polygon` added to part `part`: no edit
/// adds one yet, a document may.
fn with_fixed_face(engine: &Engine, part: u64, polygon: &Value) -> Engine {
    let mut saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let id = saved["nextId"].as_u64().unwrap();
    let owner = saved["scene"]["buildings"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .flat_map(|building| building["parts"].as_array_mut().unwrap().iter_mut())
        .find(|own| own["id"] == part)
        .unwrap();

    owner["fixedFaces"] = json!([{"id": id, "polygon": polygon}]);
    saved["nextId"] = json!(id + 1);

    let mut loaded = Engine::default();

    loaded.load(&saved.to_string()).unwrap();

    loaded
}

#[test]
fn a_dormer_a_fixed_face_a_balcony_and_a_carport_roof_shade_through_the_year_too() {
    let bare = beam_shading(&ran(house()));

    // A Satteldachgaube east of the modules on their own face, 2 m wide.
    let dormer = with(&[json!({
        "op": "placeDormer", "dormer": "satteldachgaube", "face": 11, "middle": [6.5, 6.0],
        "width": 2.0, "depth": 2.0
    })]);
    // A fixed face rising from 2 m at z 13 to 9 m at z 10.5 on a low building south of the house.
    let (low, part) = south(3.0, 2.0);
    let fixed = with_fixed_face(
        &low,
        part,
        &json!([
            [0.0, 2.0, 13.0],
            [10.0, 2.0, 13.0],
            [10.0, 9.0, 10.5],
            [0.0, 9.0, 10.5]
        ]),
    );
    // A balcony high on the south wall, under the modules, its railing 2 m tall.
    let balcony = with(&[balcony(
        8,
        1.0,
        &json!({"width": 5.0, "depth": 1.2, "floor": 2.9, "railing": 2.0}),
    )]);
    // A carport: an open part south of the house, its roof 5.5 m up on posts and 6 m deep, which
    // the winter sun reaches the modules under, never through.
    let (mut carport, part) = south(6.0, 5.5);
    set_open(&mut carport, &[part], "open", Some("true")).unwrap();

    for (what, engine) in [
        ("a dormer", dormer),
        ("a fixed face", fixed),
        ("a balcony", balcony),
        ("a carport roof", carport),
    ] {
        let shaded = beam_shading(&ran(engine));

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

/// Two December days at the hour under a dim overcast: no beam, and a sky so faint that Perez's
/// circumsolar share is nil, so all the light on a level module is the isotropic sky's.
fn overcast() -> Value {
    let (start, hours) = (1_797_724_800_i64, 48);
    let dim = vec![10.0; hours];

    json!({
        "start": start, "step": 3600, "ghi": dim, "dni": vec![0.0; hours], "dhi": dim,
        "temperature": vec![5.0; hours],
    })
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

    for h in [10.0_f64, 20.0, 40.0] {
        let profile: Vec<[f64; 2]> = (-180..180).map(|degree| [f64::from(degree), h]).collect();
        let results = year(&mut engine, &run(overcast(), &json!({"horizon": profile})));
        // What the horizon takes of the light on the planes: the sky it hides.
        let hidden = lost(&results, "horizon").unwrap() / results.chain.planes.total;
        let expected = 1.0 - h.to_radians().cos().powi(2);

        assert!(
            (hidden - expected).abs() <= 0.002,
            "{h}°: {hidden} hidden against {expected}"
        );
    }
}
