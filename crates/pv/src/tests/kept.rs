//! What a plan keeps between years' runs (ADR 37, #998): a unit's year is kept only while all it
//! reads is alike, the casters a step traces its modules against at the sun itself included,
//! which no node of the shading table may see.

use super::fixtures::MODULE;
use crate::shade::normal;
use crate::{
    InverterLimits, Location, Occluder, Place, Plan, Plane, Plant, PlantInverter, PlantModule,
    PlantRun, PlantString, Point, Sun, Weather, Wiring, clear_weather, sun_position,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.405,
};
/// 00:00 UTC on 2026-06-21.
const JUNE_21: i64 = 1_782_000_000;
const QUARTER: i64 = 900;
const FLAT: Plane = Plane {
    tilt: 0.0,
    azimuth: 0.0,
};
/// The module's middle: its middle substring's middle sample point.
const MIDDLE: Point = [0.0, 0.0, 1.0];

/// One flat module at `MIDDLE` on input 1 of inverter 7, a pole east of it and `more`.
fn plant(more: Option<Occluder>) -> Plant {
    let pole = Occluder::Cylinder {
        base: [3.0, 0.5, 0.0],
        radius: 0.2,
        height: 4.0,
    };
    Plant {
        occluders: std::iter::once(pole).chain(more).collect(),
        optimizers: Vec::new(),
        modules: vec![PlantModule {
            kind: MODULE,
            plane: FLAT,
            place: Some(Place {
                centre: MIDDLE,
                landscape: false,
            }),
        }],
        strings: vec![PlantString {
            wiring: Wiring::Placed(vec![0]),
            loss: 0.0,
            device: Some(7),
            input: Some(1),
        }],
        inverters: vec![PlantInverter {
            device: 7,
            limits: InverterLimits {
                max_input_voltage: None,
                inputs: None,
            },
            ac: None,
        }],
        micro_inverters: Vec::new(),
        ac_circuits: Vec::new(),
    }
}

fn june() -> Vec<Weather> {
    (0..96)
        .map(|q| clear_weather(JUNE_21 + q * QUARTER, BERLIN))
        .collect()
}

/// A ball of 2 mm 20 m from the module's middle toward `sun`: it takes that sample point's beam
/// under that sun, and misses every ray toward a node of the table.
fn speck(sun: Sun) -> Occluder {
    let [x, y, z] = normal(Plane {
        tilt: sun.zenith,
        azimuth: sun.azimuth,
    });
    let [mx, my, mz] = MIDDLE;
    Occluder::Sphere {
        centre: [mx + 20.0 * x, my + 20.0 * y, mz + 20.0 * z],
        radius: 0.002,
    }
}

#[test]
fn a_caster_no_node_sees_still_reruns_a_unit_traced_at_the_sun_against_it() {
    let weather = june();
    let mut plan = Plan::compile(&plant(None));
    let run = PlantRun::default();
    let before = plan.year(BERLIN, &run, &weather, QUARTER);
    let cells = plan.table().cells().to_vec();
    // A lit sample whose sun the pole's shadow edge crosses the module between nodes at.
    let traced = weather
        .iter()
        .filter(|sample| sample.ghi > 0.0)
        .map(|sample| sun_position(sample.unix, BERLIN))
        .find(|&sun| plan.table().traces(plan.nodes(), 0, sun))
        .expect("the pole's edge crosses the module at a sample");
    let moved = plant(Some(speck(traced)));

    plan = plan.recompile(&moved);
    let kept = plan.year(BERLIN, &run, &weather, QUARTER);

    let fresh = Plan::compile(&moved).year(BERLIN, &run, &weather, QUARTER);
    assert_eq!(
        plan.table().cells(),
        cells,
        "no node of the table sees the speck"
    );
    assert_ne!(
        fresh.strings, before.strings,
        "the speck takes a beam at the sun"
    );
    assert_eq!(kept.strings, fresh.strings);
    assert_eq!(kept.inverters, fresh.inverters);
    assert_eq!(kept.modules, fresh.modules);
}
