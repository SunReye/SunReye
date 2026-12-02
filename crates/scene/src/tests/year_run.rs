//! A year's run over the engine's plant (ADR 37, #994): plant and weather in, a year's results out
//! under the scene's ids, the shading table and sky views kept between runs.
//!
//! On the Satteldach of `wiring::laid`, modules 15, 16 and 17 lie in a row on the south face 11,
//! which falls south at 45° from its ridge at z 4 to its eave at z 8; string 18 is "Süd". Here
//! it is wired on input 1 of inverter 8, which has a type.

use serde_json::{Value, json};
use sunreye_pv::{Location, Weather, clear_weather};

use super::lay_row::row;
use super::micro_inverters::micro_inverter_type;
use super::module_types::module_type;
use super::openings::apply;
use super::strings::{set, string};
use super::wiring::wire;
use crate::{Code, Engine, Id, Refusal, YearResults, YearRun};

pub(super) const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 00:00 UTC on 2026-12-20 and on 2026-01-01.
const DECEMBER: i64 = 1_797_724_800;
const NEW_YEAR: i64 = 1_767_225_600;
const HOUR: i64 = 3600;

/// A clear sky over Berlin from `start`, `count` samples `step` seconds apart, as a run's
/// weather.
pub(super) fn clear(start: i64, step: i64, count: i64) -> Value {
    let samples: Vec<Weather> = (0..count)
        .map(|i| clear_weather(start + i * step, BERLIN))
        .collect();
    let column = |of: fn(&Weather) -> f64| samples.iter().map(of).collect::<Vec<f64>>();

    json!({
        "start": start, "step": step,
        "ghi": column(|w| w.ghi), "dni": column(|w| w.dni), "dhi": column(|w| w.dhi),
        "temperature": column(|w| w.temperature),
    })
}

/// A run over Berlin under `weather` with what `given` adds.
pub(super) fn run(weather: Value, given: &Value) -> YearRun {
    let mut sent = json!({"latitude": BERLIN.latitude, "longitude": BERLIN.longitude});

    sent["weather"] = weather;
    for (name, value) in given.as_object().into_iter().flatten() {
        sent[name] = value.clone();
    }

    serde_json::from_value(sent).unwrap()
}

/// Two clear December days at the hour: the sun low in the south.
pub(super) fn winter() -> YearRun {
    run(clear(DECEMBER, HOUR, 48), &json!({}))
}

/// A clear year sampled every seven hours, which walks each sample through the hours of the day.
fn year_round() -> YearRun {
    run(clear(NEW_YEAR, 7 * HOUR, 1252), &json!({}))
}

/// The document an engine starts from: device 8's inverter type, nothing else.
fn typed_inverter() -> Engine {
    let input = json!({
        "maxCurrent": 16.0, "minVoltage": 50.0, "maxVoltage": 560.0, "startVoltage": 60.0
    });
    let document = json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {"8": {
            "maker": "Deye", "model": "SUN", "maxInputVoltage": 600.0, "acRating": 800.0,
            "efficiency": 97.0, "inputs": [input]
        }}}
    });
    let mut engine = Engine::default();

    engine.load(&document.to_string()).unwrap();

    engine
}

/// The house with modules 15 to 17 on its south face and string 18 "Süd", wired 17, 15, 16 on
/// input 1 of inverter 8.
pub(super) fn house() -> Engine {
    let mut engine = typed_inverter();

    apply(
        &mut engine,
        &json!({
            "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8,
            "eaveHeight": 3, "top": 7
        }),
    )
    .unwrap();
    apply(&mut engine, &module_type("AIKO 440")).unwrap();
    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();
    apply(&mut engine, &string("Süd")).unwrap();
    apply(&mut engine, &wire(&[17, 15, 16], &json!(18))).unwrap();
    for (property, value) in [("device", json!(8)), ("input", json!(1))] {
        apply(&mut engine, &set(18, property, &value)).unwrap();
    }

    engine
}

pub(super) fn year(engine: &mut Engine, run: &YearRun) -> YearResults {
    engine.year(run).unwrap()
}

/// The results as the bytes a host reads, but for whether the run traced its table.
pub(super) fn bytes(results: &YearResults) -> String {
    serde_json::to_string(&YearResults {
        traced: false,
        ..results.clone()
    })
    .unwrap()
}

/// The watt-hours lost to `loss` in the plant's chain over the run; none where it has no such
/// loss.
pub(super) fn lost(results: &YearResults, loss: &str) -> Option<f64> {
    let step = results.chain.steps.iter().find(|step| step.id == loss)?;

    Some(step.lost.total)
}

