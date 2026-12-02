//! The scene's silhouette seen from a module or a point (ADR 37, #1002): at every node of the
//! shading table's sky grid, how much of the place the casters shade.

use super::fixtures::MODULE;
use super::rig::{Rig, RigInput, RigInverter, RigModule, RigString, plan};
use crate::perez::cos_incidence;
use crate::shade::WHOLE;
use crate::shading::{AZIMUTHS, ELEVATIONS, STEP, sun_at};
use crate::silhouette::{BEHIND, Seat, silhouette};
use crate::{Location, Occluder, Place, Plane};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};

/// A wall along x at `y`, 40 m long and `height` tall, in the frame east, north, up.
fn wall(y: f64, height: f64) -> [Occluder; 2] {
    [
        Occluder::Triangle([[-20.0, y, 0.0], [20.0, y, 0.0], [20.0, y, height]]),
        Occluder::Triangle([[-20.0, y, 0.0], [20.0, y, height], [-20.0, y, height]]),
    ]
}

/// The node of the grid at `elevation` and `azimuth`, which are on its steps.
fn node(elevation: u16, azimuth: i16) -> usize {
    let up = usize::from(elevation / STEP);
    let round = usize::try_from((azimuth + 180) / i16::try_from(STEP).unwrap()).unwrap();
    up * AZIMUTHS + round
}

#[test]
fn a_points_silhouette_is_the_wall_it_stands_behind() {
    // 4 m north of a wall 8 m tall: its top stands at atan(8 / 4) = 63.4° over the south.
    let plane = Plane {
        tilt: 0.0,
        azimuth: 0.0,
    };
    let seen = silhouette(
        &wall(-4.0, 8.0),
        Seat::Point {
            plane,
            point: [0.0, 0.0, 0.01],
        },
    );

    assert_eq!(seen.len(), ELEVATIONS * AZIMUTHS);
    assert_eq!(seen[node(60, 0)], 100, "the wall closes the south sky");
    assert_eq!(seen[node(66, 0)], 0, "and not above it");
    assert_eq!(seen[node(40, 90)], 0, "nor the west");
    assert_eq!(
        seen[node(40, 180)],
        0,
        "nor the north, the wall behind the sun"
    );
}

#[test]
fn a_silhouette_is_all_free_without_a_caster_and_behind_where_the_sun_is_behind_the_plane() {
    // A plane facing south at 35°: the north sky at low elevation is behind it.
    let plane = Plane {
        tilt: 35.0,
        azimuth: 0.0,
    };
    let seen = silhouette(
        &[],
        Seat::Point {
            plane,
            point: [0.0, 0.0, 3.0],
        },
    );

    for (at, &share) in seen.iter().enumerate() {
        let facing = cos_incidence(plane, sun_at(at)) > 0.0;

        assert_eq!(share, if facing { 0 } else { BEHIND }, "node {at}");
    }
    assert_eq!(seen[node(10, 180)], BEHIND);
    assert_eq!(seen[node(60, 0)], 0);
}

/// A module facing south at 35° at 5 m north of a wall, with a pole beside it.
fn rig() -> Rig {
    let mut occluders = wall(-3.0, 6.0).to_vec();
    occluders.push(Occluder::Cylinder {
        base: [4.0, 6.0, 0.0],
        radius: 0.3,
        height: 9.0,
    });

    Rig {
        location: BERLIN,
        inverters: vec![RigInverter {
            inputs: vec![RigInput {
                limits: None,
                strings: vec![RigString {
                    module: MODULE,
                    optimizers: vec![],
                    modules: vec![RigModule {
                        plane: Plane {
                            tilt: 35.0,
                            azimuth: 0.0,
                        },
                        place: Some(Place {
                            centre: [0.0, 0.0, 2.0],
                            landscape: false,
                        }),
                    }],
                    loss: 2.0,
                }],
            }],
            ac: None,
        }],
        occluders,
    }
}

#[test]
fn a_modules_silhouette_is_its_column_of_the_shading_table() {
    let layout = rig();
    let mut kept = plan(&layout);
    kept.trace();
    let plant = layout.plant();
    let module = &plant.modules[0];
    let seen = silhouette(
        &plant.occluders,
        Seat::Module {
            kind: &module.kind,
            plane: module.plane,
            place: module.place.unwrap(),
        },
    );

    let table = kept.table();
    let width = usize::from(MODULE.bypass_diodes);
    let cells = table.cells();
    let mut shaded = 0;
    let mut partly = 0;

    for (at, &share) in seen.iter().enumerate() {
        if cos_incidence(module.plane, sun_at(at)) <= 0.0 {
            assert_eq!(share, BEHIND, "node {at}");
            continue;
        }
        // The share of the module's substrings in shade, as the table has them.
        let covered: u32 = cells[at * width..(at + 1) * width]
            .iter()
            .map(|&c| u32::from(c))
            .sum();
        let expected = (100.0 * f64::from(covered)
            / f64::from(u32::from(WHOLE) * u32::from(MODULE.bypass_diodes)))
        .round();

        assert_eq!(f64::from(share), expected, "node {at}");
        shaded += usize::from(share > 0);
        partly += usize::from(share > 0 && share < 100);
    }
    assert!(
        shaded > 100,
        "the scene shades the module at {shaded} nodes"
    );
    assert!(partly > 0, "and an edge of a shadow crosses it");
}
