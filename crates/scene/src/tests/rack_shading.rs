//! Rack rows shade (ADR 35 *Racks*, #991): each racked module is handed to `pv` as the tilted face
//! it is drawn as, so a rack's rows shade each other and what stands behind them; its frame, and
//! modules lying on a roof face or hanging on a railing, shade nothing.
//!
//! The Flachdach of `racks::flat` is level at 3 m, its face 11 from x −0.3 to 10.3 and z −0.3 to
//! 8.3; an unturned rack faces south. The usual rack about [5, 4] is field 13, its modules 14 to
//! 17 in its front row and 18 to 21 behind, portrait at 15°.

use std::collections::BTreeSet;

use serde_json::{Value, json};
use sunreye_pv::{Plan, PlantModule, ShadingTable, Sun};

use super::balconies::balcony;
use super::lay_row::tap;
use super::module_types::datasheet;
use super::obstacles::obstacle;
use super::openings::apply;
use super::placed;
use super::racks::{flat, rack, wide};
use super::roof_chimneys::chimney;
use super::strings::{set, string};
use super::wiring::wire;
use crate::{Engine, Id, ReadyRoof, Shading, Solid};

/// The sun due south, `elevation` degrees up.
fn south(elevation: f64) -> Sun {
    Sun {
        zenith: 90.0 - elevation,
        azimuth: 0.0,
    }
}

/// Wires `modules` into a new string on its own input of inverter 8, in the plant's order after
/// those wired before.
fn strung(engine: &mut Engine, modules: &[u64]) {
    let id = apply(engine, &string("S")).unwrap().created[0].0;
    let input = engine.plant().strings.len();

    apply(engine, &wire(modules, &json!(id))).unwrap();
    for (property, value) in [("device", json!(8)), ("input", json!(input))] {
        apply(engine, &set(id, property, &value)).unwrap();
    }
}

/// How much of each substring of each string of `engine`'s plant lies in beam shade under
/// `sun`.
fn beam_shade(engine: &Engine, sun: Sun) -> Vec<Vec<f64>> {
    Plan::compile(&engine.plant()).beam_shade(sun)
}

/// Rows of landscape modules at 30°, `spacing` apart, as a rack field's recipe: a module reaches
/// 1.134 cos 30° = 0.982079 m north and rises 0.567 m. Four columns and two rows.
fn recipe(spacing: f64) -> Value {
    json!({
        "orientation": "landscape", "tilt": 30.0, "spacing": spacing,
        "width": 7.09, "length": spacing + 0.99,
    })
}

/// Each row of rack field 13 a string: its front row 14 to 17, its back row 18 to 21.
fn strung_by_row(mut engine: Engine) -> Engine {
    strung(&mut engine, &[14, 15, 16, 17]);
    strung(&mut engine, &[18, 19, 20, 21]);

    engine
}

/// The rows of [`recipe`] on the Flachdach, each a string.
fn rows(spacing: f64) -> Engine {
    let mut engine = flat();

    apply(&mut engine, &rack([5.0, 4.0], &recipe(spacing))).unwrap();

    strung_by_row(engine)
}

/// A rack field of `sized` on the ground east of the Flachdach, about [20, 4].
fn grounded(sized: &Value) -> Engine {
    let mut engine = flat();
    let mut object = json!({"kind": "rackField"});

    for (name, value) in sized.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    apply(
        &mut engine,
        &json!({"op": "add", "object": object, "place": {"ground": [20.0, 4.0]}}),
    )
    .unwrap();

    engine
}

/// The corners of each face `shading` holds under `id`, to the micrometre.
fn faces(shading: &Shading, id: u64) -> Vec<Vec<[f64; 3]>> {
    let micro = |at: f64| (at * 1e6).round() / 1e6 + 0.0;
    let own = shading.faces.iter().filter(|face| face.id == Id(id));

    own.map(|face| face.corners.iter().map(|at| at.map(micro)).collect())
        .collect()
}

fn ids(shading: &Shading) -> BTreeSet<Id> {
    shading.faces.iter().map(|face| face.id).collect()
}

#[test]
fn a_racked_module_shades_as_the_tilted_face_it_is_drawn_as_and_its_frame_not() {
    let mut engine = flat();
    let bare = ids(&engine.shading().unwrap());

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    let shading = engine.shading().unwrap();
    let added: BTreeSet<Id> = ids(&shading).difference(&bare).copied().collect();

    assert_eq!(added, (14..=21).map(Id).collect());
    // Module 15, the front row's second: drawn from its lower left [3.854, 3.02, 6.155], 1.134 m
    // east and 1.757 m up its slope, which rises 0.454745 m over 1.697132 m north. Round from
    // its lower left, counter-clockwise seen from its front.
    assert_eq!(
        faces(&shading, 15),
        vec![vec![
            [3.854, 3.02, 6.155],
            [4.988, 3.02, 6.155],
            [4.988, 3.474_745, 4.457_868],
            [3.854, 3.474_745, 4.457_868],
        ]]
    );
}

