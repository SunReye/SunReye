//! What a plant's scene takes of its strings' light (ADR 17), read off its compiled plan: each
//! substring's beam shade under a sun, and its view of the sky over the shading table.

use super::fixtures::MODULE;
use crate::{
    InverterLimits, ModuleType, Occluder, Place, Plan, Plane, Plant, PlantInverter, PlantModule,
    PlantString, Point, ShadingTable, Sun, Wiring,
};

const FLAT: Plane = Plane {
    tilt: 0.0,
    azimuth: 0.0,
};
const ZENITH: Sun = Sun {
    zenith: 0.0,
    azimuth: 0.0,
};

/// A module so small its sample points stand where its centre does.
const POINT: ModuleType = ModuleType {
    width: 0.01,
    height: 0.01,
    bypass_diodes: 1,
    ..MODULE
};

/// A level rectangle `height` up, from `west` to `east` and 2 m north to south about the origin.
fn lid(west: f64, east: f64, height: f64) -> [Occluder; 2] {
    let at = |x: f64, y: f64| -> Point { [x, y, height] };
    [
        Occluder::Triangle([at(west, -1.0), at(east, -1.0), at(east, 1.0)]),
        Occluder::Triangle([at(west, -1.0), at(east, 1.0), at(west, 1.0)]),
    ]
}

/// A flat portrait module of `kind` at each of `centres`, each its own string: on input 1 of
/// inverter 7 where `wired` says so, else on none.
fn plant(kind: ModuleType, centres: &[(Point, bool)], occluders: Vec<Occluder>) -> Plant {
    Plant {
        occluders,
        optimizers: Vec::new(),
        modules: centres
            .iter()
            .map(|&(centre, _)| PlantModule {
                kind,
                plane: FLAT,
                place: Some(Place {
                    centre,
                    landscape: false,
                }),
            })
            .collect(),
        strings: centres
            .iter()
            .enumerate()
            .map(|(at, &(_, wired))| PlantString {
                wiring: Wiring::Placed(vec![at]),
                loss: 0.0,
                device: wired.then_some(7),
                input: wired.then_some(1),
            })
            .collect(),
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

#[test]
fn a_plan_reads_each_strings_substrings_beam_shade_under_a_sun() {
    // A lid over the west third of the first module, whose three substrings lie side by side
    // from west to east; the second stands 10 m east of it, the third is on no input.
    let third = MODULE.width / 3.0;
    let west = -MODULE.width / 2.0;
    let centres = [
        ([0.0, 0.0, 0.0], true),
        ([10.0, 0.0, 0.0], true),
        ([0.0, 0.0, 0.0], false),
    ];
    let plan = Plan::compile(&plant(
        MODULE,
        &centres,
        lid(west - 0.1, west + third, 1.0).into(),
    ));

    let shade = plan.beam_shade(ZENITH);

    assert_eq!(shade, vec![vec![1.0, 0.0, 0.0], vec![0.0; 3], vec![]]);
}

#[test]
fn a_plan_reads_each_strings_substrings_sky_views_over_its_table() {
    // A point 2 m beside a long wall 1 m tall sees (1 + cos atan ½) / 2 of the sky.
    let wall = [
        Occluder::Triangle([[2.0, -300.0, 0.0], [2.0, 300.0, 0.0], [2.0, 300.0, 1.0]]),
        Occluder::Triangle([[2.0, -300.0, 0.0], [2.0, 300.0, 1.0], [2.0, -300.0, 1.0]]),
    ];
    let centres = [([0.0, 0.0, 0.0], true), ([0.0, 0.0, 0.0], false)];
    let plan = Plan::compile(&plant(POINT, &centres, wall.into()));

    let views = plan.sky_views(&mut ShadingTable::default(), None);

    let [wired, unwired] = &views[..] else {
        panic!("{views:?}");
    };
    let [view] = wired[..] else {
        panic!("{views:?}");
    };
    assert!((view - 0.947_213_595_499_957_9).abs() <= 0.002, "{view}");
    assert!(unwired.is_empty(), "{views:?}");
}

#[test]
fn a_plan_traces_a_table_once_until_what_shading_reads_changes() {
    let centres = [([0.0, 0.0, 0.0], true)];
    let under = |height| Plan::compile(&plant(MODULE, &centres, lid(-1.0, 1.0, height).into()));
    let mut table = ShadingTable::default();

    assert!(under(1.0).trace(&mut table));
    assert!(!under(1.0).trace(&mut table));
    assert!(under(2.0).trace(&mut table));
}
