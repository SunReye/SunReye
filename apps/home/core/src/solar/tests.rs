//! The solar forecast from stored weather and the layout, against pvlib 0.16.1's run of the
//! owner's layout (`crates/pv/fixtures/estimate.csv`, the 2026-06-21 11:00 UTC row).

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use sunreye_profile::{RoleKind, Unit};
use tokio::sync::watch;

mod bench;
mod shaded;

use super::SolarForecast;
use crate::bus::{Bus, DeviceId};
use crate::correction::{Cell as Learned, Grid};
use crate::layout::{Datasheet, Draft, Inverters, Layouts, StringDraft, Wiring};
use crate::location::Location;
use crate::profiles::{Catalogue, Chosen};
use crate::storage::{Issue, Keep, Policy, Storage};

const INVERTER: DeviceId = DeviceId(1);
const WEATHER: DeviceId = DeviceId(3);
/// 2026-06-21 11:00 UTC.
const NOON: u64 = 1_782_039_600;
const HOUR: u64 = 3600;
const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};

fn at(seconds: u64) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(seconds)
}

struct Plant {
    _dir: tempfile::TempDir,
    bus: Bus,
    storage: Storage,
    layouts: Layouts,
    datasheet: Datasheet,
}

/// The fixture's noon weather at each of `targets`.
async fn store_weather(storage: &Storage, bus: &Bus, targets: &[u64]) {
    let weather = [
        ("weather.ghi", 880.0),
        ("weather.dni", 800.0),
        ("weather.dhi", 150.0),
        ("weather.temperature", 25.0),
        ("weather.wind", 3.0),
    ];
    for (role, value) in weather {
        let issue = Issue {
            issued: at(NOON - HOUR),
            step: 0.01,
            values: targets.iter().map(|t| (at(*t), value)).collect(),
            keep: Keep::Ahead,
        };
        storage
            .forecast(WEATHER, bus.intern(role, None), issue)
            .await
            .unwrap();
    }
}

/// Berlin, the owner's Deye as device 1, and the fixture's noon weather at `targets`.
async fn plant(targets: &[u64]) -> Plant {
    plant_of(targets, None).await
}

/// [`plant`] with the Deye family's `variant`, or its base.
async fn plant_of(targets: &[u64], variant: Option<&str>) -> Plant {
    plant_with(targets, "deye-sg05lp3", variant).await
}

/// [`plant`] with the bundled `family`'s `variant`, or its base, as device 1.
async fn plant_with(targets: &[u64], family: &str, variant: Option<&str>) -> Plant {
    let dir = tempfile::tempdir().unwrap();
    let bus = Bus::default();
    let storage = Storage::open(
        &dir.path().join("core.sqlite"),
        UNIX_EPOCH,
        "Europe/Berlin",
        &bus,
    )
    .unwrap();
    store_weather(&storage, &bus, targets).await;
    let chosen = Chosen::new(family, variant);
    let deye = Catalogue::bundled().unwrap().resolve(&chosen).unwrap();
    let inverters: Inverters = std::iter::once((INVERTER, deye)).collect();
    let layouts = Layouts::new(storage.database(), inverters);
    let datasheet = Datasheet {
        name: "fixture".into(),
        pmax: 400.0,
        vmp: 34.0,
        imp: 11.76,
        voc: 41.0,
        isc: 12.5,
        power_coefficient: -0.35,
        voltage_coefficient: -0.27,
        current_coefficient: 0.05,
        width: 1.134,
        height: 1.722,
        bypass_diodes: 3,
    };
    Plant {
        _dir: dir,
        bus,
        storage,
        layouts,
        datasheet,
    }
}

impl Plant {
    fn string(&self, id: Option<u32>, input: u32, azimuth: f64, modules: u16) -> StringDraft {
        StringDraft {
            id,
            wiring: Wiring {
                name: format!("{input} {azimuth}"),
                datasheet: self.datasheet.clone(),
                module_type: None,
                device: INVERTER.0,
                input,
                modules,
                optimized: 0,
                optimizer_type: None,
                tilt: 35.0,
                azimuth,
                loss: 2.0,
            },
        }
    }

