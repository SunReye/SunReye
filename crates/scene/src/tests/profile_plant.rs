//! The profile's plant (ADR 37, #996) built through the scene's own steps: the owner-like house of
//! `pv`'s `tests/profile.rs`, an 18 m × 10 m Satteldach at 35° with a chimney on its south face, a
//! neighbour, a broadleaf and a pole to the south and a conifer to the north-west; 30 modules on
//! the south face in two strings, 16 on the north in one, on two MPPT inputs of one inverter. Its
//! saved document is what the year's-run benchmark loads, natively and in WASM.

use serde_json::{Value, json};

use super::obstacles::obstacle;
use super::openings::{apply, read};
use super::roof_chimneys::chimney;
use super::strings::{set, string};
use super::wiring::wire;
use crate::{Engine, Id};

/// The benchmark's copy of the saved document.
const SAVED: &str = include_str!("../../benches/year/plant.json");

/// The inverter all three strings are on: two inputs of 150 to 850 V, 180 V to start and 26 A.
fn inverter() -> Engine {
    let input = json!({
        "maxCurrent": 26.0, "minVoltage": 150.0, "maxVoltage": 850.0, "startVoltage": 180.0
    });
    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"8": {
            "maker": "Deye", "model": "SUN-12K", "maxInputVoltage": 1000.0, "acRating": 12000.0,
            "efficiency": 97.6, "inputs": [input, input]
        }}}
    });
    let mut engine = Engine::default();

    engine.load(&document.to_string()).unwrap();

    engine
}

/// The modules a row laid, in the order laid.
fn laid(engine: &mut Engine, face: u64, z: f64, (from, columns): (f64, u32)) -> Vec<u64> {
    let pitch: f64 = 1.134 + 0.02;
    let to = pitch.mul_add(f64::from(columns - 1), from);
    let row = json!({
        "op": "layRow", "face": face, "start": [from, z], "end": [to, z], "orientation": "portrait"
    });
    let created: Vec<Id> = apply(engine, &row).unwrap().created;

    created
        .into_iter()
        .filter(|id| read(engine, id.0)["kind"] == "module")
        .map(|id| id.0)
        .collect()
}

/// A string of `modules` on input `input` of inverter 8, losing 2 % of its current.
fn strung(engine: &mut Engine, name: &str, modules: &[u64], input: u32) {
    let id = apply(engine, &string(name)).unwrap().created[0].0;

    apply(engine, &wire(modules, &json!(id))).unwrap();
    let sets = [
        ("device", json!(8)),
        ("input", json!(input)),
        ("loss", json!(2.0)),
    ];
    for (property, value) in sets {
        apply(engine, &set(id, property, &value)).unwrap();
    }
}

/// The profile's plant.
pub(super) fn profile_plant() -> Engine {
    let mut engine = inverter();
    let rise = 5.0 * 35.0_f64.to_radians().tan();
    let steps: [Value; 7] = [
        json!({
            "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 18, "depth": 10,
            "eaveHeight": 3, "top": 3.0 + rise
        }),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "PROFILE", "pmax": 399.84, "vmp": 34.0, "imp": 11.76,
            "voc": 41.0, "isc": 12.5, "powerCoefficient": -0.35, "voltageCoefficient": -0.27,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.722, "bypassDiodes": 3
        }}),
        chimney(11, [14.0, 7.5], &json!({})),
        obstacle(
            "box",
            [-3.5, 16.0],
            &json!({"width": 5.0, "depth": 4.0, "height": 7.0}),
        ),
        obstacle(
            "tree",
            [20.0, 14.0],
            &json!({"crown": "broadleaf", "radius": 2.5, "height": 9.0}),
        ),
        obstacle(
            "tree",
            [-3.0, -3.0],
            &json!({"crown": "conifer", "radius": 2.0, "height": 10.0}),
        ),
        obstacle(
            "cylinder",
            [9.0, 16.0],
            &json!({"radius": 0.1, "height": 8.0}),
        ),
    ];
    for step in &steps {
        apply(&mut engine, step).unwrap();
    }
    let south: Vec<u64> = [9.0, 7.55, 6.1]
        .into_iter()
        .flat_map(|z| laid(&mut engine, 11, z, (1.0, 10)))
        .collect();
    let north: Vec<u64> = [1.0, 2.45]
        .into_iter()
        .flat_map(|z| laid(&mut engine, 12, z, (3.0, 8)))
        .collect();
    let (first, third) = south.split_at(16);
    strung(&mut engine, "Süd 1", first, 1);
    strung(&mut engine, "Nord", &north, 1);
    strung(&mut engine, "Süd 2", third, 2);

    engine
}

#[test]
fn the_profiles_plant_holds_46_modules_in_three_strings_on_two_inputs() {
    let plant = profile_plant().plant();

    let wired: Vec<usize> = plant
        .strings
        .iter()
        .map(|string| match &string.wiring {
            sunreye_pv::Wiring::Placed(modules) => modules.len(),
            sunreye_pv::Wiring::Typed { .. } => 0,
        })
        .collect();

    assert_eq!(wired, [16, 16, 14]);
    assert_eq!(plant.inverters.len(), 1);
    assert!(plant.occluders.len() > 30, "{}", plant.occluders.len());
}

#[test]
#[ignore = "writes the benchmark's copy: run it after changing the plant"]
fn write_the_profiles_plant() {
    let saved: Value = serde_json::from_str(&profile_plant().save().unwrap()).unwrap();
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/benches/year/plant.json");

    std::fs::write(path, serde_json::to_string_pretty(&saved).unwrap() + "\n").unwrap();
}

#[test]
fn the_benchmark_loads_the_profiles_plant_as_saved() {
    let saved: Value = serde_json::from_str(&profile_plant().save().unwrap()).unwrap();

    assert_eq!(saved, serde_json::from_str::<Value>(SAVED).unwrap());
}
