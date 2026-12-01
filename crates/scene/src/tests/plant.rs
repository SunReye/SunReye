//! The plant (ADR 34): the engine compiles its scene into the `pv` crate's plant input, so the
//! physics seam answers for what is drawn and wired.
//!
//! On the Satteldach of `wiring::laid`, modules 15, 16 and 17 lie in a row on the south face 11,
//! which falls south at 45°, and string 18 is "Süd". The module is the AIKO 440 W of
//! `module_types`: 34.38 V, 12.8 A at its peak, 1.134 m by 1.757 m.

use serde_json::{Value, json};
use sunreye_pv::{
    AcSide, InverterLimits, Location, Plan, Plane, PlantInverter, Weather, Wiring, clear_weather,
};

use super::module_types::module_type;
use super::obstacles::obstacle;
use super::openings::{apply, read};
use super::strings::{set, string};
use super::wiring::{laid, wire};
use crate::Engine;

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 11:00 UTC on 2026-12-21: the sun stands low in the south.
const DECEMBER_NOON: i64 = 1_797_850_800;

fn noon() -> Weather {
    clear_weather(DECEMBER_NOON, BERLIN)
}

/// The house with modules 17, 15 and 16 wired in that order into string 18, on input 1 of
/// inverter 8.
fn wired() -> Engine {
    let mut engine = laid();

    apply(&mut engine, &wire(&[17, 15, 16], &json!(18))).unwrap();
    on(&mut engine, 18, 8, 1);

    engine
}

/// Puts string `id` on input `input` of inverter `device`.
fn on(engine: &mut Engine, id: u64, device: u32, input: u32) {
    for (property, value) in [("device", json!(device)), ("input", json!(input))] {
        apply(engine, &set(id, property, &value)).unwrap();
    }
}

/// A module's three numbers read as `name`.
fn vector(engine: &Engine, id: u64, name: &str) -> [f64; 3] {
    serde_json::from_value(read(engine, id)[name].clone()).unwrap()
}

/// The watts the plant's first string carries at a clear December noon in Berlin.
fn watts(engine: &Engine) -> f64 {
    Plan::compile(&engine.plant())
        .at(BERLIN, &noon(), None)
        .strings[0]
}

/// A box 4 m wide and 8 m high with its middle at the ground spot `[x, z]`.
fn tower(ground: [f64; 2]) -> Value {
    let sized = json!({"width": 4.0, "depth": 1.0, "height": 8.0});

    obstacle("box", ground, &sized)
}

#[test]
fn a_string_without_placed_modules_compiles_to_its_count_of_like_modules_on_its_plane() {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    let id = apply(&mut engine, &string("West")).unwrap().created[0].0;
    for (property, value) in [
        ("moduleType", json!(1)),
        ("count", json!(12)),
        ("tilt", json!(30)),
        ("azimuth", json!(90)),
        ("loss", json!(1.5)),
    ] {
        apply(&mut engine, &set(id, property, &value)).unwrap();
    }
    on(&mut engine, id, 8, 2);

    let compiled = engine.plant();

    let [west] = &compiled.strings[..] else {
        panic!("{:?}", compiled.strings);
    };
    let Wiring::Typed {
        module: Some(module),
        count: 12,
        plane: Some(plane),
    } = west.wiring
    else {
        panic!("{west:?}");
    };
    assert_eq!([module.vmp, module.imp, module.voc], [34.38, 12.8, 40.82]);
    assert_eq!(
        plane,
        Plane {
            tilt: 30.0,
            azimuth: 90.0
        }
    );
    assert_eq!((west.device, west.input), (Some(8), Some(2)));
    assert!((west.loss - 1.5).abs() < 1e-12, "{west:?}");
    assert_eq!(compiled.modules.len(), 0);
    // 12 × 440 W facing west at a third of the way up: a few hundred watts of a low sun.
    let found = Plan::compile(&compiled).at(BERLIN, &noon(), None);
    assert!(
        found.strings[0] > 300.0 && found.strings[0] < 2000.0,
        "{found:?}"
    );
}