    /// The latest forecast of `series` at each target, in watts.
    async fn forecast(&self, role: &str, index: Option<u32>, targets: &[u64]) -> Vec<f64> {
        let series = self.bus.intern(role, index);
        let stored = self
            .storage
            .forecasts(
                INVERTER,
                series,
                at(targets[0]),
                at(targets[targets.len() - 1] + 1),
            )
            .await
            .unwrap();
        targets
            .iter()
            .map(|t| {
                stored
                    .iter()
                    .rfind(|f| f.target == at(*t))
                    .map_or(f64::NAN, |f| f.value)
            })
            .collect()
    }
}

/// Within 0.1 % of pvlib, as the sun position allows, and the 1 W storage step.
fn assert_near(actual: f64, expected: f64, what: &str) {
    assert!(
        (actual - expected).abs() <= 1e-3f64.mul_add(expected.abs(), 1.0),
        "{what}: {actual} != pvlib {expected}"
    );
}

#[tokio::test]
async fn the_owners_strings_inputs_and_inverter_are_forecast() {
    let plant = plant(&[NOON]).await;
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 0.0, 16),
                plant.string(None, 1, 180.0, 16),
                plant.string(None, 2, 0.0, 14),
            ]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let string = async |i: usize| {
        let id = layout.strings[i].id;
        plant.forecast("pv.string.power", Some(id), &[NOON]).await[0]
    };
    let (south, north, second) = (string(0).await, string(1).await, string(2).await);
    let input = async |n| plant.forecast("pv.mppt.power", Some(n), &[NOON]).await[0];
    // pvlib: south 5713.54 W and north 2725.72 W in parallel; second south 5005.27 W alone.
    assert_near(input(1).await, 8439.27, "input 1");
    assert_near(south, 5713.54, "south");
    assert_near(north, 2725.72, "north");
    assert_near(second, 5005.27, "second south");
    assert_near(input(2).await, 5005.27, "input 2");
    let inverter = plant.forecast("pv.power", None, &[NOON]).await[0];
    assert_near(inverter, 13_444.54, "inverter");
}

/// The editor's document is the layout (ADR 34): a string typed in it is forecast from the row
/// the core derives, as one stored by form.
#[tokio::test]
async fn a_string_typed_in_the_document_is_forecast_from_its_derived_row() {
    let plant = plant(&[NOON]).await;
    let mut engine = sunreye_scene::Engine::default();
    let empty = r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#;
    engine.load(empty).unwrap();
    let mut apply = |call: serde_json::Value| {
        let answer = engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap();
        answer.created.first().map_or(0, |id| id.0)
    };
    let module = apply(serde_json::json!({"op": "addType", "type": {
        "kind": "module", "name": "fixture", "pmax": 400.0, "vmp": 34.0, "imp": 11.76,
        "voc": 41.0, "isc": 12.5, "powerCoefficient": -0.35, "voltageCoefficient": -0.27,
        "currentCoefficient": 0.05, "width": 1.134, "height": 1.722, "bypassDiodes": 3,
    }}));
    let string = apply(serde_json::json!({"op": "addString", "name": "Süd"}));
    for (property, value) in [
        ("device", serde_json::json!(INVERTER.0)),
        ("input", serde_json::json!(2)),
        ("moduleType", serde_json::json!(module)),
        ("count", serde_json::json!(14)),
        ("tilt", serde_json::json!(35.0)),
        ("azimuth", serde_json::json!(0.0)),
        ("loss", serde_json::json!(2.0)),
    ] {
        apply(
            serde_json::json!({"op": "set", "ids": [string], "property": property, "value": value}),
        );
    }
    let document = engine.save().unwrap();
    let layout = plant.layouts.draw(at(0), &document, at(0)).await.unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let id = layout.strings[0].id;
    let power = plant.forecast("pv.string.power", Some(id), &[NOON]).await[0];
    // pvlib: 14 south modules alone, 5005.27 W.
    assert_near(power, 5005.27, "typed string");
    assert_near(
        plant.forecast("pv.mppt.power", Some(2), &[NOON]).await[0],
        5005.27,
        "input 2",
    );
}

