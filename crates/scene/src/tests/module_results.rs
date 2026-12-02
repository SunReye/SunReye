//! Each module's year in a year's results (ADR 37, #996): its energy and its loss by cause under
//! its scene id, its own losses where they arise in it and its share of those after, adding up to
//! its inverter's chain, loss by loss.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use super::lay_row::tap;
use super::micro_inverters::micro_inverter_type;
use super::openings::apply;
use super::optimizers::{attach, optimizer_type};
use super::profile_plant::profile_plant;
use super::roof_chimneys::chimney;
use super::year_run::{clear, house, run, winter, year};
use crate::{Engine, Id, YearResults, YearRun};

/// 00:00 UTC on 2026-06-20.
const JUNE: i64 = 1_781_913_600;
const HOUR: i64 = 3600;

/// Each loss over every module, in Wh, by its id.
fn modules_by_loss(results: &YearResults) -> BTreeMap<&'static str, f64> {
    let mut sum = BTreeMap::new();
    for module in &results.modules {
        for (&id, &lost) in &module.losses {
            *sum.entry(id).or_insert(0.0) += lost;
        }
    }
    sum
}

/// Each loss over every inverter's and micro-inverter's chain, in Wh, by its id.
fn chains_by_loss(results: &YearResults) -> BTreeMap<&'static str, f64> {
    let chains = results
        .inverters
        .iter()
        .map(|inverter| &inverter.chain)
        .chain(
            results
                .micro_inverters
                .iter()
                .filter_map(|m| m.chain.as_ref()),
        );
    let mut sum = BTreeMap::new();
    for chain in chains {
        for step in &chain.steps {
            *sum.entry(step.id).or_insert(0.0) += step.lost.total;
        }
    }
    sum
}

/// The light on every chain's planes and what every chain ends at, in Wh.
fn chains_from_to(results: &YearResults) -> (f64, f64) {
    let chains = results
        .inverters
        .iter()
        .map(|inverter| &inverter.chain)
        .chain(
            results
                .micro_inverters
                .iter()
                .filter_map(|m| m.chain.as_ref()),
        );
    chains.fold((0.0, 0.0), |(planes, end), chain| {
        let last = chain
            .steps
            .last()
            .map_or(chain.planes.total, |s| s.after.total);
        (planes + chain.planes.total, end + last)
    })
}

/// Within a billionth of the larger, or a microwatt-hour.
fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-9 * a.abs().max(b.abs()) + 1e-6
}

/// The modules' losses add up to their chains', loss by loss, and their energy and losses to
/// the chains' light on the planes.
fn adds_up(results: &YearResults) {
    let (modules, chains) = (modules_by_loss(results), chains_by_loss(results));

    assert_eq!(
        modules.keys().collect::<Vec<_>>(),
        chains.keys().collect::<Vec<_>>()
    );
    for (id, lost) in &chains {
        assert!(
            near(modules[id], *lost),
            "{id}: {} against {lost}",
            modules[id]
        );
    }
    let energy: f64 = results.modules.iter().map(|m| m.energy).sum();
    let lost: f64 = modules.values().sum();
    let (planes, end) = chains_from_to(results);
    assert!(near(energy, end), "{energy} against {end}");
    assert!(
        near(energy + lost, planes),
        "{} against {planes}",
        energy + lost
    );
}

/// The profile's plant, its document changed by `change` before it loads.
fn changed(change: impl Fn(&mut Value)) -> Engine {
    let mut document: Value = serde_json::from_str(&profile_plant().save().unwrap()).unwrap();
    change(&mut document);
    let mut engine = Engine::default();
    engine.load(&document.to_string()).unwrap();
    engine
}

/// A June week at the hour under a horizon of 4°, soiled, every string and the inverter cabled.
fn cabled_june() -> YearRun {
    let horizon: Vec<[f64; 2]> = (-180..180).map(|az| [f64::from(az), 4.0]).collect();
    let copper = json!({"length": 30.0, "crossSection": 4.0});
    run(
        clear(JUNE, HOUR, 7 * 24),
        &json!({
            "horizon": horizon, "soiling": 2.0,
            "cables": {
                "dc": {"67": copper, "68": copper, "69": copper},
                "ac": {"8": {"length": 25.0, "crossSection": 6.0, "threePhase": true}},
            },
        }),
    )
}

#[test]
fn a_plants_modules_add_up_to_its_chain_under_shade_cables_clipping_and_a_binding_limit() {
    // An inverter of 6 kW whose inputs take 9 A: the two strings in parallel on input 1 pass it.
    let mut engine = changed(|document| {
        let kind = &mut document["scene"]["inverterTypes"]["8"];
        kind["acRating"] = json!(6000.0);
        for input in kind["inputs"].as_array_mut().unwrap() {
            input["maxCurrent"] = json!(9.0);
        }
    });

    let results = year(&mut engine, &cabled_june());

    let ids: Vec<&str> = results.chain.steps.iter().map(|step| step.id).collect();
    for loss in [
        "horizon",
        "beam_shading",
        "soiling",
        "string",
        "mppt_limits",
        "dc_cable",
    ] {
        assert!(ids.contains(&loss), "{ids:?}");
    }
    for loss in ["mppt_limits", "clipping", "ac_cable"] {
        assert!(chains_by_loss(&results)[loss] > 0.0, "{loss}: {results:?}");
    }
    assert_eq!(results.modules.len(), 46);
    adds_up(&results);
}