#[test]
fn a_string_of_placed_modules_names_them_in_wiring_order_each_on_its_faces_plane_at_its_place() {
    let engine = wired();

    let plant = engine.plant();

    let Wiring::Placed(order) = &plant.strings[0].wiring else {
        panic!("{:?}", plant.strings);
    };
    let placed: Vec<_> = order.iter().map(|&at| plant.modules[at]).collect();
    for (module, id) in placed.iter().zip([17, 15, 16]) {
        assert_eq!((module.plane.tilt, module.plane.azimuth), (45.0, 0.0));
        assert!((module.kind.width - 1.134).abs() < 1e-12);
        // Its middle as it is drawn, a few centimetres above the roof: x east, −z north, y up.
        let [corner, across, up] = ["corner", "across", "up"].map(|name| vector(&engine, id, name));
        let drawn: Vec<f64> = (0..3)
            .map(|axis| corner[axis] + across[axis] / 2.0 + up[axis] / 2.0)
            .collect();
        let place = module.place.unwrap();
        let apart = [
            place.centre[0] - drawn[0],
            place.centre[1] + drawn[2],
            place.centre[2] - drawn[1],
        ];
        assert!(
            apart.iter().all(|axis| axis.abs() < 0.05),
            "module {id} at {:?}, drawn at {drawn:?}",
            place.centre
        );
        assert!(!place.landscape);
    }
}

#[test]
fn what_stands_between_the_modules_and_the_sun_shades_them_and_what_stands_behind_does_not() {
    let open = watts(&wired());
    // The modules lie around x 3, z 6.5; south is +z.
    let mut shaded = wired();
    apply(&mut shaded, &tower([3.0, 11.0])).unwrap();
    let mut behind = wired();
    apply(&mut behind, &tower([3.0, -3.0])).unwrap();

    // 3 × 440 W on a 45° south roof under a clear December noon.
    assert!(open > 400.0 && open < 1320.0, "{open} W");
    assert!(
        watts(&shaded) < 0.5 * open,
        "{} W behind the tower of {open} W",
        watts(&shaded)
    );
    assert_eq!(watts(&behind).to_bits(), open.to_bits());
}

/// An inverter taking `volts` that lists `inputs` inputs as `input`.
fn limits(input: &Value, volts: f64, inputs: usize) -> InverterLimits {
    let listed: sunreye_pv::MpptInput = serde_json::from_value(input.clone()).unwrap();

    InverterLimits {
        max_input_voltage: Some(volts),
        inputs: Some(vec![(&listed).into(); inputs]),
    }
}

#[test]
fn the_plants_inverters_are_those_a_type_a_profile_or_a_string_names() {
    let input = json!({
        "maxCurrent": 16.0, "minVoltage": 90.0, "maxVoltage": 560.0, "startVoltage": 120.0
    });
    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"7": {
            "maker": "Deye", "model": "SUN", "maxInputVoltage": 600.0, "acRating": 5000.0,
            "efficiency": 97.0, "inputs": [input]
        }}}
    });
    let mut engine = Engine::default();
    engine.load(&document.to_string()).unwrap();
    engine.hand(
        serde_json::from_value(json!({"8": {"maxInputVoltage": 800.0, "inputs": [input, input]}}))
            .unwrap(),
    );
    let id = apply(&mut engine, &string("Süd")).unwrap().created[0].0;
    on(&mut engine, id, 9, 1);

    let plant = engine.plant();

    let limits = |volts, inputs| limits(&input, volts, inputs);
    assert_eq!(
        plant.inverters,
        vec![
            PlantInverter {
                device: 7,
                limits: limits(600.0, 1),
                ac: Some(AcSide {
                    rating: 5000.0,
                    efficiency: 97.0
                }),
            },
            PlantInverter {
                device: 8,
                limits: limits(800.0, 2),
                ac: None,
            },
            PlantInverter {
                device: 9,
                limits: InverterLimits {
                    max_input_voltage: None,
                    inputs: None
                },
                ac: None,
            },
        ]
    );
}

#[test]
fn a_wired_strings_optimizers_pass_on_its_modules_power_at_their_types_efficiency() {
    let at = |efficiency: f64| {
        let mut engine = wired();
        let mut sent = super::optimizers::optimizer_type("P", 1);

        sent["type"]["efficiency"] = json!(efficiency);
        apply(&mut engine, &sent).unwrap();
        apply(&mut engine, &super::optimizers::attach(&[15, 16, 17], 19)).unwrap();

        watts(&engine)
    };

    let (whole, most) = (at(99.0), at(89.1));

    assert!(whole > 100.0, "{whole} W");
    assert!(
        (most - 0.9 * whole).abs() < 1e-6 * whole,
        "{most} W of {whole} W"
    );
}