/// A clock reads sub-seconds; the issue still covers its own hour from its first second (ADR 15).
#[tokio::test]
async fn an_issue_mid_hour_covers_its_hour_from_the_top() {
    let plant = plant(&[NOON, NOON + 900]).await;
    plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![plant.string(None, 1, 0.0, 16)]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    let issued = at(NOON + 41 * 60) + Duration::from_millis(400);
    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, issued)
        .await
        .unwrap();

    let power = plant.forecast("pv.power", None, &[NOON, NOON + 900]).await;
    assert!(power.iter().all(|w| *w > 0.0), "{power:?}");
}

/// A series storage refuses, here one stored in another step, loses its forecast alone.
#[tokio::test]
async fn a_refused_series_leaves_the_others_forecast() {
    let plant = plant(&[NOON]).await;
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 0.0, 16),
                plant.string(None, 2, 0.0, 14),
            ]),
            at(0),
        )
        .await
        .unwrap();
    let first = plant.bus.intern("pv.mppt.power", Some(1));
    let other = Policy::new(
        RoleKind::Measurement,
        Some(Unit::Watt),
        2.0,
        Duration::from_secs(10),
    );
    plant.storage.declare(INVERTER, first, other).await.unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    assert!(plant.forecast("pv.mppt.power", Some(1), &[NOON]).await[0].is_nan());
    let id = layout.strings[1].id;
    for (role, index) in [
        ("pv.mppt.power", Some(2)),
        ("pv.power", None),
        ("pv.string.power", Some(id)),
    ] {
        let value = plant.forecast(role, index, &[NOON]).await[0];
        assert!(value > 0.0, "{role} {index:?}: {value}");
    }
}

/// The SG01HP3 stores its inputs' power in 10 W steps, and its total in theirs: each series is
/// forecast in the step its profile stores it in, since its history and forecast share one.
#[tokio::test]
async fn each_series_is_forecast_in_the_step_its_profile_stores_it_in() {
    let plant = plant_with(&[NOON], "deye-sg01hp3", None).await;
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 0.0, 16),
                plant.string(None, 2, 0.0, 14),
            ]),
            at(0),
        )
        .await
        .unwrap();
    // As the device declares them on start, before any forecast.
    let profile = plant.layouts.inverters().profile(INVERTER).unwrap();
    for q in profile
        .quantities()
        .iter()
        .filter(|q| q.role.starts_with("pv."))
    {
        let cadence = q.cadence(crate::endpoint::CADENCE);
        let policy = Policy::new(q.kind(), q.unit(), q.step(), cadence);
        let series = plant.bus.intern(&q.role, q.index);
        plant
            .storage
            .declare(INVERTER, series, policy)
            .await
            .unwrap();
    }
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    for (role, index) in [
        ("pv.mppt.power", Some(1)),
        ("pv.mppt.power", Some(2)),
        ("pv.power", None),
    ] {
        let value = plant.forecast(role, index, &[NOON]).await[0];
        assert!(
            value > 0.0 && value % 10.0 == 0.0,
            "{role} {index:?}: {value}"
        );
    }
    let id = layout.strings[0].id;
    let string = plant.forecast("pv.string.power", Some(id), &[NOON]).await[0];
    assert!(string > 0.0, "string: {string}");
}

/// The inverter is capped at its variant's AC rating (ADR 5, 17): the SUN-5K's 5 kW, not the
/// family's 20 kW.
#[tokio::test]
async fn the_inverter_forecast_is_capped_at_its_variants_ac_rating() {
    let plant = plant_of(&[NOON], Some("5k")).await;
    plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 180.0, 16),
                plant.string(None, 2, 180.0, 14),
            ]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let inverter = plant.forecast("pv.power", None, &[NOON]).await[0];
    assert_near(inverter, 5000.0, "inverter");
}