#[test]
fn a_years_run_answers_each_string_input_and_inverter_by_month_under_the_scenes_ids() {
    let mut engine = house();

    let found = year(&mut engine, &year_round());

    let [string] = &found.strings[..] else {
        panic!("{found:?}");
    };
    let [input] = &found.inputs[..] else {
        panic!("{found:?}");
    };
    let [inverter] = &found.inverters[..] else {
        panic!("{found:?}");
    };
    assert_eq!(string.id, Id(18));
    assert_eq!((input.device, input.input), (8, 1));
    assert_eq!(inverter.device, 8);
    // Three 440 W modules on a 45° south roof: some 2,000 kWh in a clear year, more in June
    // than in December.
    let total = string.energy.total;
    assert!(total > 1_000_000.0 && total < 4_000_000.0, "{total} Wh");
    assert!(
        string.energy.months.iter().all(|&wh| wh > 0.0),
        "{string:?}"
    );
    assert!(string.energy.months[5] > string.energy.months[11]);
    assert_eq!(total, string.energy.months.iter().sum::<f64>());
    // One string alone on its input, alone on its inverter.
    assert_eq!(input.energy, string.energy);
    assert_eq!(inverter.dc, string.energy);
    // Its type's 800 W rating clips what three 440 W modules give at noon in summer.
    let ac = inverter.ac.as_ref().unwrap();
    assert!(
        ac.energy.total > 0.7 * total && ac.energy.total < total,
        "{ac:?}"
    );
    assert_eq!(found.chain, inverter.chain);
    assert_eq!(inverter.chain.steps.last().unwrap().after, ac.energy);
    assert_eq!(found.years, None);
}

#[test]
fn an_instants_results_answer_each_string_input_and_inverter_under_the_scenes_ids() {
    let mut engine = house();
    let noon = clear_weather(DECEMBER + 11 * HOUR, BERLIN);

    let found = engine.results(BERLIN, &noon, None);

    let [string] = &found.strings[..] else {
        panic!("{found:?}");
    };
    let [input] = &found.inputs[..] else {
        panic!("{found:?}");
    };
    let [inverter] = &found.inverters[..] else {
        panic!("{found:?}");
    };
    assert_eq!(string.id, Id(18));
    assert!(string.power > 0.0);
    assert_eq!((input.device, input.input), (8, 1));
    assert_eq!(input.power, string.power);
    assert_eq!(inverter.device, 8);
    assert_eq!(inverter.dc, input.power);
}

#[test]
fn a_years_energy_is_each_instants_watts_held_for_its_step() {
    let mut engine = house();
    let winter = winter();

    let found = year(&mut engine, &winter);

    let mut held = 0.0;
    for sample in winter.samples().unwrap() {
        let at = engine.results(BERLIN, &sample, None);
        // Watts held for an hour: watt-hours.
        held += at.strings[0].power;
    }
    let energy = found.strings[0].energy.total;
    assert!(energy > 0.0);
    assert!(
        (energy - held).abs() <= 1e-9 * energy,
        "{energy} Wh, {held} Wh"
    );
}

#[test]
fn micro_inverters_and_their_ac_circuits_are_in_the_years_run() {
    let mut engine = house();

    apply(&mut engine, &json!({"op": "unwire", "ids": [15, 16]})).unwrap();
    apply(&mut engine, &micro_inverter_type("M", 1)).unwrap();
    let micro = apply(
        &mut engine,
        &json!({"op": "attach", "ids": [15, 16], "type": 19}),
    )
    .unwrap()
    .created;
    let circuit = apply(
        &mut engine,
        &json!({"op": "wire", "ids": micro, "into": "new"}),
    )
    .unwrap()
    .created;

    let found = year(&mut engine, &winter());

    let ids: Vec<Id> = found.micro_inverters.iter().map(|m| m.id).collect();
    assert_eq!(ids, micro);
    let [on] = &found.ac_circuits[..] else {
        panic!("{found:?}");
    };
    assert_eq!(vec![on.id], circuit);
    let ac: f64 = found
        .micro_inverters
        .iter()
        .map(|micro| micro.ac.energy.total)
        .sum();
    assert!(ac > 0.0);
    assert!((on.energy.total - ac).abs() <= 1e-9 * ac);
    for micro in &found.micro_inverters {
        let chain = micro.chain.as_ref().unwrap();
        assert_eq!(chain.steps.last().unwrap().after, micro.ac.energy);
        assert!(micro.dc.total > micro.ac.energy.total);
    }
    // The plant's chain ends at its inverter's and its micro-inverters' AC energy.
    let end = found.chain.steps.last().unwrap();
    let inverter = found.inverters[0].ac.as_ref().unwrap().energy.total;
    assert_eq!(end.id, "clipping");
    assert!((end.after.total - (inverter + ac)).abs() <= 1e-9 * end.after.total);
}

