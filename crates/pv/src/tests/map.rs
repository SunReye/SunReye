//! Irradiance maps (ADR 37): finding the points a caster's shadow may fall on must leave every
//! point's irradiation as testing it against every caster does, to the bit.

use crate::map::irradiance_maps_exhaustively;
use crate::shade::{normal, offset};
use crate::{
    Location, MapPlane, MapSky, Occluder, Plane, Point, Weather, clear_weather, irradiance_maps,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;

/// `columns` by `rows` points 0.5 m apart on `plane` from `corner`, lifted 2 cm off it.
fn grid(plane: Plane, corner: Point, [columns, rows]: [u32; 2]) -> MapPlane {
    let (tilt, azimuth) = (plane.tilt.to_radians(), plane.azimuth.to_radians());
    let across = [azimuth.cos(), -azimuth.sin(), 0.0];
    let up = [
        azimuth.sin() * tilt.cos(),
        azimuth.cos() * tilt.cos(),
        tilt.sin(),
    ];
    let lifted = offset(corner, normal(plane), 0.02);
    let points = (0..rows)
        .flat_map(|row| (0..columns).map(move |column| (column, row)))
        .map(|(column, row)| {
            let along = offset(lifted, across, f64::from(column).mul_add(0.5, 0.25));
            offset(along, up, f64::from(row).mul_add(0.5, 0.25))
        })
        .collect();
    MapPlane { plane, points }
}

/// An upright box from `[x, y]` to `[x + side, y + side]`, `low` to `high` up, as triangles.
fn block([x, y]: [f64; 2], side: f64, [low, high]: [f64; 2]) -> Vec<Occluder> {
    let corners = [[x, y], [x + side, y], [x + side, y + side], [x, y + side]];
    let sides =
        corners
            .iter()
            .zip(corners.iter().cycle().skip(1))
            .flat_map(|(&[ax, ay], &[bx, by])| {
                [
                    Occluder::Triangle([[ax, ay, low], [bx, by, low], [bx, by, high]]),
                    Occluder::Triangle([[ax, ay, low], [bx, by, high], [ax, ay, high]]),
                ]
            });
    let top = [
        Occluder::Triangle([
            [x, y, high],
            [x + side, y, high],
            [x + side, y + side, high],
        ]),
        Occluder::Triangle([
            [x, y, high],
            [x + side, y + side, high],
            [x, y + side, high],
        ]),
    ];
    sides.chain(top).collect()
}

/// A 35° roof facing south-south-west from the origin, a facade facing east and a level roof.
fn planes() -> [MapPlane; 3] {
    let roof = Plane {
        tilt: 35.0,
        azimuth: 10.0,
    };
    [
        grid(roof, [0.0, 0.0, 3.0], [10, 8]),
        grid(
            Plane {
                tilt: 90.0,
                azimuth: -90.0,
            },
            [8.0, -3.0, 0.5],
            [8, 6],
        ),
        grid(
            Plane {
                tilt: 0.0,
                azimuth: 0.0,
            },
            [-6.0, -6.0, 3.0],
            [8, 8],
        ),
    ]
}

/// A chimney on the roof, a wall crossing it, a crown, a pole before the facade and a conifer.
fn occluders() -> Vec<Occluder> {
    let mut occluders = block([2.0, 1.5], 0.6, [3.0, 6.5]);
    occluders.push(Occluder::Triangle([
        [-1.0, 3.0, 0.0],
        [1.5, 3.0, 0.0],
        [1.5, 3.0, 7.0],
    ]));
    occluders.extend([
        Occluder::Sphere {
            centre: [3.0, -6.0, 6.0],
            radius: 2.0,
        },
        Occluder::Cylinder {
            base: [10.0, -1.0, 0.0],
            radius: 0.3,
            height: 8.0,
        },
        Occluder::Cone {
            base: [-3.0, -9.0, 0.0],
            radius: 1.5,
            height: 9.0,
        },
    ]);
    occluders
}

#[test]
fn a_maps_points_found_by_shadow_read_as_tested_against_every_caster() {
    let (planes, occluders) = (planes(), occluders());
    let weather: Vec<Weather> = (0..1252)
        .map(|at| clear_weather(NEW_YEAR + at * 7 * 3600, BERLIN))
        .collect();
    let sky = MapSky {
        location: BERLIN,
        weather: &weather,
        step: 7 * 3600,
        horizon: None,
    };

    let found = irradiance_maps(&sky, &occluders, &planes);
    let tested = irradiance_maps_exhaustively(&sky, &occluders, &planes);

    for (plane, (found, tested)) in found.iter().zip(&tested).enumerate() {
        let bits = |values: &[f64]| values.iter().map(|v| v.to_bits()).collect::<Vec<_>>();
        assert_eq!(bits(found), bits(tested), "plane {plane}");
        // Each plane has points in shade and points in the open.
        let (low, high) = found.iter().fold((f64::MAX, 0.0_f64), |(low, high), &v| {
            (low.min(v), high.max(v))
        });
        assert!(low < 0.9 * high, "plane {plane}: {low} to {high}");
    }
}