/// The forecast of input 1, input 2 and the inverter at noon, for 16 and 14 modules facing one
/// way on the Deye family's `variant` with `grids` learned.
async fn two_inputs(variant: Option<&str>, grids: &HashMap<(DeviceId, u32), Grid>) -> [f64; 3] {
    let plant = plant_of(&[NOON], variant).await;
    plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 0.0, 16),
                plant.string(None, 2, 0.0, 14),
            ]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);
    forecast
        .refresh(&plant.storage, grids, BERLIN, at(NOON - HOUR))
        .await
        .unwrap();
    let mut values = [0.0; 3];
    for (value, (role, index)) in values.iter_mut().zip([
        ("pv.mppt.power", Some(1)),
        ("pv.mppt.power", Some(2)),
        ("pv.power", None),
    ]) {
        *value = plant.forecast(role, index, &[NOON]).await[0];
    }
    values
}

/// A capped inverter's inputs are scaled with it (ADR 17), keeping their shares, so they still
/// sum to it. The family's 20 kW base caps nothing, so it gives the shares.
#[tokio::test]
async fn a_capped_inverters_inputs_keep_their_shares_and_sum_to_its_ac_rating() {
    let [first, second, uncapped] = two_inputs(None, &HashMap::new()).await;
    assert!(uncapped > 10_000.0, "{uncapped}");

    let [capped_first, capped_second, inverter] = two_inputs(Some("5k"), &HashMap::new()).await;

    assert_near(inverter, 5000.0, "inverter");
    assert_near(capped_first, first * 5000.0 / uncapped, "input 1");
    assert_near(capped_second, second * 5000.0 / uncapped, "input 2");
}

/// A string alone on its input is forecast as its input, capped or not.
#[tokio::test]
async fn a_capped_inputs_string_is_scaled_with_it() {
    let plant = plant_of(&[NOON], Some("5k")).await;
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![plant.string(None, 1, 0.0, 16)]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let id = layout.strings[0].id;
    let string = plant.forecast("pv.string.power", Some(id), &[NOON]).await[0];
    assert_near(string, 5000.0, "string");
}

/// The cap follows the learned factors: an input's factor moves its share of the capped total,
/// not the total.
#[tokio::test]
async fn the_ac_rating_caps_the_corrected_inputs() {
    let [first, second, _] = two_inputs(None, &HashMap::new()).await;
    // Noon UTC is 13:00 in Berlin's summer; 1 + (0.8 − 1) × 5 / (5 + 5) = 0.9.
    let mut grid = Grid::default();
    grid.set(
        6,
        13,
        Learned {
            ratio: 0.8,
            weight: 5.0,
        },
    );
    let grids: HashMap<_, _> = [((INVERTER, 1), grid)].into();

    let [capped_first, capped_second, inverter] = two_inputs(Some("5k"), &grids).await;

    let corrected = 0.9 * first;
    let share = 5000.0 / (corrected + second);
    assert_near(inverter, 5000.0, "inverter");
    assert_near(capped_first, corrected * share, "input 1");
    assert_near(capped_second, second * share, "input 2");
}

#[tokio::test]
async fn each_inputs_learned_factor_scales_it_and_its_strings_at_the_plant_local_hour() {
    let plant = plant(&[NOON]).await;
    let strings = vec![
        plant.string(None, 1, 0.0, 16),
        plant.string(None, 1, 180.0, 16),
        plant.string(None, 2, 0.0, 14),
    ];
    let draft = Draft::new(strings);
    let layout = plant.layouts.change(at(0), draft, at(0)).await.unwrap();
    // Noon UTC is 13:00 in Berlin's summer. Ratio 1.5 over 5 hours shrinks to
    // 1 + 0.5 × 5 / (5 + 5) = 1.25; the UTC hour's 0.5 would give 0.75.
    let mut grid = Grid::default();
    grid.set(
        6,
        13,
        Learned {
            ratio: 1.5,
            weight: 5.0,
        },
    );
    grid.set(
        6,
        11,
        Learned {
            ratio: 0.5,
            weight: 5.0,
        },
    );
    let learned = HashMap::from([((INVERTER, 1), grid)]);
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &learned, BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let string = async |i: usize| {
        let id = layout.strings[i].id;
        plant.forecast("pv.string.power", Some(id), &[NOON]).await[0]
    };
    let input = async |n| plant.forecast("pv.mppt.power", Some(n), &[NOON]).await[0];
    // pvlib's 5713.54 W, 2725.72 W and 8439.27 W × 1.25; input 2 learned nothing.
    assert_near(string(0).await, 7141.93, "south");
    assert_near(string(1).await, 3407.15, "north");
    assert_near(input(1).await, 10_549.09, "input 1");
    assert_near(string(2).await, 5005.27, "second south");
    assert_near(input(2).await, 5005.27, "input 2");
    // 10549.09 + 5005.27.
    let inverter = plant.forecast("pv.power", None, &[NOON]).await[0];
    assert_near(inverter, 15_554.36, "inverter");
}

