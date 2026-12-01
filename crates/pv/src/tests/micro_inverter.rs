//! The micro-inverter and AC-circuit kinds (ADR 34): a micro-inverter tracks each input, or its
//! inputs in series, as its type says, within its window, and hands up the AC power of pvlib's
//! `pvwatts` curve at its efficiency, capped at its rating; an AC circuit sums its
//! micro-inverters.

use super::fixtures::MODULE;
use crate::{
    AcSide, InverterLimits, Location, MicroInverterInput, MicroInverterPower, MicroInverterType,
    MpptLimits, Occluder, Place, Plan, Plane, Plant, PlantAcCircuit, PlantInverter,
    PlantMicroInverter, PlantModule, PlantString, Tracking, Warning, Weather, Wiring,
    clear_weather,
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

/// An input that nothing in these tests reaches but what each sets.
const ROOMY: MicroInverterInput = MicroInverterInput {
    mppt_min_voltage: 16.0,
    mppt_max_voltage: 120.0,
    start_voltage: 20.0,
    max_voltage: 150.0,
    max_current: 20.0,
};

/// A type serving `served` modules, each tracked, rated 2 kW at 96.5 %.
fn micro(served: u8) -> MicroInverterType {
    MicroInverterType {
        maker: "Maker".into(),
        model: "Roomy".into(),
        maker_country: None,
        made_in: None,
        modules_served: served,
        inputs: vec![ROOMY; usize::from(served)],
        tracking: Tracking::Tracked,
        ac_rating: 2000.0,
        efficiency: 96.5,
        max_on_circuit: 8,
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

/// `modules` under micro-inverters of `kind`, each on as many as it serves in order, all on one
/// circuit.
fn plant(modules: Vec<PlantModule>, kind: &MicroInverterType) -> Plant {
    let served = usize::from(kind.modules_served);
    let micro_inverters: Vec<PlantMicroInverter> = (0..modules.len() / served)
        .map(|at| PlantMicroInverter {
            kind: kind.clone(),
            modules: (at * served..(at + 1) * served).collect(),
        })
        .collect();
    Plant {
        occluders: Vec::new(),
        modules,
        optimizers: Vec::new(),
        strings: Vec::new(),
        inverters: Vec::new(),
        ac_circuits: vec![PlantAcCircuit {
            micro_inverters: (0..micro_inverters.len()).collect(),
        }],
        micro_inverters,
    }
}

/// The same modules each a string of its own on its own input of one inverter, the inputs'
/// limits `inputs` in order, with `ac` as its AC side.
fn strung(modules: Vec<PlantModule>, inputs: Vec<MpptLimits>, ac: AcSide) -> Plant {
    let strings = (0..modules.len()).map(|at| PlantString {
        wiring: Wiring::Placed(vec![at]),
        loss: 0.0,
        device: Some(7),
        input: u32::try_from(at + 1).ok(),
    });
    Plant {
        occluders: Vec::new(),
        strings: strings.collect(),
        inverters: vec![PlantInverter {
            device: 7,
            limits: InverterLimits {
                max_input_voltage: None,
                inputs: Some(inputs),
            },
            ac: Some(ac),
        }],
        modules,
        optimizers: Vec::new(),
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

const fn limits(input: &MicroInverterInput) -> MpptLimits {
    MpptLimits {
        max_current: input.max_current,
        min_voltage: input.mppt_min_voltage,
        max_voltage: input.mppt_max_voltage,
        start_voltage: input.start_voltage,
    }
}

fn assert_near(actual: f64, expected: f64, what: &str) {
    assert!(
        (actual - expected).abs() <= 1e-9 * expected.abs().max(1.0),
        "{what}: {actual} != {expected}"
    );
}

#[test]
fn a_micro_inverter_tracks_each_input_within_its_window_and_converts_as_an_inverter_does() {
    // A current limit under the module's peak current: its input runs where it caps it.
    let narrow = MicroInverterInput {
        max_current: 9.0,
        ..ROOMY
    };
    let kind = MicroInverterType {
        inputs: vec![ROOMY, narrow],
        ..micro(2)
    };
    let side = AcSide {
        rating: kind.ac_rating,
        efficiency: kind.efficiency,
    };
    let inverter = strung(modules(2), vec![limits(&ROOMY), limits(&narrow)], side);
    let expected = Plan::compile(&inverter).at(BERLIN, &morning(), None);

    let found = Plan::compile(&plant(modules(2), &kind)).at(BERLIN, &morning(), None);

    let [roomy, capped] = &expected.inputs[..] else {
        panic!("{expected:?}");
    };
    assert!(
        capped.power < 0.95 * roomy.power,
        "the cap bites: {expected:?}"
    );
    let [micro] = &found.micro_inverters[..] else {
        panic!("{found:?}");
    };
    let ac = expected.inverters[0].ac.unwrap();
    assert_near(micro.dc, expected.inverters[0].dc, "its inputs' watts");
    assert_near(micro.ac, ac, "its AC side");
    assert!(ac < micro.dc && ac > 0.95 * micro.dc, "{micro:?}");
    assert_eq!(found.ac_circuits, [micro.ac]);
}

#[test]
fn a_micro_inverters_ac_power_is_capped_at_its_rating() {
    let small = MicroInverterType {
        ac_rating: 250.0,
        ..micro(1)
    };

    let found = Plan::compile(&plant(modules(1), &small)).at(BERLIN, &morning(), None);

    assert!(found.micro_inverters[0].dc > 300.0, "{found:?}");
    assert_eq!(found.micro_inverters[0].ac, 250.0);
}

#[test]
fn a_micro_inverters_modules_short_of_its_window_or_start_voltage_give_nothing() {
    // One module gives some 40 V open: an input from 50 V never runs.
    let high = MicroInverterInput {
        mppt_min_voltage: 50.0,
        ..ROOMY
    };
    let late = MicroInverterInput {
        start_voltage: 50.0,
        ..ROOMY
    };
    let with = |input| MicroInverterType {
        inputs: vec![input],
        ..micro(1)
    };

    for input in [high, late] {
        let found = Plan::compile(&plant(modules(1), &with(input))).at(BERLIN, &morning(), None);
        assert_eq!(
            found.micro_inverters[0],
            MicroInverterPower::default(),
            "{input:?}"
        );
    }
}

#[test]
fn inputs_in_series_and_inputs_each_tracked_give_different_power_under_shade_on_one_module() {
    let shaded = |tracking| {
        let kind = MicroInverterType {
            tracking,
            ..micro(2)
        };
        let mut plant = plant(modules(2), &kind);
        // Between the first module and the sun: it keeps only its diffuse light.
        plant.occluders = vec![Occluder::Sphere {
            centre: [0.2, -0.9, 6.5],
            radius: 0.5,
        }];
        plant
    };
    let open = |tracking| Plant {
        occluders: Vec::new(),
        ..shaded(tracking)
    };
    let dc = |plant: &Plant| {
        Plan::compile(plant)
            .at(BERLIN, &morning(), None)
            .micro_inverters[0]
            .dc
    };

    let (series, tracked) = (
        dc(&shaded(Tracking::Series)),
        dc(&shaded(Tracking::Tracked)),
    );
    let (series_open, tracked_open) = (dc(&open(Tracking::Series)), dc(&open(Tracking::Tracked)));

    assert!(
        (series_open - tracked_open).abs() < 1e-6 * tracked_open,
        "{series_open} W, {tracked_open} W in full sun"
    );
    assert!(series < 0.7 * series_open, "{series} W of {series_open} W");
    // Each tracked, the shaded module gives its diffuse yield; in series it is bypassed.
    assert!(
        tracked > series + 1.0,
        "{tracked} W tracked, {series} W in series"
    );
}

#[test]
fn an_ac_circuit_sums_its_micro_inverters_and_one_on_no_circuit_carries_nothing() {
    let mut plant = plant(modules(3), &micro(1));
    plant.ac_circuits = vec![
        PlantAcCircuit {
            micro_inverters: vec![2, 0],
        },
        PlantAcCircuit {
            micro_inverters: Vec::new(),
        },
    ];

    let found = Plan::compile(&plant).at(BERLIN, &morning(), None);

    let [first, unwired, last] = &found.micro_inverters[..] else {
        panic!("{found:?}");
    };
    assert!(first.ac > 300.0 && last.ac > 300.0, "{found:?}");
    assert_eq!(*unwired, MicroInverterPower::default());
    assert_near(
        found.ac_circuits[0],
        first.ac + last.ac,
        "the first circuit",
    );
    assert_eq!(found.ac_circuits[1], 0.0);
}

#[test]
fn a_plant_mixing_strings_and_micro_inverters_answers_both_sides() {
    let side = AcSide {
        rating: 2000.0,
        efficiency: 96.5,
    };
    let strings_alone = strung(modules(1), vec![limits(&ROOMY)], side);
    let micro_alone = plant(modules(2).into_iter().skip(1).collect(), &micro(1));
    let mut mixed = strings_alone.clone();
    mixed.modules.extend(micro_alone.modules.iter().copied());
    mixed.micro_inverters = micro_alone
        .micro_inverters
        .iter()
        .map(|micro| PlantMicroInverter {
            kind: micro.kind.clone(),
            modules: micro.modules.iter().map(|at| at + 1).collect(),
        })
        .collect();
    mixed.ac_circuits = micro_alone.ac_circuits.clone();
    let at = |plant: &Plant| Plan::compile(plant).at(BERLIN, &morning(), None);

    let found = at(&mixed);

    assert_eq!(found.inverters, at(&strings_alone).inverters);
    assert_eq!(found.strings, at(&strings_alone).strings);
    assert_eq!(found.micro_inverters, at(&micro_alone).micro_inverters);
    assert_eq!(found.ac_circuits, at(&micro_alone).ac_circuits);
    assert!(found.ac_circuits[0] > 300.0, "{found:?}");
}

#[test]
fn a_plant_of_micro_inverters_alone_warns_of_no_string_or_input() {
    let plan = Plan::compile(&plant(modules(4), &micro(2)));

    assert_eq!(plan.warnings(), []);
}

/// The warnings of two modules under one micro-inverter whose inputs are `input`, tracked as
/// `tracking`.
fn warned(tracking: Tracking, input: MicroInverterInput) -> Vec<Warning> {
    let kind = MicroInverterType {
        tracking,
        inputs: vec![input; 2],
        ..micro(2)
    };
    Plan::compile(&plant(modules(2), &kind)).warnings().to_vec()
}

/// A warning as its name, its micro-inverter, its figure and its limit.
fn told(warning: &Warning) -> (&'static str, usize, f64, f64) {
    match *warning {
        Warning::MicroInverterVoltage {
            micro_inverter,
            volts,
            limit,
        } => ("voltage", micro_inverter, volts, limit),
        Warning::MicroInverterCurrent {
            micro_inverter,
            amperes,
            limit,
        } => ("current", micro_inverter, amperes, limit),
        Warning::MicroInverterStart {
            micro_inverter,
            volts,
            limit,
        } => ("start", micro_inverter, volts, limit),
        Warning::MicroInverterLow {
            micro_inverter,
            volts,
            limit,
        } => ("low", micro_inverter, volts, limit),
        Warning::MicroInverterHigh {
            micro_inverter,
            volts,
            limit,
        } => ("high", micro_inverter, volts, limit),
        Warning::Start { .. }
        | Warning::Low { .. }
        | Warning::High { .. }
        | Warning::Open { .. }
        | Warning::Current { .. }
        | Warning::Uneven { .. }
        | Warning::NoInput { .. }
        | Warning::OnNoInput { .. }
        | Warning::OptimizerVoltage { .. }
        | Warning::OptimizerCurrent { .. }
        | Warning::OptimizerPower { .. }
        | Warning::MicroInverterOnNoCircuit { .. }
        | Warning::CircuitCount { .. } => ("other", 0, f64::NAN, f64::NAN),
    }
}

/// `past` warns once, as `name` of `figure` against its limit; `inside` warns of nothing.
fn warns(
    tracking: Tracking,
    (past, inside): (MicroInverterInput, MicroInverterInput),
    name: &str,
    figure: f64,
) {
    let found: Vec<_> = warned(tracking, past).iter().map(told).collect();
    let [(named, 0, volts, _)] = found[..] else {
        panic!("{past:?}: {found:?}");
    };
    assert_eq!(named, name, "{past:?}");
    assert!((volts - figure).abs() < 1e-9, "{name}: {volts} != {figure}");
    assert_eq!(warned(tracking, inside), [], "{inside:?}");
}

/// The datasheet's module: 41 V open at 25 °C, −0.27 %/K, so 44.8745 V at −10 °C; 12.5 A short;
/// 34 V at its peak, so 29.869 V at a 70 °C cell and 37.213 V at −10 °C. Two in series double
/// each voltage.
#[test]
fn a_micro_inverters_modules_past_an_inputs_limit_are_warned_of_just_past_it_and_not_inside() {
    let tracked = Tracking::Tracked;
    let pair =
        |set: fn(f64) -> MicroInverterInput, past: f64, inside: f64| (set(past), set(inside));
    let max_voltage = |max_voltage| MicroInverterInput {
        max_voltage,
        ..ROOMY
    };
    let max_current = |max_current| MicroInverterInput {
        max_current,
        ..ROOMY
    };
    let start_voltage = |start_voltage| MicroInverterInput {
        start_voltage,
        ..ROOMY
    };
    let low = |mppt_min_voltage| MicroInverterInput {
        mppt_min_voltage,
        ..ROOMY
    };
    let high = |mppt_max_voltage| MicroInverterInput {
        mppt_max_voltage,
        ..ROOMY
    };

    warns(tracked, pair(max_voltage, 44.87, 44.88), "voltage", 44.8745);
    warns(
        Tracking::Series,
        pair(max_voltage, 89.74, 89.75),
        "voltage",
        89.749,
    );
    warns(tracked, pair(max_current, 12.49, 12.5), "current", 12.5);
    warns(tracked, pair(start_voltage, 44.88, 44.87), "start", 44.8745);
    warns(tracked, pair(low, 29.87, 29.86), "low", 29.869);
    warns(tracked, pair(high, 37.21, 37.22), "high", 37.213);
}

#[test]
fn a_micro_inverter_tracked_is_judged_by_the_tightest_of_its_inputs() {
    let kind = MicroInverterType {
        inputs: vec![
            ROOMY,
            MicroInverterInput {
                max_current: 12.0,
                ..ROOMY
            },
        ],
        ..micro(2)
    };

    let found = Plan::compile(&plant(modules(2), &kind)).warnings().to_vec();

    assert_eq!(
        found,
        [Warning::MicroInverterCurrent {
            micro_inverter: 0,
            amperes: 12.5,
            limit: 12.0
        }]
    );
}

#[test]
fn a_micro_inverter_on_no_circuit_and_a_circuit_over_its_smallest_count_are_warned_of() {
    let few = MicroInverterType {
        max_on_circuit: 2,
        ..micro(1)
    };
    let at = |count: usize| {
        let mut plant = plant(modules(4), &micro(1));
        plant.micro_inverters[1].kind = few.clone();
        plant.ac_circuits[0].micro_inverters = (0..count).collect();
        Plan::compile(&plant).warnings().to_vec()
    };

    assert_eq!(
        at(3),
        [
            Warning::MicroInverterOnNoCircuit { micro_inverter: 3 },
            Warning::CircuitCount {
                circuit: 0,
                count: 3,
                limit: 2
            },
        ]
    );
    assert_eq!(
        at(2),
        [
            Warning::MicroInverterOnNoCircuit { micro_inverter: 2 },
            Warning::MicroInverterOnNoCircuit { micro_inverter: 3 },
        ]
    );
}
