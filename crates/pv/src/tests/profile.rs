//! A plant like the owner's under its occluders: a guard on its shaded output.

use super::fixtures::{MODULE, adr_17};
use super::rig::{Rig, RigInput, RigInverter, RigModule, RigOptimizer, RigString, estimate};
use crate::estimate::{SECONDS_PER_DAY, day_of_year};
use crate::perez::cos_incidence;
use crate::shade::{Casters, offset};
use crate::{
    Location, MpptLimits, Occluder, Place, Plane, Point, Sky, Sun, Weather, clear_weather,
    sun_position,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 00:00 UTC on 2026-06-21, 2026-03-21 and 2026-12-21.
const JUNE: i64 = 1_782_000_000;
const MARCH: i64 = 1_774_051_200;
const DECEMBER: i64 = 1_797_811_200;
const HOUR: i64 = 3600;

/// One roof face's frame in the shading frame (east, north, up).
struct FaceFrame {
    plane: Plane,
    origin: Point,
    across: Point,
    up: Point,
}

impl FaceFrame {
    const fn point(&self, u: f64, v: f64) -> Point {
        offset(offset(self.origin, self.across, u), self.up, v)
    }

    fn cell(&self, row: u32, column: u32) -> Place {
        let gap = 0.02;
        let setback = 0.3;
        let left = (MODULE.width + gap).mul_add(f64::from(column), setback);
        let bottom = (MODULE.height + gap).mul_add(f64::from(row), setback);
        Place {
            centre: self.point(left + MODULE.width / 2.0, bottom + MODULE.height / 2.0),
            landscape: false,
        }
    }
}

fn fan(corners: &[Point]) -> impl Iterator<Item = Occluder> + '_ {
    let first = corners[0];
    corners[1..]
        .windows(2)
        .map(move |pair| Occluder::Triangle([first, pair[0], pair[1]]))
}

/// Sides and flat top of an upright box over `foot` up to `top`.
fn prism(foot: [Point; 4], top: f64) -> Vec<Occluder> {
    let lid = foot.map(|[east, north, _]| [east, north, top]);
    let mut triangles = Vec::with_capacity(10);
    for i in 0..4 {
        let next = (i + 1) % 4;
        triangles.extend(fan(&[foot[i], foot[next], lid[next], lid[i]]));
    }
    triangles.extend(fan(&lid));
    triangles
}

/// The 18 m × 10 m gable house at 35° (eave 3 m): four walls and two roof faces.
fn house_occluders(pitch: f64) -> Vec<Occluder> {
    let eave = 3.0;
    let ridge = 5.0_f64.mul_add(pitch.tan(), eave);
    let faces: &[&[Point]] = &[
        &[
            [0.0, 0.0, 0.0],
            [18.0, 0.0, 0.0],
            [18.0, 0.0, eave],
            [0.0, 0.0, eave],
        ],
        &[
            [18.0, 0.0, 0.0],
            [18.0, -10.0, 0.0],
            [18.0, -10.0, eave],
            [18.0, -5.0, ridge],
            [18.0, 0.0, eave],
        ],
        &[
            [18.0, -10.0, 0.0],
            [0.0, -10.0, 0.0],
            [0.0, -10.0, eave],
            [18.0, -10.0, eave],
        ],
        &[
            [0.0, -10.0, 0.0],
            [0.0, 0.0, 0.0],
            [0.0, 0.0, eave],
            [0.0, -5.0, ridge],
            [0.0, -10.0, eave],
        ],
        &[
            [0.0, 0.0, eave],
            [18.0, 0.0, eave],
            [18.0, -5.0, ridge],
            [0.0, -5.0, ridge],
        ],
        &[
            [0.0, -10.0, eave],
            [18.0, -10.0, eave],
            [18.0, -5.0, ridge],
            [0.0, -5.0, ridge],
        ],
    ];
    faces.iter().flat_map(|c| fan(c)).collect()
}