#[tokio::test]
async fn a_layout_change_applies_from_its_date() {
    let targets = [NOON, NOON + HOUR];
    let plant = plant(&targets).await;
    let before = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![plant.string(None, 1, 0.0, 16)]),
            at(0),
        )
        .await
        .unwrap();
    let after = plant
        .layouts
        .change(
            at(NOON + HOUR),
            Draft::new(vec![plant.string(None, 2, 0.0, 14)]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let removed = before.strings[0].id;
    let added = after.strings[0].id;
    let old = plant
        .forecast("pv.string.power", Some(removed), &targets)
        .await;
    let new = plant
        .forecast("pv.string.power", Some(added), &targets)
        .await;
    assert!(
        old[0] > 0.0 && new[0].abs() < f64::EPSILON,
        "noon: {old:?} {new:?}"
    );
    assert!(
        old[1].abs() < f64::EPSILON && new[1] > 0.0,
        "an hour on: {old:?} {new:?}"
    );
}

#[tokio::test]
async fn a_form_entered_strings_optimizers_reach_the_model() {
    let plant = plant(&[NOON]).await;
    let optimized = StringDraft {
        wiring: Wiring {
            optimized: 16,
            ..plant.string(None, 2, 0.0, 16).wiring
        },
        ..plant.string(None, 2, 0.0, 16)
    };
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![plant.string(None, 1, 0.0, 16), optimized]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let power = async |i: usize| {
        let id = layout.strings[i].id;
        plant.forecast("pv.string.power", Some(id), &[NOON]).await[0]
    };
    let (plain, optimized) = (power(0).await, power(1).await);
    // Equal modules in one sun: each optimizer delivers its module's own peak less 1 %.
    assert_near(optimized, 0.99 * plain, "optimized");
}

/// A string with its optimizer type by value, as a scene-wired one's row carries it (ADR 34):
/// the forecast reckons its optimizers at the type's efficiency, not ADR 17's 99 %.
#[tokio::test]
async fn a_strings_optimizer_type_sets_its_optimizers_efficiency_in_the_forecast() {
    let plant = plant(&[NOON]).await;
    let datasheet = sunreye_pv::OptimizerType {
        maker: "Maker".into(),
        model: "P".into(),
        maker_country: None,
        made_in: None,
        modules_served: 1,
        max_input_voltage: 125.0,
        max_input_current: 15.0,
        max_input_power: 900.0,
        max_output_voltage: 80.0,
        max_output_current: 15.0,
        conversion: sunreye_pv::Conversion::BuckAndBoost,
        inputs: sunreye_pv::Tracking::Tracked,
        efficiency: 95.0,
    };
    let optimized = StringDraft {
        wiring: Wiring {
            optimized: 16,
            optimizer_type: Some(datasheet),
            ..plant.string(None, 2, 0.0, 16).wiring
        },
        ..plant.string(None, 2, 0.0, 16)
    };
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![plant.string(None, 1, 0.0, 16), optimized]),
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let power = async |i: usize| {
        let id = layout.strings[i].id;
        plant.forecast("pv.string.power", Some(id), &[NOON]).await[0]
    };
    let (plain, optimized) = (power(0).await, power(1).await);
    assert_near(optimized, 0.95 * plain, "optimized");
}

/// Issue times a second apart from an hour before noon, one per call, counted in `calls`.
fn ticking(calls: Arc<AtomicU64>) -> impl Fn() -> SystemTime + Sync {
    move || at(NOON - HOUR + calls.fetch_add(1, Ordering::Relaxed))
}

