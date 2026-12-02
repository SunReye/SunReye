//! A solar forecast issue's time and peak memory on a plant of 33 placed modules under a tower,
//! at ADR 38's grid (today and two more days at quarter hours), read by a person:
//! `cargo test -p sunreye-core --release solar::tests::bench -- --ignored --nocapture`, under
//! ADR 24's limits where the host can set them. Never asserted (ADR 38).

use std::time::Instant;

use serde_json::json;
use sunreye_scene::Engine;

use super::{BERLIN, NOON, at, plant};
use crate::solar::scenes::{apply, modules};

/// A roof of 14 m by 10 m with three rows of eleven modules on its south face, two strings of
/// them on input 1 and one on input 2, and a tower south of it.
fn document() -> String {
    let mut engine = Engine::default();

    engine
        .load(r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#)
        .unwrap();
    for step in [
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 14, "depth": 10, "eaveHeight": 3, "top": 8}),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
            "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
        }}),
        json!({"op": "layRow", "face": 11, "start": [0.6, 8.9], "end": [13.4, 8.9], "orientation": "portrait"}),
        json!({"op": "layRow", "face": 11, "start": [0.6, 7.5], "end": [13.4, 7.5], "orientation": "portrait"}),
        json!({"op": "layRow", "face": 11, "start": [0.6, 6.1], "end": [13.4, 6.1], "orientation": "portrait"}),
        json!({"op": "add", "object": {"kind": "obstacle", "obstacle": {
            "kind": "box", "width": 4.0, "depth": 1.0, "height": 9.0}}, "place": {"ground": [3.2, 12.5]}}),
    ] {
        apply(&mut engine, &step);
    }
    let laid = modules(&engine);
    for (row, input) in laid.chunks(laid.len() / 3).zip([1, 1, 2]) {
        let string = apply(&mut engine, &json!({"op": "addString", "name": "S"}))[0];

        apply(
            &mut engine,
            &json!({"op": "wire", "ids": row, "into": string}),
        );
        for (property, value) in [("device", 1), ("input", input)] {
            let set = json!({"op": "set", "ids": [string], "property": property, "value": value});

            apply(&mut engine, &set);
        }
    }

    engine.save().unwrap()
}

fn peak_kib() -> u64 {
    let status = std::fs::read_to_string("/proc/self/status").unwrap_or_default();

    status
        .lines()
        .find_map(|line| line.strip_prefix("VmHWM:"))
        .and_then(|rest| rest.split_whitespace().next()?.parse().ok())
        .unwrap_or(0)
}

#[tokio::test]
#[ignore = "a benchmark, read by a person"]
#[expect(clippy::print_stderr, reason = "a benchmark, read by a person")]
async fn an_issue_over_three_days_at_quarter_hours() {
    let plant = plant(&[NOON]).await;
    let version = plant.layouts.draw(at(0), &document(), at(0)).await.unwrap();
    let versions = vec![version];
    let weather: Vec<_> = (0..288)
        .map(|k| {
            let unix = i64::try_from(NOON).unwrap() + 900 * (k - 40);
            let sky = sunreye_pv::Weather {
                unix,
                ghi: 700.0,
                dni: 650.0,
                dhi: 120.0,
                temperature: 20.0,
                wind: Some(2.0),
            };
            (at(u64::try_from(unix).unwrap()), sky)
        })
        .collect();

    for run in ["first, the table traced", "second, the table kept"] {
        let started = Instant::now();
        let modelled = crate::solar::estimates(&plant.layouts, &versions, BERLIN, weather.clone())
            .await
            .unwrap();

        eprintln!(
            "{run}: {:.2} s for {} targets; peak {} MiB",
            started.elapsed().as_secs_f64(),
            modelled.len(),
            peak_kib() / 1024
        );
    }
}