#[test]
fn a_racked_module_is_planted_where_its_face_shades_and_never_shades_itself() {
    let mut engine = flat();

    // One row: nothing stands before it.
    apply(&mut engine, &rack([5.0, 4.0], &json!({"length": 1.7}))).unwrap();
    strung(&mut engine, &[14, 15, 16, 17]);

    let shading = engine.shading().unwrap();
    let plant = engine.plant();

    // The row's front stands at z 4.85. Module 15's face, drawn 2 cm over the roof, has its
    // middle half its 1.697132 m north of that and half its 0.454745 m up: x 4.421, y 3.2473725,
    // z 4.001434, which east, north and up is x, −z and y.
    let centre = plant.modules[1].place.unwrap().centre;
    let middle = [4.421, -4.001_434, 3.247_372_5];

    for axis in 0..3 {
        assert!((centre[axis] - middle[axis]).abs() < 1e-6, "{centre:?}");
    }
    assert_eq!(faces(&shading, 15).len(), 1);

    // A high sun, a low one, and one low in the east and in the west along the row.
    for sun in [
        south(60.0),
        south(4.0),
        Sun {
            zenith: 85.0,
            azimuth: -80.0,
        },
        Sun {
            zenith: 85.0,
            azimuth: 80.0,
        },
    ] {
        assert_eq!(beam_shade(&engine, sun), vec![vec![0.0; 12]], "{sun:?}");
    }
}

#[test]
fn at_a_low_sun_a_back_rows_lower_substrings_are_shaded_and_the_front_rows_not() {
    // The front row's top stands 0.567 m up, 2 − 0.982079 m before the back row's foot. Under a
    // sun 20° up its shadow ends (0.567 − 1.017921 tan 20°) / (sin 30° + tan 20° cos 30°) =
    // 0.2410 m up the back row's slope: in the lowest of each module's three strips, 0.378 m
    // each, past the samples at its foot and its middle (0.189 m), short of the one at its top.
    // By the trapezoid rule those are 3 of its 4 parts.
    let engine = rows(2.0);

    let shade = beam_shade(&engine, south(20.0));

    let [front, back] = &shade[..] else {
        panic!("{shade:?}");
    };
    assert_eq!(front, &vec![0.0; 12]);
    assert_eq!(back, &[0.75, 0.0, 0.0].repeat(4));
}

#[test]
fn rows_spaced_past_the_shadow_leave_the_back_row_unshaded() {
    // The shadow of a top 0.567 m up reaches 0.567 / tan 20° = 1.5578 m: rows 2.6 m apart
    // leave 1.617921 m between a top and the next foot.
    let engine = rows(2.6);

    let shade = beam_shade(&engine, south(20.0));

    assert_eq!(shade, vec![vec![0.0; 12]; 2]);
}

#[test]
fn a_rack_field_on_the_ground_shades_as_one_on_a_roof_face_does() {
    // The usual rack: module 15 is drawn from [18.854, 0.02, 6.155], as on the roof 3 m lower.
    let shading = grounded(&json!({})).shading().unwrap();

    assert_eq!(
        faces(&shading, 15),
        vec![vec![
            [18.854, 0.02, 6.155],
            [19.988, 0.02, 6.155],
            [19.988, 0.474_745, 4.457_868],
            [18.854, 0.474_745, 4.457_868],
        ]]
    );
    assert_eq!(faces(&shading, 13), Vec::<Vec<[f64; 3]>>::new());

    // Its rows shade each other as the roof's do, and not once they stand apart.
    let near = strung_by_row(grounded(&recipe(2.0)));
    let apart = strung_by_row(grounded(&recipe(2.6)));

    assert_eq!(
        beam_shade(&near, south(20.0)),
        vec![vec![0.0; 12], [0.75, 0.0, 0.0].repeat(4)]
    );
    assert_eq!(beam_shade(&apart, south(20.0)), vec![vec![0.0; 12]; 2]);
}

/// The corners of `module` as `pv` lays its sample points from its centre, its plane and its
/// size (ADR 17: azimuth 0 south, −90 east), east, north and up: from its lower left,
/// counter-clockwise seen from its front. Portrait: its width across, its height up its slope.
fn sampled(module: &PlantModule) -> [[f64; 3]; 4] {
    let (tilt, azimuth) = (
        module.plane.tilt.to_radians(),
        module.plane.azimuth.to_radians(),
    );
    let across = [azimuth.cos(), -azimuth.sin(), 0.0].map(|at| at * module.kind.width / 2.0);
    let up = [
        azimuth.sin() * tilt.cos(),
        azimuth.cos() * tilt.cos(),
        tilt.sin(),
    ]
    .map(|at| at * module.kind.height / 2.0);
    let centre = module.place.unwrap().centre;
    let at = |a: f64, u: f64| [0, 1, 2].map(|axis| centre[axis] + a * across[axis] + u * up[axis]);

    [at(-1.0, -1.0), at(1.0, -1.0), at(1.0, 1.0), at(-1.0, 1.0)]
}

