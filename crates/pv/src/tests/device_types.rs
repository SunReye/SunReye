//! Inverter, battery, optimizer and micro-inverter types (ADRs 27, 34): datasheet values, refused when
//! unphysical.

use serde_json::json;

use crate::{
    BatteryType, Conversion, InverterType, MicroInput, MicroInverterType, MpptInput, MpptLimits,
    OptimizerInputs, OptimizerType,
};

/// A field's pointer and how to put a bad value in it.
type Spoil<T> = (&'static str, fn(&mut T));

/// A two-input 10 kW inverter, made up where the ticket is silent.
fn inverter() -> InverterType {
    InverterType {
        maker: "Maker".into(),
        model: "X10".into(),
        maker_country: Some("DE".into()),
        made_in: None,
        max_input_voltage: 1000.0,
        ac_rating: 10_000.0,
        efficiency: 97.5,
        inputs: vec![
            MpptInput {
                max_current: 16.0,
                min_voltage: 160.0,
                max_voltage: 950.0,
                start_voltage: 180.0,
            };
            2
        ],
    }
}

fn battery() -> BatteryType {
    BatteryType {
        maker: "Maker".into(),
        model: "B10".into(),
        maker_country: None,
        made_in: Some("CN".into()),
        usable_capacity: 9_600.0,
        charge_power: 5_000.0,
        discharge_power: 6_000.0,
        round_trip_efficiency: 95.0,
    }
}

#[test]
fn a_datasheets_inverter_type_is_physical() {
    assert_eq!(inverter().unphysical(), None);
}

#[test]
fn an_inverter_types_limits_are_its_inputs_in_order() {
    let mut inverter = inverter();
    inverter.inputs[1].max_current = 32.0;

    let limits = inverter.limits();

    assert_eq!(
        limits,
        vec![
            MpptLimits {
                max_current: 16.0,
                min_voltage: 160.0,
                max_voltage: 950.0,
                start_voltage: 180.0,
            },
            MpptLimits {
                max_current: 32.0,
                min_voltage: 160.0,
                max_voltage: 950.0,
                start_voltage: 180.0,
            },
        ]
    );
}

#[test]
fn an_unphysical_inverter_type_names_its_first_bad_value() {
    let cases: [Spoil<InverterType>; 11] = [
        ("maker", |t| t.maker.clear()),
        ("model", |t| t.model = " ".into()),
        ("makerCountry", |t| t.maker_country = Some("Germany".into())),
        ("madeIn", |t| t.made_in = Some("de".into())),
        ("maxInputVoltage", |t| t.max_input_voltage = f64::NAN),
        ("acRating", |t| t.ac_rating = 0.0),
        ("efficiency", |t| t.efficiency = 100.5),
        ("inputs", |t| t.inputs.clear()),
        ("inputs/1/maxCurrent", |t| t.inputs[1].max_current = -1.0),
        ("inputs/0/minVoltage", |t| t.inputs[0].min_voltage = 960.0),
        ("inputs/1/maxVoltage", |t| t.inputs[1].max_voltage = 1100.0),
    ];
    for (field, spoil) in cases {
        let mut inverter = inverter();
        spoil(&mut inverter);

        assert_eq!(inverter.unphysical().as_deref(), Some(field));
    }
}

#[test]
fn a_start_voltage_above_the_window_is_unphysical() {
    let mut inverter = inverter();
    inverter.inputs[0].start_voltage = 951.0;

    assert_eq!(
        inverter.unphysical().as_deref(),
        Some("inputs/0/startVoltage")
    );
}

#[test]
fn a_datasheets_battery_type_is_physical() {
    assert_eq!(battery().unphysical(), None);
}

#[test]
fn an_unphysical_battery_type_names_its_first_bad_value() {
    let cases: [Spoil<BatteryType>; 6] = [
        ("maker", |t| t.maker.clear()),
        ("madeIn", |t| t.made_in = Some("CHN".into())),
        ("usableCapacity", |t| t.usable_capacity = 0.0),
        ("chargePower", |t| t.charge_power = f64::INFINITY),
        ("dischargePower", |t| t.discharge_power = -5.0),
        ("roundTripEfficiency", |t| t.round_trip_efficiency = 0.0),
    ];
    for (field, spoil) in cases {
        let mut battery = battery();
        spoil(&mut battery);

        assert_eq!(battery.unphysical().as_deref(), Some(field));
    }
}

/// A field a later schema adds is refused, not dropped: an older core must not misread a newer
/// plan (ADR 25).
#[test]
fn a_type_with_a_field_this_schema_does_not_know_is_refused() {
    let mut input = serde_json::to_value(inverter()).unwrap();
    input["inputs"][0]["batteryVoltage"] = 48.into();
    let mut inverter = serde_json::to_value(inverter()).unwrap();
    inverter["phases"] = 3.into();
    let mut battery = serde_json::to_value(battery()).unwrap();
    battery["cycles"] = 6000.into();

    assert!(serde_json::from_value::<InverterType>(inverter).is_err());
    assert!(serde_json::from_value::<InverterType>(input).is_err());
    assert!(serde_json::from_value::<BatteryType>(battery).is_err());
}

#[test]
fn a_type_reads_back_as_written_and_leaves_an_unknown_origin_out() {
    let json = serde_json::to_value(inverter()).unwrap();

    assert_eq!(json.get("madeIn"), None);
    assert_eq!(json["makerCountry"], "DE");
    assert_eq!(
        serde_json::from_value::<InverterType>(json).unwrap(),
        inverter()
    );
    let json = serde_json::to_value(battery()).unwrap();
    assert_eq!(
        serde_json::from_value::<BatteryType>(json).unwrap(),
        battery()
    );
}

/// A two-module optimizer with its inputs in series, made up where the ticket is silent.
fn optimizer() -> OptimizerType {
    OptimizerType {
        maker: "Maker".into(),
        model: "P2".into(),
        maker_country: Some("IL".into()),
        made_in: None,
        modules_served: 2,
        max_input_voltage: 125.0,
        max_input_current: 14.5,
        max_input_power: 900.0,
        max_output_voltage: 80.0,
        max_output_current: 15.0,
        conversion: Conversion::BuckAndBoost,
        inputs: OptimizerInputs::Series,
        efficiency: 98.8,
    }
}

#[test]
fn a_datasheets_optimizer_type_is_physical_and_reads_back_as_written() {
    let json = serde_json::to_value(optimizer()).unwrap();

    assert_eq!(optimizer().unphysical(), None);
    assert_eq!(
        json,
        json!({
            "maker": "Maker", "model": "P2", "makerCountry": "IL", "modulesServed": 2,
            "maxInputVoltage": 125.0, "maxInputCurrent": 14.5, "maxInputPower": 900.0,
            "maxOutputVoltage": 80.0, "maxOutputCurrent": 15.0, "conversion": "buckAndBoost",
            "inputs": "series", "efficiency": 98.8
        })
    );
    assert_eq!(
        serde_json::from_value::<OptimizerType>(json).unwrap(),
        optimizer()
    );
}

#[test]
fn an_unphysical_optimizer_type_names_its_first_bad_value() {
    let cases: [Spoil<OptimizerType>; 10] = [
        ("model", |t| t.model.clear()),
        ("makerCountry", |t| t.maker_country = Some("ISR".into())),
        ("modulesServed", |t| t.modules_served = 3),
        ("modulesServed", |t| t.modules_served = 0),
        ("maxInputVoltage", |t| t.max_input_voltage = 0.0),
        ("maxInputCurrent", |t| t.max_input_current = f64::NAN),
        ("maxInputPower", |t| t.max_input_power = -1.0),
        ("maxOutputVoltage", |t| t.max_output_voltage = f64::INFINITY),
        ("maxOutputCurrent", |t| t.max_output_current = 0.0),
        ("efficiency", |t| t.efficiency = 101.0),
    ];
    for (field, spoil) in cases {
        let mut optimizer = optimizer();
        spoil(&mut optimizer);

        assert_eq!(optimizer.unphysical().as_deref(), Some(field));
    }
}

#[test]
fn an_optimizer_type_with_a_field_this_schema_does_not_know_is_refused() {
    let mut optimizer = serde_json::to_value(optimizer()).unwrap();
    optimizer["rapidShutdown"] = true.into();

    assert!(serde_json::from_value::<OptimizerType>(optimizer).is_err());
}

/// A two-input micro-inverter, made up where the ticket is silent.
fn micro() -> MicroInverterType {
    MicroInverterType {
        maker: "Maker".into(),
        model: "M2".into(),
        maker_country: Some("US".into()),
        made_in: None,
        modules_served: 2,
        inputs: vec![
            MicroInput {
                mppt_min_voltage: 16.0,
                mppt_max_voltage: 60.0,
                start_voltage: 22.0,
                max_voltage: 65.0,
                max_current: 13.0,
            };
            2
        ],
        tracking: OptimizerInputs::Tracked,
        ac_rating: 800.0,
        efficiency: 96.5,
        max_on_circuit: 5,
    }
}

#[test]
fn a_datasheets_micro_inverter_type_is_physical_and_reads_back_as_written() {
    let json = serde_json::to_value(micro()).unwrap();
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 13.0
    });

    assert_eq!(micro().unphysical(), None);
    assert_eq!(
        json,
        json!({
            "maker": "Maker", "model": "M2", "makerCountry": "US", "modulesServed": 2,
            "inputs": [input, input], "tracking": "tracked", "acRating": 800.0, "efficiency": 96.5, "maxOnCircuit": 5
        })
    );
    assert_eq!(
        serde_json::from_value::<MicroInverterType>(json).unwrap(),
        micro()
    );
}

