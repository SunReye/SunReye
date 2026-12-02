//! A saved document the forecast's tests share (ADR 34, #995): a Satteldach whose south face
//! carries two rows of modules, string A about x 3 and string B above it, in parallel on input 1
//! of device 1, and a tower 7 m tall south of the house that shades A's modules in a summer
//! noon's sun; south is +z.

use serde_json::{Value, json};
use sunreye_scene::{Engine, Kind};

pub(crate) fn apply(engine: &mut Engine, step: &Value) -> Vec<u64> {
    let step = serde_json::from_value(step.clone()).unwrap();

    engine
        .apply(&step)
        .unwrap()
        .created
        .iter()
        .map(|id| id.0)
        .collect()
}

pub(crate) fn modules(engine: &Engine) -> Vec<u64> {
    engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == Kind::Module)
        .map(|element| element.id.0)
        .collect()
}

/// A keyed document of the house, its modules typed and laid, and `more`.
pub(crate) fn house(more: &[Value]) -> Engine {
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
pub(crate) fn wired(engine: &mut Engine) {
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
pub(crate) fn tower() -> Value {
    json!({
        "op": "add",
        "object": {"kind": "obstacle", "obstacle": {
            "kind": "box", "width": 4.0, "depth": 1.0, "height": 7.0
        }},
        "place": {"ground": [3.2, 9.5]},
    })
}

/// The house with its two strings, and the tower besides where `shaded`: as the editor saves it.
pub(crate) fn document(shaded: bool) -> String {
    let tower = tower();
    let mut engine = house(if shaded {
        std::slice::from_ref(&tower)
    } else {
        &[]
    });

    wired(&mut engine);

    engine.save().unwrap()
}