#[test]
fn optimizers_and_micro_inverters_add_up_to_their_chains_too() {
    let mut engine = house();
    apply(&mut engine, &json!({"op": "unwire", "ids": [15]})).unwrap();
    apply(&mut engine, &micro_inverter_type("M", 1)).unwrap();
    let micro = apply(
        &mut engine,
        &json!({"op": "attach", "ids": [15], "type": 19}),
    )
    .unwrap()
    .created;
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": micro, "into": "new"}),
    )
    .unwrap();
    let optimizer = apply(&mut engine, &optimizer_type("P", 1)).unwrap().created[0].0;
    apply(&mut engine, &attach(&[16], optimizer)).unwrap();
    apply(
        &mut engine,
        &chimney(11, [2.8, 7.6], &json!({"height": 2.0})),
    )
    .unwrap();

    let results = year(&mut engine, &winter());

    assert!(
        results.modules.iter().all(|module| module.energy > 0.0),
        "{results:?}"
    );
    adds_up(&results);
}

#[test]
fn each_module_answers_under_its_id_every_loss_its_chain_has_and_none_it_does_not() {
    let mut engine = house();

    let results = year(&mut engine, &winter());

    let ids: Vec<Id> = results.modules.iter().map(|module| module.id).collect();
    assert_eq!(ids, [Id(15), Id(16), Id(17)]);
    let chain: Vec<&str> = results.chain.steps.iter().map(|step| step.id).collect();
    for module in &results.modules {
        assert_eq!(module.losses.len(), chain.len());
        assert!(chain.iter().all(|id| module.losses.contains_key(id)));
        // No horizon, no soiling, no string loss, no cable: computed by no one.
        for absent in ["horizon", "soiling", "string", "dc_cable", "ac_cable"] {
            assert!(!module.losses.contains_key(absent), "{absent}: {module:?}");
        }
    }
    adds_up(&results);
}

#[test]
fn a_chimneys_shadow_is_the_shaded_modules_own_beam_shading() {
    let mut engine = house();
    // Just south of module 15, the westmost, which lies about x 2.
    apply(
        &mut engine,
        &chimney(11, [2.0, 7.7], &json!({"height": 2.0})),
    )
    .unwrap();

    let results = year(&mut engine, &winter());

    let beam = |id: u64| {
        let module = results.modules.iter().find(|m| m.id == Id(id)).unwrap();
        module.losses["beam_shading"]
    };
    assert!(
        beam(15) > 2.0 * beam(17),
        "{} against {}",
        beam(15),
        beam(17)
    );
    adds_up(&results);
}

#[test]
fn an_unwired_module_is_in_the_answer_producing_nothing() {
    let mut engine = house();
    let lying = apply(&mut engine, &tap(11, [7.0, 6.0])).unwrap().created;
    let module = lying
        .iter()
        .copied()
        .find(|id| !matches!(id.0, 0..=17))
        .unwrap();

    let results = year(&mut engine, &winter());

    let found = results.modules.iter().find(|m| m.id == module).unwrap();
    assert_eq!(found.energy, 0.0);
    assert!(found.losses.is_empty(), "{found:?}");
    adds_up(&results);
}

#[test]
fn like_modules_side_by_side_answer_like_losses() {
    let mut engine = house();

    let results = year(&mut engine, &run(clear(JUNE, HOUR, 3 * 24), &json!({})));

    let [first, rest @ ..] = &results.modules[..] else {
        panic!("{results:?}");
    };
    for module in rest {
        for (id, lost) in &first.losses {
            let other = module.losses[id];
            assert!(
                (lost - other).abs() <= 1e-4 * first.energy,
                "{id}: {lost} against {other}"
            );
        }
    }
    adds_up(&results);
}

#[test]
fn no_module_delivers_more_than_its_own_peak_free_of_limits() {
    let mut shaded = house();
    apply(
        &mut shaded,
        &chimney(11, [2.0, 7.7], &json!({"height": 2.0})),
    )
    .unwrap();
    let runs = [
        year(&mut shaded, &winter()),
        year(&mut profile_plant(), &cabled_june()),
    ];

    for results in &runs {
        let scale = results.modules.iter().map(|m| m.energy).fold(0.0, f64::max);
        for module in &results.modules {
            let mismatch = module.losses["mismatch"];
            assert!(mismatch >= -1e-9 * scale, "{module:?}");
        }
    }
}

#[test]
fn an_input_its_start_voltage_keeps_off_charges_its_modules_free_watts_to_its_limits() {
    // Input 2, string 69's 14 modules, starts at 950 V: they never reach it.
    let mut engine = changed(|document| {
        let input = &mut document["scene"]["inverterTypes"]["8"]["inputs"][1];
        input["minVoltage"] = json!(900.0);
        input["startVoltage"] = json!(950.0);
        input["maxVoltage"] = json!(1000.0);
    });

    let results = year(&mut engine, &cabled_june());

    let off: Vec<u64> = (36..=49).collect();
    for module in &results.modules {
        let losses = &module.losses;
        if off.contains(&module.id.0) {
            assert!(module.energy.abs() <= 1e-9, "{module:?}");
            assert!(losses["mppt_limits"] > 0.0, "{module:?}");
            for after in ["dc_cable", "inverter", "clipping", "ac_cable"] {
                assert!(losses[after].abs() <= 1e-9, "{after}: {module:?}");
            }
        } else {
            assert!(module.energy > 0.0, "{module:?}");
        }
    }
    adds_up(&results);
}