/// Waits until `calls` reaches `count`: each issue reads the clock once.
async fn issued(calls: &AtomicU64, count: u64) {
    let wait = async {
        while calls.load(Ordering::Relaxed) < count {
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    };
    tokio::time::timeout(Duration::from_secs(10), wait)
        .await
        .unwrap();
}

#[tokio::test(start_paused = true)]
async fn it_issues_on_start_after_each_weather_issue_and_after_a_layout_change() {
    let plant = plant(&[NOON]).await;
    let drafts = vec![plant.string(None, 1, 0.0, 16)];
    let layout = plant
        .layouts
        .change(at(0), Draft::new(drafts), at(0))
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);
    let (_location, berlin) = watch::channel(Some(BERLIN));
    let (weather, issues) = watch::channel(None);
    let learned = HashMap::new();

    let calls = Arc::new(AtomicU64::new(0));

    let check = async {
        issued(&calls, 1).await;
        weather.send_replace(Some(at(NOON - HOUR)));
        issued(&calls, 2).await;
        let kept = plant.string(Some(layout.strings[0].id), 2, 0.0, 16);
        plant
            .layouts
            .change(at(0), Draft::new(vec![kept]), at(0))
            .await
            .unwrap();
        issued(&calls, 3).await;
    };
    tokio::select! {
        () = forecast.run((&plant.storage, &learned), berlin, issues, ticking(Arc::clone(&calls))) => panic!("it stopped"),
        () = check => {}
    }
}

/// Counts each turn the I/O thread gives it, forever.
async fn count(turns: Arc<AtomicU64>) {
    loop {
        turns.fetch_add(1, Ordering::Relaxed);
        tokio::task::yield_now().await;
    }
}

#[tokio::test]
async fn the_model_leaves_the_io_thread_free_while_it_runs() {
    // ADR 2: on the one I/O thread a model run would stall polling and every request.
    let plant = plant(&[NOON]).await;
    plant
        .layouts
        .change(
            at(0),
            Draft::new(vec![
                plant.string(None, 1, 90.0, 1),
                plant.string(None, 2, 90.0, 1),
            ]),
            at(0),
        )
        .await
        .unwrap();
    let versions = plant.layouts.versions().await.unwrap();
    let noon = sunreye_pv::Weather {
        unix: i64::try_from(NOON).unwrap(),
        ghi: 880.0,
        dni: 800.0,
        dhi: 150.0,
        temperature: 25.0,
        wind: Some(3.0),
    };
    let weather = (0..200).map(|_| (at(NOON), noon)).collect();
    let turns = Arc::new(AtomicU64::new(0));
    let spinning = tokio::spawn(count(Arc::clone(&turns)));

    let modelled = super::estimates(&plant.layouts, &versions, BERLIN, weather)
        .await
        .unwrap();
    spinning.abort();

    assert_eq!(modelled.len(), 200);
    let ran = turns.load(Ordering::Relaxed);
    // Inline, the model let the other task run 17 times; off the thread, hundreds of thousands.
    assert!(
        ran > 1_000,
        "the I/O thread ran {ran} other polls during the model"
    );
}

/// An inverter type's AC rating caps the forecast in place of the profile's (ADR 27): 3 kW, not
/// the family's 20 kW.
#[tokio::test]
async fn the_inverter_forecast_is_capped_at_its_inverter_types_ac_rating() {
    let plant = plant_of(&[NOON], None).await;
    let input = sunreye_pv::MpptInput {
        max_current: 36.0,
        min_voltage: 160.0,
        max_voltage: 650.0,
        start_voltage: 160.0,
    };
    let datasheet = sunreye_pv::InverterType {
        maker: "Maker".into(),
        model: "X3".into(),
        maker_country: None,
        made_in: None,
        max_input_voltage: 800.0,
        ac_rating: 3000.0,
        efficiency: 97.0,
        inputs: vec![input; 2],
    };
    // The document carries the type (ADR 34).
    let document = serde_json::json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {INVERTER.0.to_string(): datasheet}},
    });
    plant
        .layouts
        .change(
            at(0),
            Draft {
                document: document.to_string(),
                ..Draft::new(vec![
                    plant.string(None, 1, 180.0, 16),
                    plant.string(None, 2, 180.0, 14),
                ])
            },
            at(0),
        )
        .await
        .unwrap();
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &HashMap::new(), BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let inverter = plant.forecast("pv.power", None, &[NOON]).await[0];
    assert_near(inverter, 3000.0, "inverter");
}