#[test]
fn a_turned_racks_faces_lie_where_pv_samples_its_modules_and_it_never_shades_itself() {
    // One row on the ground, turned 37° about its middle: it faces 37° off south.
    let mut engine = grounded(&json!({"length": 1.7}));

    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [13], "centre": [20.0, 4.0], "angle": 37.0}),
    )
    .unwrap();
    strung(&mut engine, &[14, 15, 16, 17]);

    let shading = engine.shading().unwrap();
    let plant = engine.plant();

    assert!((plant.modules[0].plane.azimuth.abs() - 37.0).abs() < 1e-9);
    for (module, id) in plant.modules.iter().zip(14..) {
        let face = shading.faces.iter().find(|face| face.id == Id(id)).unwrap();

        for (corner, sample) in face.corners.iter().zip(sampled(module)) {
            let [x, y, z] = *corner;

            for (found, expected) in [x, -z, y].into_iter().zip(sample) {
                assert!((found - expected).abs() < 1e-9, "{face:?} {sample:?}");
            }
        }
    }

    // Suns before it, low along its row from either end, and behind it.
    for azimuth in [-170.0, -127.0, -53.0, -37.0, 0.0, 37.0, 53.0, 127.0, 170.0] {
        for zenith in [30.0, 86.0] {
            let sun = Sun { zenith, azimuth };

            assert_eq!(beam_shade(&engine, sun), vec![vec![0.0; 12]], "{sun:?}");
        }
    }
}

#[test]
fn a_rack_row_shades_the_module_lying_behind_it() {
    let mut engine = flat();

    // A module lying flat on the face, a metre north of where the rack's one row will end.
    apply(&mut engine, &tap(11, [5.0, 2.0])).unwrap();
    strung(&mut engine, &[14]);
    let open = beam_shade(&engine, south(10.0));

    apply(&mut engine, &rack([5.0, 4.0], &json!({"length": 1.7}))).unwrap();

    let behind = beam_shade(&engine, south(10.0));

    assert_eq!(open, vec![vec![0.0; 3]]);
    assert!(behind[0].iter().all(|&shaded| shaded > 0.0), "{behind:?}");
}

/// The `pv` proof's field of rows (ADR 17, `docs/pv-proof.md`) built by the engine: landscape
/// modules at 25°, rows 2.5 m apart, here three rows of thirty on a roof 60 m wide. pvlib's
/// `vf_row_sky_2d_integ` gives the view of the sky from each of a module's three strips up its
/// slope, 0.378 m each, behind an endless row: 0.93321 at its foot, 0.96947 and 0.99180.
#[test]
fn at_the_foot_of_a_row_in_a_long_field_a_substring_sees_the_sky_of_the_closed_form() {
    let mut engine = wide();
    let sized = json!({
        "orientation": "landscape", "tilt": 25.0, "spacing": 2.5,
        "width": 30.0f64.mul_add(1.777, -0.02) + 0.001, "length": 6.03,
    });

    apply(&mut engine, &rack([30.0, 50.0], &sized)).unwrap();
    // The middle module of the back row, then the front row's: rows of 30 from id 14.
    strung(&mut engine, &[14 + 60 + 15]);
    strung(&mut engine, &[14 + 15]);

    let views = Plan::compile(&engine.plant()).sky_views(&mut ShadingTable::default(), None);

    let [back, front] = &views[..] else {
        panic!("{views:?}");
    };
    for (view, pvlib) in back.iter().zip([0.93321, 0.96947, 0.99180]) {
        assert!((view - pvlib).abs() <= 0.002, "{back:?}");
    }
    assert_eq!(back.len(), 3);
    assert!(front.iter().all(|&view| view > 0.999), "{front:?}");
}

/// A face or a solid by its id and its numbers' bits.
type Bits = Vec<(Id, Vec<[u64; 3]>)>;

/// The faces and the solids of `shading`, each number by its bits.
fn bits(shading: &Shading) -> [Bits; 2] {
    let faces = shading.faces.iter().map(|face| {
        let corners = face.corners.iter().map(|at| at.map(f64::to_bits));

        (face.id, corners.collect())
    });
    let solids = shading.solids.iter().map(|solid| {
        let (Solid::Sphere { centre: at, radius }
        | Solid::Cylinder {
            base: at, radius, ..
        }
        | Solid::Cone {
            base: at, radius, ..
        }) = solid.solid;

        (solid.id, vec![at.map(f64::to_bits), [radius.to_bits(); 3]])
    });

    [faces.collect(), solids.collect()]
}

