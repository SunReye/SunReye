//! The forecast reads the saved document's scene (ADR 17, 34, #995): what shades the modules lowers
//! their forecast, and micro-inverters are reckoned. The house is a Satteldach whose south face
//! carries two rows of modules, string A about x 3 and string B about x 7, in parallel on input 1
//! of device 1; south is +z.

use std::collections::HashMap;

use serde_json::{Value, json};
use sunreye_scene::{Engine, Kind};

use super::{BERLIN, HOUR, INVERTER, NOON, Plant, WEATHER, at, plant};
use crate::layout::Version;
use crate::solar::SolarForecast;
use crate::solar::model::MICRO_INVERTERS;

fn apply(engine: &mut Engine, step: &Value) -> Vec<u64> {
    let step = serde_json::from_value(step.clone()).unwrap();

    engine
        .apply(&step)
        .unwrap()
        .created
        .iter()
        .map(|id| id.0)
        .collect()
}

fn modules(engine: &Engine) -> Vec<u64> {
    engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == Kind::Module)
        .map(|element| element.id.0)
        .collect()
}

/// A keyed document of the house, its modules typed and laid, and `more`.
fn house(more: &[Value]) -> Engine {
    let mut engine = Engine::default();

    engine
        .load(r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#)
        .unwrap();
    for step in [
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
            "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
        }}),
        json!({"op": "layRow", "face": 11, "start": [0.6, 6.9], "end": [9.4, 6.9], "orientation": "portrait"}),
        json!({"op": "layRow", "face": 11, "start": [0.6, 5.0], "end": [9.4, 5.0], "orientation": "portrait"}),
    ] {
        apply(&mut engine, &step);
    }
    for step in more {
        apply(&mut engine, step);
    }

    engine
}

/// The house's two rows wired as strings A and B on input 1 of device 1.
fn wired(engine: &mut Engine) {
    let laid = modules(engine);
    let (a, b) = laid.split_at(laid.len() / 2);

    for row in [a, b] {
        let string = apply(engine, &json!({"op": "addString", "name": "S"}))[0];

        apply(engine, &json!({"op": "wire", "ids": row, "into": string}));
        for (property, value) in [("device", 1), ("input", 1)] {
            let set = json!({"op": "set", "ids": [string], "property": property, "value": value});

            apply(engine, &set);
        }
    }
}

/// A box 7 m tall just south of the house's south wall, shading string A's modules at noon.
fn tower() -> Value {
    json!({
        "op": "add",
        "object": {"kind": "obstacle", "obstacle": {
            "kind": "box", "width": 4.0, "depth": 1.0, "height": 7.0
        }},
        "place": {"ground": [3.2, 9.5]},
    })
}

/// `document` saved and forecast over noon: the stored version, then each string's forecast by
/// its place in the version, input 1's and device 1's.
struct Forecast {
    version: Version,
    strings: Vec<f64>,
    input: f64,
    inverter: f64,
}

async fn forecast(plant: &Plant, engine: &Engine) -> Forecast {
    let version = plant
        .layouts
        .draw(at(0), &engine.save().unwrap(), at(0))
        .await
        .unwrap();
    let solar = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    solar
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let mut strings = Vec::new();
    for string in &version.strings {
        let series = plant.forecast("pv.string.power", Some(string.id), &[NOON]);
        strings.push(series.await[0]);
    }

    Forecast {
        strings,
        input: plant.forecast("pv.mppt.power", Some(1), &[NOON]).await[0],
        inverter: plant.forecast("pv.power", None, &[NOON]).await[0],
        version,
    }
}

#[tokio::test]
async fn an_occluder_in_the_saved_document_lowers_the_forecast_of_the_modules_it_shades() {
    let bare = {
        let mut engine = house(&[]);

        wired(&mut engine);
        forecast(&plant(&[NOON]).await, &engine).await
    };
    let shaded = {
        let mut engine = house(&[tower()]);

        wired(&mut engine);
        forecast(&plant(&[NOON]).await, &engine).await
    };

    assert_eq!(bare.version.strings.len(), 2);
    assert_eq!(shaded.version.strings.len(), 2);
    let [bare_a, bare_b] = bare.strings[..] else {
        panic!("{:?}", bare.strings);
    };
    let [shaded_a, shaded_b] = shaded.strings[..] else {
        panic!("{:?}", shaded.strings);
    };
    // The tower stands over string A's modules: they lose a good part of their beam, the other
    // string only a little of the sky the tower covers.
    assert!(shaded_a < 0.5 * bare_a, "A: {shaded_a} against {bare_a}");
    assert!(shaded_b > 0.99 * bare_b, "B: {shaded_b} against {bare_b}");
    assert!(shaded.input < bare.input && shaded.inverter < bare.inverter);
}

/// The upper row of the house under micro-inverters of 400 W on one AC circuit, besides string A:
/// how many.
fn under_micro_inverters(engine: &mut Engine) -> usize {
    let laid = modules(engine);
    let (a, b) = laid.split_at(laid.len() / 2);
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 15.0
    });
    let kind = apply(
        engine,
        &json!({"op": "addType", "type": {
            "kind": "microInverter", "maker": "Maker", "model": "M1", "modulesServed": 1,
            "inputs": [input], "tracking": "tracked", "acRating": 400, "efficiency": 96.5,
            "maxOnCircuit": 8
        }}),
    )[0];
    let string = apply(engine, &json!({"op": "addString", "name": "S"}))[0];

    apply(engine, &json!({"op": "wire", "ids": a, "into": string}));
    for (property, value) in [("device", 1), ("input", 1)] {
        let set = json!({"op": "set", "ids": [string], "property": property, "value": value});

        apply(engine, &set);
    }
    apply(engine, &json!({"op": "attach", "ids": b, "type": kind}));
    let micro: Vec<u64> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == Kind::MicroInverter)
        .map(|element| element.id.0)
        .collect();

    apply(engine, &json!({"op": "wire", "ids": micro, "into": "new"}));

    micro.len()
}

#[tokio::test]
async fn micro_inverters_and_their_ac_circuit_are_reckoned_in_the_forecast() {
    let plant = plant(&[NOON]).await;
    let mut engine = house(&[]);

    let count = under_micro_inverters(&mut engine);
    forecast(&plant, &engine).await;
    let versions = plant.layouts.versions().await.unwrap();
    let sky = sunreye_pv::Weather {
        unix: i64::try_from(NOON).unwrap(),
        ghi: 880.0,
        dni: 800.0,
        dhi: 150.0,
        temperature: 25.0,
        wind: Some(3.0),
    };

    let modelled =
        crate::solar::estimates(&plant.layouts, &versions, BERLIN, vec![(at(NOON), sky)])
            .await
            .unwrap();

    let values = &modelled[0].1;
    // 440 W modules in a June noon sun, each cut at its 400 W AC rating.
    let (micro, rating) = (values[&MICRO_INVERTERS], 400.0 * count as f64);
    assert!(
        count > 1 && micro > 0.8 * rating && micro <= rating,
        "{micro} W of {rating}"
    );
    // The string beside them keeps its own series.
    assert!(values[&(INVERTER, "pv.power", None)] > 0.0);
}