/// The forecast of a plant stored by form, every kind of string at once: two parallel strings, an
/// input with a part-optimized string and one with an optimizer type by value, under a typed
/// inverter whose rating clips and a learned factor: its bits.
#[expect(
    clippy::too_many_lines,
    reason = "one plant, built and read in one place"
)]
async fn pinned() -> Vec<(String, Vec<u64>)> {
    let plant = plant(&[NOON, NOON + 3 * HOUR]).await;
    let optimizer = sunreye_pv::OptimizerType {
        maker: "Maker".into(),
        model: "P".into(),
        maker_country: None,
        made_in: None,
        modules_served: 2,
        max_input_voltage: 125.0,
        max_input_current: 15.0,
        max_input_power: 900.0,
        max_output_voltage: 80.0,
        max_output_current: 15.0,
        conversion: sunreye_pv::Conversion::BuckAndBoost,
        inputs: sunreye_pv::Tracking::Tracked,
        efficiency: 96.0,
    };
    let kept = |input, azimuth, modules, optimized, kind: Option<sunreye_pv::OptimizerType>| {
        let draft = plant.string(None, input, azimuth, modules);
        StringDraft {
            wiring: Wiring {
                optimized,
                optimizer_type: kind,
                ..draft.wiring
            },
            ..draft
        }
    };
    let input = sunreye_pv::MpptInput {
        max_current: 36.0,
        min_voltage: 160.0,
        max_voltage: 650.0,
        start_voltage: 160.0,
    };
    let kind = sunreye_pv::InverterType {
        maker: "Maker".into(),
        model: "X3".into(),
        maker_country: None,
        made_in: None,
        max_input_voltage: 800.0,
        ac_rating: 9000.0,
        efficiency: 97.0,
        inputs: vec![input; 2],
    };
    let document = serde_json::json!({
        "version": 1, "nextId": 1,
        "scene": {"buildings": [], "inverterTypes": {INVERTER.0.to_string(): kind}},
    });
    let layout = plant
        .layouts
        .change(
            at(0),
            Draft {
                document: document.to_string(),
                ..Draft::new(vec![
                    kept(1, 0.0, 16, 0, None),
                    kept(1, 180.0, 16, 0, None),
                    kept(2, -45.0, 14, 5, None),
                    kept(2, 45.0, 14, 7, Some(optimizer)),
                ])
            },
            at(0),
        )
        .await
        .unwrap();
    let mut grid = Grid::default();
    grid.set(
        6,
        13,
        Learned {
            ratio: 1.3,
            weight: 5.0,
        },
    );
    let learned = HashMap::from([((INVERTER, 2), grid)]);
    let forecast = SolarForecast::new(plant.layouts.clone(), WEATHER, &plant.bus);

    forecast
        .refresh(&plant.storage, &learned, BERLIN, at(NOON - HOUR))
        .await
        .unwrap();

    let targets = [NOON, NOON + 3 * HOUR];
    let mut series = Vec::new();
    for string in &layout.strings {
        series.push(("pv.string.power", Some(string.id)));
    }
    series.extend([
        ("pv.mppt.power", Some(1)),
        ("pv.mppt.power", Some(2)),
        ("pv.power", None),
    ]);
    let mut bits = Vec::new();
    // The model's own values, before any correction, at two skies.
    let sky = |unix: u64, ghi: f64| sunreye_pv::Weather {
        unix: i64::try_from(unix).unwrap(),
        ghi,
        dni: ghi * 0.9,
        dhi: ghi * 0.17,
        temperature: 25.0,
        wind: Some(3.0),
    };
    let weather = vec![
        (at(NOON), sky(NOON, 880.0)),
        (at(NOON + 3 * HOUR), sky(NOON + 3 * HOUR, 420.0)),
    ];
    let versions = plant.layouts.versions().await.unwrap();
    let modelled = super::estimates(&plant.layouts, &versions, BERLIN, weather)
        .await
        .unwrap();
    for (target, values) in modelled {
        let mut keys: Vec<_> = values.iter().collect();
        keys.sort_by_key(|((device, role, index), _)| (device.0, *role, *index));
        let at = target.duration_since(UNIX_EPOCH).unwrap().as_secs();
        for ((device, role, index), value) in keys {
            let name = format!("{at} {} {role} {index:?}", device.0);
            bits.push((name, vec![value.to_bits()]));
        }
    }
    for (role, index) in series {
        let values = plant.forecast(role, index, &targets).await;
        bits.push((
            format!("{role} {index:?}"),
            values.iter().map(|v| v.to_bits()).collect(),
        ));
    }
    bits
}