/// The chimney on the south face and the four surrounding obstacles: neighbour box, broadleaf
/// tree, conifer and pole.
fn surrounding_occluders(south: &FaceFrame, pitch: f64) -> Vec<Occluder> {
    let mut out = prism(
        [
            [-6.0, -14.0, 0.0],
            [-1.0, -14.0, 0.0],
            [-1.0, -18.0, 0.0],
            [-6.0, -18.0, 0.0],
        ],
        7.0,
    );
    let (hu, hv) = (0.3, 0.3 / pitch.cos());
    let foot = [
        south.point(14.0 - hu, 3.0 - hv),
        south.point(14.0 + hu, 3.0 - hv),
        south.point(14.0 + hu, 3.0 + hv),
        south.point(14.0 - hu, 3.0 + hv),
    ];
    let chimney_top = foot.iter().map(|[.., z]| *z).fold(f64::MIN, f64::max) + 1.2;
    out.extend(prism(foot, chimney_top));
    out.extend([
        Occluder::Cylinder {
            base: [20.0, -14.0, 0.0],
            radius: 0.25,
            height: 6.5,
        },
        Occluder::Sphere {
            centre: [20.0, -14.0, 6.5],
            radius: 2.5,
        },
        Occluder::Cylinder {
            base: [-3.0, 3.0, 0.0],
            radius: 0.2,
            height: 2.0,
        },
        Occluder::Cone {
            base: [-3.0, 3.0, 2.0],
            radius: 2.0,
            height: 8.0,
        },
        Occluder::Cylinder {
            base: [9.0, -16.0, 0.0],
            radius: 0.1,
            height: 8.0,
        },
    ]);
    out
}

/// An 18 m × 10 m gable house at 35° with a chimney on its south face, a neighbour and a
/// broadleaf to the south, a conifer to the north-west and a pole.
fn occluders(south: &FaceFrame) -> Vec<Occluder> {
    let pitch = 35.0_f64.to_radians();
    [house_occluders(pitch), surrounding_occluders(south, pitch)].concat()
}

/// The south and north roof face frames of the gable house.
fn faces() -> (FaceFrame, FaceFrame) {
    let (sin, cos) = 35.0_f64.to_radians().sin_cos();
    let south = FaceFrame {
        plane: Plane {
            tilt: 35.0,
            azimuth: 0.0,
        },
        origin: [0.0, -10.0, 3.0],
        across: [1.0, 0.0, 0.0],
        up: [0.0, cos, sin],
    };
    let north = FaceFrame {
        plane: Plane {
            tilt: 35.0,
            azimuth: 180.0,
        },
        origin: [18.0, 0.0, 3.0],
        across: [-1.0, 0.0, 0.0],
        up: [0.0, -cos, sin],
    };
    (south, north)
}

/// Input 1: strings 0 and 1 in parallel; input 2: string 2. No optimizers, and a maximum input
/// current the strings never reach.
fn layout() -> Rig {
    plant(|_| false, 26.0)
}

/// The plant with an optimizer on each module `optimized` picks by its place along its string,
/// and each input's maximum current. South: strings 0 (16 modules) and 2 (14); north: string 1
/// (16).
fn plant(optimized: impl Fn(usize) -> bool, max_current: f64) -> Rig {
    let (south, north) = faces();
    let string = |face: &FaceFrame, columns: u32, cells: std::ops::Range<u32>| RigString {
        module: MODULE,
        optimizers: (0..cells.len())
            .filter(|&along| optimized(along))
            .map(|along| RigOptimizer {
                kind: adr_17(),
                modules: vec![along],
            })
            .collect(),
        modules: cells
            .map(|cell| RigModule {
                plane: face.plane,
                place: Some(face.cell(cell / columns, cell % columns)),
            })
            .collect(),
        loss: 2.0,
    };
    let limits = Some(MpptLimits {
        max_current,
        min_voltage: 150.0,
        max_voltage: 850.0,
        start_voltage: 180.0,
    });
    Rig {
        location: BERLIN,
        inverters: vec![RigInverter {
            inputs: vec![
                RigInput {
                    limits,
                    strings: vec![string(&south, 10, 0..16), string(&north, 8, 0..16)],
                },
                RigInput {
                    limits,
                    strings: vec![string(&south, 10, 16..30)],
                },
            ],
            ac: None,
        }],
        occluders: occluders(&south),
    }
}

fn strings(layout: &Rig) -> impl Iterator<Item = &RigString> {
    let inputs = layout.inverters.iter().flat_map(|i| &i.inputs);
    inputs.flat_map(|i| &i.strings)
}