#[test]
fn modules_lying_on_a_roof_face_or_hanging_on_a_railing_shade_nothing() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut small = datasheet("SMALL");

    small["width"] = json!(0.4);
    small["height"] = json!(0.8);
    small["kind"] = json!("module");
    apply(&mut engine, &json!({"op": "addType", "type": small})).unwrap();
    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    let bare = bits(&engine.shading().unwrap());

    // A row hung along the balcony's front side, and a module laid on the south roof face.
    let hung = apply(
        &mut engine,
        &json!({"op": "fillFace", "face": 14, "side": "front", "orientation": "portrait"}),
    )
    .unwrap();
    let laid = apply(&mut engine, &tap(11, [5.0, 6.0])).unwrap();

    assert!(hung.created.len() > 2 && laid.created.len() == 2);
    assert_eq!(bits(&engine.shading().unwrap()), bare);
}

#[test]
fn a_scene_shades_as_before_its_rack_field_to_the_bit_once_the_rack_field_is_gone() {
    let mut engine = flat();

    apply(&mut engine, &chimney(11, [2.0, 7.0], &json!({}))).unwrap();
    apply(&mut engine, &obstacle("tree", [14.0, 4.0], &json!({}))).unwrap();

    let bare = bits(&engine.shading().unwrap());

    apply(&mut engine, &rack([5.0, 4.0], &json!({}))).unwrap();

    // What shaded before is handed over first and as it was; the racked modules' faces follow.
    let [faces, solids] = bits(&engine.shading().unwrap());

    assert_eq!(faces.len(), bare[0].len() + 8);
    assert_eq!(faces[..bare[0].len()], bare[0][..]);
    assert_eq!(solids, bare[1]);

    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    assert_eq!(bits(&engine.shading().unwrap()), bare);
}

#[test]
fn a_left_out_place_shades_nothing_and_the_module_behind_it_sees_the_sun() {
    let mut engine = rows(2.0);

    // Module 15, the front row's second, left out (#988).
    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();

    let shading = engine.shading().unwrap();
    let shade = beam_shade(&engine, south(20.0));

    assert_eq!(
        ids(&shading)
            .into_iter()
            .filter(|id| (13..=21).contains(&id.0))
            .collect::<Vec<_>>(),
        [14, 16, 17, 18, 19, 20, 21].map(Id)
    );
    assert_eq!(shade[0], vec![0.0; 9]);
    // Module 19, behind the left-out place, sees the sun; its neighbours are shaded as before.
    assert_eq!(
        shade[1],
        [
            [0.75, 0.0, 0.0],
            [0.0; 3],
            [0.75, 0.0, 0.0],
            [0.75, 0.0, 0.0]
        ]
        .concat()
    );
}

#[test]
fn a_back_to_back_pair_shades_neither_side_and_each_face_lies_where_pv_samples_it() {
    // One pair on the ground, 3.5 m wide: its rows run north along its 4.31 m length, three
    // modules each, 14 to 16 facing west and 17 to 19 east (#988).
    let mut engine = grounded(&json!({"spacing": 3.5, "width": 3.5}));

    let mut pairs = set(13, "backToBack", &json!(true));

    pairs["tilt"] = json!(15.0);
    pairs["spacing"] = json!(3.5);
    apply(&mut engine, &pairs).unwrap();

    strung(&mut engine, &[14, 15, 16]);
    strung(&mut engine, &[17, 18, 19]);

    let shading = engine.shading().unwrap();
    let plant = engine.plant();
    let azimuths: Vec<f64> = plant
        .modules
        .iter()
        .map(|module| module.plane.azimuth)
        .collect();

    assert_eq!(azimuths, [90.0, 90.0, 90.0, -90.0, -90.0, -90.0]);
    for (module, id) in plant.modules.iter().zip(14..) {
        let face = shading.faces.iter().find(|face| face.id == Id(id)).unwrap();

        for (corner, sample) in face.corners.iter().zip(sampled(module)) {
            let [x, y, z] = *corner;

            for (found, expected) in [x, -z, y].into_iter().zip(sample) {
                assert!((found - expected).abs() < 1e-9, "{id} {face:?} {sample:?}");
            }
        }
    }

    // Suns 60° up from the east, the south, the west and the north: its tops meet, so neither
    // side shades the other.
    for azimuth in [-90.0, 0.0, 90.0, 180.0] {
        let sun = Sun {
            zenith: 30.0,
            azimuth,
        };

        assert_eq!(beam_shade(&engine, sun), vec![vec![0.0; 9]; 2], "{sun:?}");
    }
}