/// What the model and the stored forecast were before the forecast read the plant, which a form
/// plant's forecast keeps to the bit (ADR 17).
const PINNED: &str = "\
1782039600 1 pv.mppt.power Some(1) [4665830029990106665]
1782039600 1 pv.mppt.power Some(2) [4666244866024728448]
1782039600 1 pv.power None [4670541047634788052]
1782039600 1 pv.string.power Some(1) [4662956104395197406]
1782039600 1 pv.string.power Some(2) [4658167898332086504]
1782039600 1 pv.string.power Some(3) [4661846159247737169]
1782039600 1 pv.string.power Some(4) [4661636373546978736]
1782039600 4294967294 pv.power None [0]
1782050400 1 pv.mppt.power Some(1) [4660145369950643235]
1782050400 1 pv.mppt.power Some(2) [4660273338740923846]
1782050400 1 pv.power None [4664712953973154036]
1782050400 1 pv.string.power Some(1) [4657232792931748899]
1782050400 1 pv.string.power Some(2) [4653539969484140544]
1782050400 1 pv.string.power Some(3) [4653151038568861748]
1782050400 1 pv.string.power Some(4) [4657555227179668908]
1782050400 4294967294 pv.power None [0]
pv.string.power Some(1) [4658162374933479424, 4658404267491590144]
pv.string.power Some(2) [4653388295445676032, 4655129921864073216]
pv.string.power Some(3) [4657839118514913280, 4654588962143207424]
pv.string.power Some(4) [4657608221073080320, 4658679145398534144]
pv.mppt.power Some(1) [4660999114933141504, 4661668717514457088]
pv.mppt.power Some(2) [4662227269421367296, 4661670916537712640]
pv.power None [4666173416653455360, 4666173416653455360]
";

/// The bits of the debug profile, the one the pins were taken in: an optimised build pairs a
/// `sin` with its `cos` into one `sincos`, an ulp from the two apart, which the solver magnifies
/// to the last digits, a part in a hundred million.
fn assert_pinned_bits(series: &str, found: u64, pinned: u64) {
    if cfg!(debug_assertions) {
        assert_eq!(found, pinned, "{series}");
    } else {
        let (found, pinned) = (f64::from_bits(found), f64::from_bits(pinned));
        assert!(
            (found - pinned).abs() <= 1e-8 * pinned.abs().max(1.0),
            "{series}: {found} against {pinned}"
        );
    }
}

#[tokio::test]
async fn a_plant_stored_by_form_forecasts_as_it_did_before_the_forecast_read_the_plant() {
    let found = pinned().await;
    let pinned: Vec<(&str, Vec<u64>)> = PINNED
        .lines()
        .map(|line| {
            let (series, bits) = line.split_once(" [").unwrap();
            let bits = bits.trim_end_matches(']').split(", ");
            (series, bits.map(|bit| bit.parse().unwrap()).collect())
        })
        .collect();

    assert_eq!(found.len(), pinned.len());
    for ((series, found), (name, pinned)) in found.iter().zip(&pinned) {
        assert_eq!(series, name);
        for (found, pinned) in found.iter().zip(pinned) {
            assert_pinned_bits(series, *found, *pinned);
        }
    }
}