#[test]
fn a_run_given_a_cable_for_what_the_scene_lacks_or_a_value_that_is_no_number_is_refused() {
    let mut engine = house();
    let weather = || clear(DECEMBER, HOUR, 24);
    let cable = json!({"length": 10.0, "crossSection": 4.0});

    let cases = [
        (
            json!({"cables": {"dc": {"15": cable}}}),
            Code::UnknownId,
            vec![Id(15)],
        ),
        (
            json!({"cables": {"ac": {"9": {"length": 10.0, "crossSection": 4.0, "threePhase": true}}}}),
            Code::UnknownId,
            vec![],
        ),
        (
            json!({"cables": {"dc": {"18": {"length": 10.0, "crossSection": 0.0}}}}),
            Code::InvalidNumber,
            vec![Id(18)],
        ),
        (json!({"soiling": 100.0}), Code::InvalidNumber, vec![]),
        (
            json!({"horizon": [[-180.0, 3.0]]}),
            Code::InvalidNumber,
            vec![],
        ),
    ];
    for (given, code, ids) in cases {
        assert_eq!(
            engine.year(&run(weather(), &given)),
            Err(Refusal { code, ids }),
            "{given}"
        );
    }
    let mut ragged = weather();
    ragged["dhi"] = json!([0.0]);
    assert_eq!(
        engine.year(&run(ragged, &json!({}))),
        Err(Refusal::of(Code::InvalidNumber))
    );
}

#[test]
fn cables_soiling_and_a_warranty_given_to_a_run_take_their_losses_and_give_each_years_yield() {
    let mut engine = house();
    let bare = year(&mut engine, &winter());
    let given = json!({
        "soiling": 2.0,
        "cables": {
            "dc": {"18": {"length": 20.0, "crossSection": 4.0}},
            "ac": {"8": {"length": 15.0, "crossSection": 2.5, "threePhase": false}},
        },
        "warranty": {"firstYear": 2.0, "yearly": 0.5, "years": 3},
    });

    let found = year(&mut engine, &run(clear(DECEMBER, HOUR, 48), &given));

    for loss in ["soiling", "dc_cable", "ac_cable"] {
        assert_eq!(lost(&bare, loss), None, "{loss}");
        assert!(lost(&found, loss).unwrap() > 0.0, "{loss}");
    }
    let end = found.chain.steps.last().unwrap().after.total;
    // The warranted power's mean over each year: 99 %, 97.75 %, 97.25 %.
    let years = found.years.unwrap();
    for (year, kept) in years.iter().zip([0.99, 0.9775, 0.9725]) {
        assert!((year - end * kept).abs() <= 1e-9 * end, "{years:?}");
    }
}

#[test]
fn a_scene_saved_and_loaded_gives_byte_identical_results() {
    let mut engine = house();
    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "obstacle", "obstacle": {"kind": "box",
            "width": 4.0, "depth": 1.0, "height": 8.0}}, "place": {"ground": [3.0, 12.0]}}),
    )
    .unwrap();
    let mut loaded = Engine::default();
    loaded.load(&engine.save().unwrap()).unwrap();

    assert_eq!(
        serde_json::to_string(&year(&mut loaded, &winter())).unwrap(),
        serde_json::to_string(&year(&mut engine, &winter())).unwrap()
    );
}