fn sky(layout: &Rig, weather: &Weather) -> Sky {
    Sky {
        sun: sun_position(weather.unix, layout.location),
        day_of_year: day_of_year(weather.unix.div_euclid(SECONDS_PER_DAY)),
        ghi: weather.ghi,
        dni: weather.dni,
        dhi: weather.dhi,
        temperature: weather.temperature,
        wind: weather.wind,
    }
}

/// Each string's shaded substrings, among its modules that face the sun.
fn shaded(layout: &Rig, weather: &Weather) -> Vec<u32> {
    let sun = sky(layout, weather).sun;
    let casters = Casters::under(sun, &layout.occluders);
    strings(layout)
        .map(|string| {
            let facing = string
                .modules
                .iter()
                .filter(|m| cos_incidence(m.plane, sun) > 0.0);
            let places = facing.filter_map(|m| Some((m.plane, m.place?)));
            places
                .map(|(plane, place)| {
                    let shaded = casters.shaded_substrings(&string.module, plane, place);
                    u32::from(shaded)
                })
                .sum()
        })
        .collect()
}

/// Within a millionth of the model's own output before its speed-up (commit 4beb7db4), which
/// the pins below hold: they guard the scene's path through the model, which the pvlib fixtures
/// (no scene) do not reach.
fn assert_pinned(actual: f64, pinned: f64, what: &str) {
    assert!(
        (actual - pinned).abs() <= 1e-6 * pinned.abs().max(1.0),
        "{what}: {actual} != {pinned}, the model's output when it was pinned"
    );
}

/// When, each string's shaded substrings, and each input's watts.
type Pinned = (i64, [u32; 3], [f64; 2]);

#[rustfmt::skip]
const PINNED: [Pinned; 9] = [
    // Re-pinned when a substring's samples came to reach its edges (#889): a shadow on an edge
    // now shades it, so counts only rose and power only fell.
    (JUNE + 4 * HOUR, [0, 0, 0], [1_183.773_162_591_9, 113.916_610_076_6]),
    (JUNE + 6 * HOUR, [0, 0, 5], [3_807.766_098_770_9, 1_269.550_456_240_3]),
    (JUNE + 11 * HOUR, [0, 0, 0], [8_514.290_208_260_7, 5_061.729_607_186_8]),
    (JUNE + 18 * HOUR, [0, 11, 0], [1_121.330_968_396_6, 141.812_659_574_9]),
    (MARCH + 7 * HOUR, [31, 0, 15], [706.977_020_662_1, 1_044.145_606_881_4]),
    (MARCH + 14 * HOUR, [12, 0, 0], [3_165.481_724_278_4, 3_410.190_270_132_4]),
    (DECEMBER + 9 * HOUR, [7, 0, 3], [1_811.117_473_534_1, 1_596.864_559_373_7]),
    (DECEMBER + 11 * HOUR, [1, 0, 4], [3_279.426_922_977_3, 2_472.526_893_756_7]),
    (DECEMBER + 13 * HOUR, [21, 0, 9], [1_256.692_271_999_7, 1_452.311_075_245_3]),
];

#[test]
fn a_scenes_shade_reaches_each_input_through_the_day() {
    let layout = layout();

    for (unix, substrings, powers) in PINNED {
        let weather = clear_weather(unix, BERLIN);

        let estimate = estimate(&layout, &weather);

        assert_eq!(shaded(&layout, &weather), substrings, "at {unix}");
        for (input, power) in estimate.inverters[0].inputs.iter().zip(powers) {
            assert_pinned(input.power, power, &format!("power at {unix}"));
        }
    }
}

/// When, and each input's watts, volts and amperes, with an optimizer on every fourth module
/// and inputs that take 9 A.
type Capped = (i64, [[f64; 3]; 2]);

#[rustfmt::skip]
const CAPPED: [Capped; 3] = [
    // Both inputs at their 9 A.
    (JUNE + 11 * HOUR, [[6_021.901_678_933_0, 669.100_186_548_1, 9.0], [4_498.445_151_981_4, 499.827_239_109_0, 9.0]]),
    // Shade on optimized and plain modules alike, under the cap. Re-pinned when shade came to
    // take the circumsolar part of diffuse light too (ADR 17), which an optimizer reaches.
    // Re-pinned again when a shadow on a substring's edge came to shade it (#889).
    (MARCH + 7 * HOUR, [[769.762_135_846_6, 190.088_350_096_6, 4.049_496_644_4], [1_079.059_047_367_9, 301.186_625_134_7, 3.582_692_448_2]]),
    (DECEMBER + 13 * HOUR, [[1_270.367_490_090_4, 293.122_254_969_6, 4.333_916_884_7], [1_463.787_889_956_9, 363.445_369_779_6, 4.027_532_090_6]]),
];

