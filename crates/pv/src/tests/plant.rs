//! The physics seam (ADR 34): a plant of primitives in, compiled once, its electrical results
//! under any weather out. A layout is the same plant by another entry, which the pvlib fixtures
//! and the proof hold, so a plant is checked against its layout.

use super::fixtures::MODULE;
use crate::{
    AcSide, Conversion, Input, Inverter, InverterLimits, Layout, Location, Module, MpptLimits,
    Occluder, OptimizerInputs, OptimizerType, Place, Plan, Plane, Plant, PlantInverter,
    PlantModule, PlantOptimizer, PlantString, PvString, Warning, Weather, Wiring, clear_weather,
    estimate,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 10:00 and 22:00 UTC on 2026-06-21.
const MORNING: i64 = 1_782_036_000;
const NIGHT: i64 = 1_782_079_200;
const SOUTH: Plane = Plane {
    tilt: 35.0,
    azimuth: 0.0,
};
const NORTH: Plane = Plane {
    tilt: 35.0,
    azimuth: 180.0,
};
const LIMITS: MpptLimits = MpptLimits {
    max_current: 26.0,
    min_voltage: 150.0,
    max_voltage: 850.0,
    start_voltage: 180.0,
};

/// A ball between the south string's first modules and a June morning's sun.
fn ball() -> Occluder {
    Occluder::Sphere {
        centre: [0.6, -0.9, 6.5],
        radius: 0.5,
    }
}

/// `count` modules on `plane`, 1.2 m apart from `east` on, every third with an optimizer.
fn placed(plane: Plane, east: f64, count: u8) -> Vec<Module> {
    (0..count)
        .map(|m| Module {
            plane,
            optimized: m % 3 == 0,
            place: Some(Place {
                centre: [1.2f64.mul_add(f64::from(m), east), 0.0, 5.0],
                landscape: false,
            }),
        })
        .collect()
}

/// An inverter of two inputs: a south and a north string in parallel on input 1, a short south
/// string on input 2, under a ball.
fn layout() -> Layout {
    let string = |modules, loss| PvString {
        module: MODULE,
        optimizer: None,
        modules,
        loss,
    };
    Layout {
        location: BERLIN,
        inverters: vec![Inverter {
            inputs: vec![
                Input {
                    limits: Some(LIMITS),
                    strings: vec![
                        string(placed(SOUTH, 0.0, 12), 2.0),
                        string(placed(NORTH, 40.0, 12), 0.0),
                    ],
                },
                Input {
                    limits: Some(LIMITS),
                    strings: vec![string(placed(SOUTH, 80.0, 7), 1.0)],
                },
            ],
            ac: None,
        }],
        occluders: vec![ball()],
    }
}

/// The same plant as primitives: its modules, its strings naming them and their input, and
/// inverter 7 with its inputs' limits.
fn plant() -> Plant {
    let layout = layout();
    let strings = layout.inverters[0]
        .inputs
        .iter()
        .flat_map(|input| &input.strings);
    let mut modules = Vec::new();
    let mut optimizers = Vec::new();
    let mut wired = Vec::new();
    for (string, input) in strings.zip([1, 1, 2]) {
        let from = modules.len();
        let optimized = string
            .modules
            .iter()
            .enumerate()
            .filter(|(_, m)| m.optimized);
        optimizers.extend(optimized.map(|(at, _)| PlantOptimizer {
            kind: adr_17(),
            modules: vec![from + at],
        }));
        modules.extend(string.modules.iter().map(|module| PlantModule {
            kind: string.module,
            plane: module.plane,
            place: module.place,
        }));
        wired.push(PlantString {
            wiring: Wiring::Placed((from..modules.len()).collect()),
            loss: string.loss,
            device: Some(7),
            input: Some(input),
        });
    }
    Plant {
        occluders: layout.occluders,
        optimizers,
        modules,
        strings: wired,
        inverters: vec![PlantInverter {
            limits: InverterLimits {
                max_input_voltage: None,
                inputs: Some(vec![LIMITS; 2]),
            },
            ..inverter(7, None)
        }],
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

/// ADR 17's optimizer as a type: 99 %, nothing bounding it.
fn adr_17() -> OptimizerType {
    OptimizerType {
        maker: "ADR".into(),
        model: "17".into(),
        maker_country: None,
        made_in: None,
        modules_served: 1,
        max_input_voltage: f64::INFINITY,
        max_input_current: f64::INFINITY,
        max_input_power: f64::INFINITY,
        max_output_voltage: f64::INFINITY,
        max_output_current: f64::INFINITY,
        conversion: Conversion::BuckAndBoost,
        inputs: OptimizerInputs::Tracked,
        efficiency: 99.0,
    }
}

/// An inverter that lists no inputs and takes any voltage, with `ac` as its AC side.
fn inverter(device: u32, ac: Option<AcSide>) -> PlantInverter {
    PlantInverter {
        device,
        limits: InverterLimits {
            max_input_voltage: None,
            inputs: None,
        },
        ac,
    }
}

/// `count` modules on the south plane without places, on input 1 of inverter 7.
fn typed(count: u16) -> PlantString {
    PlantString {
        wiring: Wiring::Typed {
            module: Some(MODULE),
            count,
            plane: Some(SOUTH),
        },
        loss: 2.0,
        device: Some(7),
        input: Some(1),
    }
}

/// A plant of `strings` alone on inverter 7.
fn of(strings: Vec<PlantString>, inverters: Vec<PlantInverter>) -> Plant {
    Plant {
        occluders: Vec::new(),
        optimizers: Vec::new(),
        modules: Vec::new(),
        strings,
        inverters,
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

fn morning() -> Weather {
    clear_weather(MORNING, BERLIN)
}

#[test]
fn a_plant_answers_each_string_input_and_inverter_as_its_layout_does() {
    let found = Plan::compile(&plant()).at(BERLIN, &morning());

    let expected = estimate(&layout(), &morning());
    let inputs = &expected.inverters[0].inputs;
    let strings: Vec<f64> = inputs.iter().flat_map(|on| on.strings.clone()).collect();
    assert_eq!(found.strings, strings);
    let tracked: Vec<_> = found
        .inputs
        .iter()
        .map(|on| (on.inverter, on.input, [on.current, on.voltage, on.power]))
        .collect();
    let [first, second] = &inputs[..] else {
        panic!("{expected:?}");
    };
    assert_eq!(
        tracked,
        vec![
            (0, 1, [first.current, first.voltage, first.power]),
            (0, 2, [second.current, second.voltage, second.power]),
        ]
    );
    assert_eq!(
        found.inverters[0].dc.to_bits(),
        expected.inverters[0].power.to_bits()
    );
}

#[test]
fn the_plants_occluders_shade_its_placed_modules() {
    let open = Plant {
        occluders: Vec::new(),
        ..plant()
    };

    let shaded = Plan::compile(&plant()).at(BERLIN, &morning());

    let open = Plan::compile(&open).at(BERLIN, &morning());
    assert!(
        shaded.strings[0] < 0.98 * open.strings[0],
        "{} W under the ball, {} W without",
        shaded.strings[0],
        open.strings[0]
    );
    assert_eq!(shaded.strings[2].to_bits(), open.strings[2].to_bits());
}

#[test]
fn strings_are_answered_in_the_plants_order_whatever_their_inputs() {
    let mut plant = plant();
    // Input 2's string first, input 1's south string last.
    plant.strings.swap(0, 2);

    let found = Plan::compile(&plant).at(BERLIN, &morning());

    let expected = estimate(&layout(), &morning());
    let [first, second] = &expected.inverters[0].inputs[..] else {
        panic!("{expected:?}");
    };
    // On input 1 the north string now stands before the south one.
    let swapped = {
        let mut layout = layout();
        layout.inverters[0].inputs[0].strings.swap(0, 1);
        estimate(&layout, &morning())
    };
    let parallel = &swapped.inverters[0].inputs[0];
    assert_eq!(
        found.strings,
        vec![second.strings[0], parallel.strings[0], parallel.strings[1]]
    );
    let powers: Vec<_> = found.inputs.iter().map(|on| (on.input, on.power)).collect();
    assert_eq!(powers, vec![(1, parallel.power), (2, second.power)]);
    assert!((parallel.power - first.power).abs() < 1e-6, "{parallel:?}");
}

#[test]
fn one_plan_answers_any_weather() {
    let plan = Plan::compile(&plant());

    let day = plan.at(BERLIN, &morning());
    let night = plan.at(BERLIN, &clear_weather(NIGHT, BERLIN));

    assert!(day.inverters[0].dc > 3000.0, "{day:?}");
    assert_eq!(night.strings, vec![0.0; 3]);
    assert_eq!(plan.at(BERLIN, &morning()), day);
}

#[test]
fn a_string_without_placed_modules_compiles_to_its_count_of_like_modules_on_its_plane() {
    let unplaced = |_| PlantModule {
        kind: MODULE,
        plane: SOUTH,
        place: None,
    };
    let counted = of(vec![typed(16)], vec![inverter(7, None)]);
    let listed = Plant {
        modules: (0..16).map(unplaced).collect(),
        strings: vec![PlantString {
            wiring: Wiring::Placed((0..16).collect()),
            ..typed(0)
        }],
        ..counted.clone()
    };

    let found = Plan::compile(&counted).at(BERLIN, &morning());

    assert_eq!(found, Plan::compile(&listed).at(BERLIN, &morning()));
    // 16 × 400 W under a clear June morning's sun on a south roof.
    assert!(
        found.strings[0] > 4000.0 && found.strings[0] < 6800.0,
        "{found:?}"
    );
}

#[test]
fn a_module_the_plant_lacks_gives_its_string_no_power() {
    let whole = plant();
    let mut holed = plant();
    let Wiring::Placed(places) = &mut holed.strings[2].wiring else {
        panic!("{:?}", holed.strings);
    };
    places.insert(3, usize::MAX);

    let found = Plan::compile(&holed).at(BERLIN, &morning());

    assert_eq!(found, Plan::compile(&whole).at(BERLIN, &morning()));
}

#[test]
fn a_string_that_lacks_its_type_its_plane_or_its_modules_gives_nothing_beside_one_that_has_them() {
    let lacking = |module, count, plane| PlantString {
        wiring: Wiring::Typed {
            module,
            count,
            plane,
        },
        input: Some(2),
        ..typed(0)
    };
    let plant = of(
        vec![
            lacking(None, 16, Some(SOUTH)),
            lacking(Some(MODULE), 16, None),
            lacking(Some(MODULE), 0, Some(SOUTH)),
            typed(16),
        ],
        vec![inverter(7, None)],
    );

    let found = Plan::compile(&plant).at(BERLIN, &morning());

    let alone = Plan::compile(&of(vec![typed(16)], vec![inverter(7, None)])).at(BERLIN, &morning());
    assert_eq!(found.strings, vec![0.0, 0.0, 0.0, alone.strings[0]]);
}

#[test]
fn a_string_on_no_input_or_on_no_inverter_of_the_plant_carries_no_power() {
    let on = |device, input| PlantString {
        device,
        input,
        ..typed(16)
    };
    let plant = of(
        vec![
            on(None, None),
            on(Some(7), None),
            on(None, Some(1)),
            on(Some(9), Some(1)),
        ],
        vec![inverter(7, None)],
    );

    let plan = Plan::compile(&plant);

    let found = plan.at(BERLIN, &morning());
    assert_eq!(found.strings, vec![0.0; 4]);
    assert!(found.inputs.is_empty(), "{found:?}");
    assert_eq!(
        plan.warnings(),
        (0..3)
            .map(|string| Warning::OnNoInput { string })
            .collect::<Vec<_>>()
    );
}

#[test]
fn a_string_on_an_input_its_inverter_lacks_carries_no_power() {
    let listed = PlantInverter {
        limits: InverterLimits {
            max_input_voltage: None,
            inputs: Some(vec![LIMITS]),
        },
        ..inverter(7, None)
    };
    let beyond = PlantString {
        input: Some(2),
        ..typed(16)
    };

    let plan = Plan::compile(&of(vec![beyond], vec![listed]));

    assert_eq!(plan.at(BERLIN, &morning()).strings, vec![0.0]);
    assert_eq!(plan.warnings(), [Warning::NoInput { string: 0 }]);
}

#[test]
fn an_inverter_with_an_ac_side_answers_its_ac_power_capped_at_its_rating() {
    let side = |rating| AcSide {
        rating,
        efficiency: 97.0,
    };
    let plant = of(
        vec![
            typed(16),
            PlantString {
                device: Some(8),
                ..typed(16)
            },
            PlantString {
                device: Some(9),
                ..typed(16)
            },
        ],
        vec![
            inverter(7, Some(side(6000.0))),
            inverter(8, Some(side(3000.0))),
            inverter(9, None),
        ],
    );

    let found = Plan::compile(&plant).at(BERLIN, &morning());

    let [roomy, small, untyped] = &found.inverters[..] else {
        panic!("{found:?}");
    };
    // Over 4 kW of DC: the roomy inverter converts it near its 97 %, the small one clips.
    let ac = roomy.ac.unwrap();
    assert!(
        ac > 0.95 * roomy.dc && ac < 0.98 * roomy.dc,
        "{ac} W AC of {} W DC",
        roomy.dc
    );
    assert_eq!(small.ac, Some(3000.0));
    assert_eq!(small.dc.to_bits(), roomy.dc.to_bits());
    assert_eq!(untyped.ac, None);
}