#[test]
fn the_table_is_traced_again_only_when_what_shading_reads_changes() {
    let mut engine = house();
    let traced = |engine: &mut Engine, run: &YearRun| year(engine, run).traced;

    assert!(traced(&mut engine, &winter()));
    // Weather, location, losses, limits and datasheet electrics leave it.
    assert!(!traced(&mut engine, &winter()));
    assert!(!traced(
        &mut engine,
        &run(clear(DECEMBER, HOUR, 24), &json!({"soiling": 3.0}))
    ));
    let elsewhere = YearRun {
        latitude: 48.0,
        ..winter()
    };
    assert!(!traced(&mut engine, &elsewhere));
    apply(&mut engine, &set(18, "loss", &json!(2.0))).unwrap();
    assert!(!traced(&mut engine, &winter()));
    // Onto an inverter without a type, which takes it on any input uncapped.
    apply(&mut engine, &set(18, "device", &json!(9))).unwrap();
    assert!(!traced(&mut engine, &winter()));
    // An occluder added, moved or deleted, or a module moved, traces it again.
    let tower = apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "obstacle", "obstacle": {"kind": "box"}},
            "place": {"ground": [3.0, 12.0]}}),
    )
    .unwrap()
    .created;
    assert!(traced(&mut engine, &winter()));
    apply(
        &mut engine,
        &json!({"op": "move", "ids": tower, "offset": [1.0, 0.0]}),
    )
    .unwrap();
    assert!(traced(&mut engine, &winter()));
    apply(&mut engine, &json!({"op": "delete", "ids": tower})).unwrap();
    assert!(traced(&mut engine, &winter()));
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [15], "offset": [-0.3, 0.0]}),
    )
    .unwrap();
    assert!(traced(&mut engine, &winter()));
    assert!(!traced(&mut engine, &winter()));
}

#[test]
fn handed_limits_and_module_electrics_change_the_run_but_leave_the_table() {
    let mut engine = house();

    apply(&mut engine, &set(18, "device", &json!(9))).unwrap();
    year(&mut engine, &winter());
    let uncapped = year(&mut engine, &winter());
    assert!(!uncapped.traced);
    // Its profile's limits handed: a current limit under the string's at a winter noon.
    let input = json!({
        "maxCurrent": 2.0, "minVoltage": 80.0, "maxVoltage": 500.0, "startVoltage": 90.0
    });
    engine.hand(
        serde_json::from_value(json!({"9": {"maxInputVoltage": 550.0, "inputs": [input]}}))
            .unwrap(),
    );
    let capped = year(&mut engine, &winter());
    assert!(!capped.traced);
    let before = capped.strings[0].energy.total;
    assert!(before < uncapped.strings[0].energy.total, "{capped:?}");
    // The field's modules retyped to other electrics of the same size and bypass diodes.
    let mut other = module_type("Other");
    other["type"]["pmax"] = json!(420.0);
    other["type"]["imp"] = json!(12.2);
    other["type"]["isc"] = json!(13.3);
    let retyped = apply(&mut engine, &other).unwrap().created[0].0;
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [14], "property": "moduleType", "value": retyped}),
    )
    .unwrap();
    let after = year(&mut engine, &winter());
    assert!(!after.traced);
    assert!(after.strings[0].energy.total < before, "{after:?}");
}

#[test]
fn a_run_without_a_horizon_computes_as_under_an_open_one_and_counts_no_horizon_loss() {
    let mut engine = house();
    let level: Vec<[f64; 2]> = (-180..180).map(|degree| [f64::from(degree), 0.0]).collect();

    let open = year(&mut engine, &winter());
    let under = year(
        &mut engine,
        &run(clear(DECEMBER, HOUR, 48), &json!({"horizon": level})),
    );

    assert_eq!(open.strings, under.strings);
    assert_eq!(lost(&open, "horizon"), None);
    assert_eq!(lost(&under, "horizon"), Some(0.0));
}

#[test]
fn a_horizon_takes_the_beam_of_a_sun_below_it_in_a_run_and_at_an_instant() {
    let mut engine = house();
    // Higher than December's noon sun, about 14° up, all round.
    let hills: Vec<[f64; 2]> = (-180..180)
        .map(|degree| [f64::from(degree), 20.0])
        .collect();

    let open = year(&mut engine, &winter());
    let under = year(
        &mut engine,
        &run(clear(DECEMBER, HOUR, 48), &json!({"horizon": hills})),
    );

    let horizon = lost(&under, "horizon").unwrap();
    let planes = under.chain.planes.total;
    assert!(horizon > 0.5 * planes, "{horizon} of {planes} Wh");
    assert!(under.strings[0].energy.total < 0.5 * open.strings[0].energy.total);
    let noon = clear_weather(DECEMBER + 11 * HOUR, BERLIN);
    let profile = sunreye_pv::Horizon::new(&hills).unwrap();
    let lit = engine.results(BERLIN, &noon, None).strings[0].power;
    let hidden = engine.results(BERLIN, &noon, Some(&profile)).strings[0].power;
    assert!(hidden < 0.5 * lit, "{hidden} W of {lit} W");
}
