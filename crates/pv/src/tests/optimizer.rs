//! The optimizer kind (ADR 34): its modules' own peak passed on at its type's efficiency,
//! bounded by its output voltage and current; one that only bucks never raises their voltage;
//! one serving several modules runs them in series or tracks each, as its type says.

use super::fixtures::MODULE;
use crate::{
    Conversion, Input, Inverter, InverterLimits, Layout, Location, Module, ModuleOptimizer,
    MpptLimits, Occluder, OptimizerType, Place, Plan, Plane, Plant, PlantInverter, PlantModule,
    PlantOptimizer, PlantString, PvString, Tracking, Warning, Weather, Wiring, clear_weather,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 10:00 UTC on 2026-06-21.
const MORNING: i64 = 1_782_036_000;
const SOUTH: Plane = Plane {
    tilt: 35.0,
    azimuth: 0.0,
};

fn morning() -> Weather {
    clear_weather(MORNING, BERLIN)
}

/// 22:00 UTC the same day.
fn dark() -> Weather {
    clear_weather(MORNING + 12 * 3600, BERLIN)
}

/// A type serving `served` modules that nothing in these tests reaches but what each sets.
fn roomy(served: u8) -> OptimizerType {
    OptimizerType {
        maker: "Maker".into(),
        model: "Roomy".into(),
        maker_country: None,
        made_in: None,
        modules_served: served,
        max_input_voltage: 125.0,
        max_input_current: 15.0,
        max_input_power: 2000.0,
        max_output_voltage: 500.0,
        max_output_current: 50.0,
        conversion: Conversion::BuckAndBoost,
        inputs: Tracking::Series,
        efficiency: 100.0,
    }
}

/// `count` modules in a row 1.2 m apart, facing south.
fn modules(count: u8) -> Vec<PlantModule> {
    (0..count)
        .map(|m| PlantModule {
            kind: MODULE,
            plane: SOUTH,
            place: Some(Place {
                centre: [1.2 * f64::from(m), 0.0, 5.0],
                landscape: false,
            }),
        })
        .collect()
}

/// One string of `modules`, all wired in order, with `optimizers`, on inverter 7's input 1.
fn plant(
    modules: Vec<PlantModule>,
    optimizers: Vec<PlantOptimizer>,
    limits: Option<MpptLimits>,
) -> Plant {
    Plant {
        occluders: Vec::new(),
        strings: vec![PlantString {
            wiring: Wiring::Placed((0..modules.len()).collect()),
            loss: 0.0,
            device: Some(7),
            input: Some(1),
        }],
        modules,
        optimizers,
        inverters: vec![PlantInverter {
            device: 7,
            limits: InverterLimits {
                max_input_voltage: None,
                inputs: limits.map(|limits| vec![limits]),
            },
            ac: None,
        }],
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

/// The string's watts and its input's volts this morning.
fn morning_of(plant: &Plant) -> (f64, f64) {
    let results = Plan::compile(plant).at(BERLIN, &morning(), None);
    let voltage = results.inputs.first().map_or(0.0, |input| input.voltage);
    (results.strings[0], voltage)
}

/// `layout`'s estimate this morning under its sky views, as a plant's instant lays them.
fn laid(layout: &Layout) -> crate::Estimate {
    let views = crate::SkyViews::new(layout, &mut crate::ShadingTable::default(), None);
    crate::estimate_with(layout, &views, &morning())
}

fn under(kind: OptimizerType, modules: Vec<usize>) -> PlantOptimizer {
    PlantOptimizer { kind, modules }
}

fn assert_near(actual: f64, expected: f64, what: &str) {
    assert!(
        (actual - expected).abs() <= 1e-6 * expected.abs().max(1.0),
        "{what}: {actual} != {expected}"
    );
}

#[test]
fn an_optimizer_passes_on_its_modules_peak_at_its_types_efficiency() {
    let (plain, _) = morning_of(&plant(modules(1), Vec::new(), None));
    let at = |efficiency| OptimizerType {
        efficiency,
        ..roomy(1)
    };

    let (whole, _) = morning_of(&plant(modules(1), vec![under(at(100.0), vec![0])], None));
    let (most, _) = morning_of(&plant(modules(1), vec![under(at(97.5), vec![0])], None));

    assert!(plain > 200.0, "{plain} W");
    assert_near(whole, plain, "at 100 %");
    assert_near(most, 0.975 * plain, "at 97.5 %");
}

#[test]
fn an_optimizers_output_is_bounded_by_its_maximum_voltage_and_current() {
    let small = OptimizerType {
        max_output_voltage: 20.0,
        max_output_current: 5.0,
        ..roomy(1)
    };

    let (watts, volts) = morning_of(&plant(modules(1), vec![under(small, vec![0])], None));

    assert_near(watts, 100.0, "20 V at 5 A");
    assert!(volts <= 20.0 + 1e-9, "{volts} V");
}

#[test]
fn past_its_maximum_output_current_an_optimizer_is_bypassed() {
    let narrow = OptimizerType {
        max_output_current: 3.0,
        ..roomy(1)
    };
    let mut ten = modules(10);
    ten.extend(modules(1));
    let (plain, _) = morning_of(&plant(modules(10), Vec::new(), None));

    let (bypassed, _) = morning_of(&plant(ten, vec![under(narrow, vec![10])], None));

    assert_near(bypassed, plain, "the ten plain modules alone");
}

#[test]
fn an_optimizer_that_only_bucks_never_raises_its_modules_voltage() {
    // Two modules give some 70 V; the input starts at 150 V.
    let window = MpptLimits {
        max_current: 26.0,
        min_voltage: 150.0,
        max_voltage: 850.0,
        start_voltage: 150.0,
    };
    let boost = OptimizerType {
        max_output_voltage: 80.0,
        ..roomy(1)
    };
    let buck = OptimizerType {
        conversion: Conversion::Buck,
        ..boost.clone()
    };
    let each =
        |kind: &OptimizerType| vec![under(kind.clone(), vec![0]), under(kind.clone(), vec![1])];
    let (plain, _) = morning_of(&plant(modules(2), Vec::new(), None));

    let (raised, volts) = morning_of(&plant(modules(2), each(&boost), Some(window)));
    let (lowered, _) = morning_of(&plant(modules(2), each(&buck), Some(window)));

    assert_near(raised, plain, "raised into the window");
    assert!(volts >= 150.0, "{volts} V");
    assert_eq!(lowered, 0.0);
    let night = Plan::compile(&plant(modules(2), each(&buck), None)).at(BERLIN, &dark(), None);
    assert_eq!((night.strings[0], night.inputs[0].voltage), (0.0, 0.0));
}

#[test]
fn modules_in_series_and_modules_tracked_each_differ_under_shade_on_one() {
    let shaded = |inputs| {
        let mut plant = plant(
            modules(2),
            vec![under(OptimizerType { inputs, ..roomy(2) }, vec![0, 1])],
            None,
        );
        // Between the first module and the sun: it keeps only its diffuse light, some 24 W.
        plant.occluders = vec![Occluder::Sphere {
            centre: [0.2, -0.9, 6.5],
            radius: 0.5,
        }];
        plant
    };
    let open = |inputs| Plant {
        occluders: Vec::new(),
        ..shaded(inputs)
    };

    let (series, _) = morning_of(&shaded(Tracking::Series));
    let (tracked, _) = morning_of(&shaded(Tracking::Tracked));
    let (series_open, _) = morning_of(&open(Tracking::Series));
    let (tracked_open, _) = morning_of(&open(Tracking::Tracked));

    assert_near(series_open, tracked_open, "in full sun");
    assert!(
        series < 0.7 * series_open,
        "{series} W shaded, {series_open} W open"
    );
    // Tracked, each module runs at its own peak; in series, both at one current.
    assert!(
        tracked > series + 1e-3,
        "{tracked} W tracked, {series} W in series"
    );
}

/// The warnings of two modules under one optimizer of `kind`.
fn warned(kind: OptimizerType) -> Vec<Warning> {
    let optimized = plant(modules(2), vec![under(kind, vec![0, 1])], None);
    Plan::compile(&optimized).warnings().to_vec()
}

/// The datasheet's module: 41 V open at 25 °C, −0.27 %/K, so 44.8745 V at −10 °C; 12.5 A short;
/// 34 V × 11.76 A = 399.84 W at its peak.
#[test]
fn an_optimizers_modules_over_its_maximum_input_voltage_current_or_power_are_warned_of() {
    let at = |inputs, voltage: f64, current: f64, power: f64| OptimizerType {
        inputs,
        max_input_voltage: voltage,
        max_input_current: current,
        max_input_power: power,
        ..roomy(2)
    };
    let series = Tracking::Series;
    let tracked = Tracking::Tracked;

    let past = warned(at(series, 89.74, 12.49, 799.6));
    let inside = warned(at(series, 89.75, 12.5, 799.69));
    let each = warned(at(tracked, 44.87, 15.0, 2000.0));
    let each_inside = warned(at(tracked, 44.88, 15.0, 2000.0));

    let near = |found: f64, expected: f64| (found - expected).abs() < 1e-9;
    assert!(
        matches!(past[..], [
            Warning::OptimizerVoltage { optimizer: 0, volts: v, limit: 89.74 },
            Warning::OptimizerCurrent { optimizer: 0, amperes: 12.5, limit: 12.49 },
            Warning::OptimizerPower { optimizer: 0, watts: w, limit: 799.6 },
        ] if near(v, 89.749) && near(w, 799.68)),
        "{past:?}"
    );
    assert_eq!(inside, []);
    assert!(
        matches!(each[..], [Warning::OptimizerVoltage { optimizer: 0, volts: v, limit: 44.87 }]
            if near(v, 44.8745)),
        "{each:?}"
    );
    assert_eq!(each_inside, []);
}

/// A layout's string names one optimizer type for its optimized modules, as the core's row does:
/// they go under optimizers of it in order, as many to each as it serves, the last fewer.
#[test]
fn a_layouts_optimized_modules_go_under_its_optimizer_type_as_many_to_each_as_it_serves() {
    let ball = Occluder::Sphere {
        centre: [0.2, -0.9, 6.5],
        radius: 0.5,
    };
    let kind = OptimizerType {
        max_output_voltage: 90.0,
        ..roomy(2)
    };
    let placed = modules(6);
    let layout = Layout {
        location: BERLIN,
        inverters: vec![Inverter {
            inputs: vec![Input {
                limits: None,
                strings: vec![PvString {
                    module: MODULE,
                    modules: placed
                        .iter()
                        .map(|m| Module {
                            plane: m.plane,
                            place: m.place,
                        })
                        .collect(),
                    optimizers: [vec![0, 1], vec![2, 3], vec![4]]
                        .into_iter()
                        .map(|modules| ModuleOptimizer {
                            kind: kind.clone(),
                            modules,
                        })
                        .collect(),
                    loss: 0.0,
                }],
            }],
            ac: None,
        }],
        occluders: vec![ball],
    };
    let mut plant = plant(
        placed,
        [vec![0, 1], vec![2, 3], vec![4]]
            .into_iter()
            .map(|modules| under(kind.clone(), modules))
            .collect(),
        None,
    );
    plant.occluders = vec![ball];

    let (expected, _) = morning_of(&plant);
    let found = laid(&layout).inverters[0].power;

    assert!(expected > 1000.0, "{expected} W");
    assert_near(found, expected, "the layout against the plant");
}