#[test]
fn optimizers_and_a_binding_current_limit_hold_under_a_scenes_shade() {
    let layout = plant(|along| along % 4 == 1, 9.0);

    for (unix, inputs) in CAPPED {
        let estimate = estimate(&layout, &clear_weather(unix, BERLIN));

        for (input, [power, voltage, current]) in estimate.inverters[0].inputs.iter().zip(inputs) {
            assert_pinned(input.power, power, &format!("power at {unix}"));
            assert_pinned(input.voltage, voltage, &format!("voltage at {unix}"));
            assert_pinned(input.current, current, &format!("current at {unix}"));
        }
    }
}

/// The point `lift` metres out of the front of a module's centre.
fn over(on: Plane, at: Place, lift: f64) -> Point {
    let (tilt, azimuth) = (on.tilt.to_radians(), on.azimuth.to_radians());
    let normal = [
        -azimuth.sin() * tilt.sin(),
        -azimuth.cos() * tilt.sin(),
        tilt.cos(),
    ];
    let [east, north, up] = at.centre;
    [
        lift.mul_add(normal[0], east),
        lift.mul_add(normal[1], north),
        lift.mul_add(normal[2], up),
    ]
}

/// Things lying on modules, a few centimetres over their planes: a pebble, a ball half sunk
/// into the roof and a leaf.
fn litter(placed: &[(Plane, Place)]) -> Vec<Occluder> {
    let [(pebbled, pebble), (sunk, ball), (leafy, leaf)] = [placed[0], placed[2], placed[4]];
    let [east, north, up] = over(leafy, leaf, 0.02);
    vec![
        Occluder::Sphere {
            centre: over(pebbled, pebble, 0.01),
            radius: 0.02,
        },
        Occluder::Sphere {
            centre: over(sunk, ball, -0.01),
            radius: 0.05,
        },
        Occluder::Triangle([
            [east, north, up],
            [east + 0.1, north, up],
            [east, north + 0.1, up],
        ]),
    ]
}

#[test]
fn ruling_casters_out_never_changes_what_is_shaded() {
    let layout = layout();
    let modules: Vec<_> = strings(&layout).flat_map(|s| &s.modules).collect();
    // Every third module, as laid and turned, and one hung on the south wall.
    let roof = modules
        .iter()
        .step_by(3)
        .filter_map(|m| Some((m.plane, m.place?)));
    let wall = Plane {
        tilt: 90.0,
        azimuth: 0.0,
    };
    let hung = Place {
        centre: [9.0, -10.05, 1.5],
        landscape: false,
    };
    let placed: Vec<(Plane, Place)> = roof
        .flat_map(|(plane, place)| {
            let turned = Place {
                landscape: true,
                ..place
            };
            [(plane, place), (plane, turned)]
        })
        .chain([(wall, hung)])
        .collect();
    let occluders = [layout.occluders.clone(), litter(&placed)].concat();
    let mut shaded = 0;
    let mut lit = 0;

    // Down to a sun grazing the horizon, all around the compass.
    for zenith in [10.0, 35.0, 60.0, 75.0, 85.0, 89.0, 89.9, 89.999] {
        for step in 0..24 {
            let sun = Sun {
                zenith,
                azimuth: 15.0f64.mul_add(f64::from(step), -180.0),
            };
            let casters = Casters::under(sun, &occluders);
            for &(plane, place) in &placed {
                let ruled_out = casters.shaded_substrings(&MODULE, plane, place);

                let exhaustive = casters.shaded_exhaustively(&MODULE, plane, place);

                assert_eq!(ruled_out, exhaustive, "{sun:?} on {place:?}");
                shaded += u32::from(exhaustive > 0);
                lit += u32::from(exhaustive == 0);
            }
        }
    }
    // Both happen often, so the sweep compares shade with shade.
    assert!(shaded > 500 && lit > 500, "{shaded} shaded, {lit} lit");
}