#[test]
fn an_unphysical_micro_inverter_type_names_its_first_bad_value() {
    let cases: [Spoil<MicroInverterType>; 14] = [
        ("model", |t| t.model.clear()),
        ("makerCountry", |t| t.maker_country = Some("USA".into())),
        ("modulesServed", |t| t.modules_served = 3),
        ("inputs", |t| t.inputs.truncate(1)),
        ("acRating", |t| t.ac_rating = 0.0),
        ("efficiency", |t| t.efficiency = 101.0),
        ("maxOnCircuit", |t| t.max_on_circuit = 0),
        ("inputs/1/maxCurrent", |t| t.inputs[1].max_current = 0.0),
        ("inputs/0/mpptMinVoltage", |t| {
            t.inputs[0].mppt_min_voltage = 60.0;
        }),
        ("inputs/0/mpptMaxVoltage", |t| {
            t.inputs[0].mppt_max_voltage = 70.0;
        }),
        ("inputs/0/startVoltage", |t| {
            t.inputs[0].start_voltage = 66.0;
        }),
        ("inputs/0/maxVoltage", |t| {
            t.inputs[0].max_voltage = f64::NAN;
        }),
        ("inputs/1/startVoltage", |t| {
            t.inputs[1].start_voltage = -1.0;
        }),
        ("inputs/1/mpptMaxVoltage", |t| {
            t.inputs[1].mppt_max_voltage = f64::INFINITY;
        }),
    ];
    for (field, spoil) in cases {
        let mut micro = micro();
        spoil(&mut micro);

        assert_eq!(micro.unphysical().as_deref(), Some(field));
    }
}

#[test]
fn a_micro_inverter_type_with_a_field_this_schema_does_not_know_is_refused() {
    let mut micro = serde_json::to_value(micro()).unwrap();
    micro["rapidShutdown"] = true.into();

    assert!(serde_json::from_value::<MicroInverterType>(micro).is_err());
}
