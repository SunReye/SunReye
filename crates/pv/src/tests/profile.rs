//! A plant like the owner's under its occluders: a guard on its shaded output, and the model's
//! cost by stage (`docs/pv-model.md`) and a year's run's, printed by
//! `cargo test -p sunreye-pv --release profile:: -- --ignored --nocapture`.

use std::hint::black_box;
use std::time::Instant;

use super::fixtures::{MODULE, adr_17};
use crate::diode::fit;
use crate::estimate::{SECONDS_PER_DAY, day_of_year};
use crate::module::{Open, Rays, Shade};
use crate::perez::cos_incidence;
use crate::plan::{Nodes, Tallies};
use crate::shade::{Casters, offset};
use crate::{
    Horizon, Input, Inverter, Layout, Location, Module, ModuleOptimizer, MpptLimits, Occluder,
    Place, Plane, Point, PvString, ShadingTable, Sky, SkyViews, Sun, Weather, clear_weather,
    estimate, estimate_with, input_output, plane_irradiance, sun_position, year, year_with,
};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;
/// 00:00 UTC on 2026-06-21, 2026-03-21 and 2026-12-21.
const JUNE: i64 = 1_782_000_000;
const MARCH: i64 = 1_774_051_200;
const DECEMBER: i64 = 1_797_811_200;
const QUARTER: i64 = 900;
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
fn layout() -> Layout {
    plant(|_| false, 26.0)
}

/// The plant with an optimizer on each module `optimized` picks by its place along its string,
/// and each input's maximum current. South: strings 0 (16 modules) and 2 (14); north: string 1
/// (16).
fn plant(optimized: impl Fn(usize) -> bool, max_current: f64) -> Layout {
    let (south, north) = faces();
    let string = |face: &FaceFrame, columns: u32, cells: std::ops::Range<u32>| PvString {
        module: MODULE,
        optimizers: (0..cells.len())
            .filter(|&along| optimized(along))
            .map(|along| ModuleOptimizer {
                kind: adr_17(),
                modules: vec![along],
            })
            .collect(),
        modules: cells
            .map(|cell| Module {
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
    Layout {
        location: BERLIN,
        inverters: vec![Inverter {
            inputs: vec![
                Input {
                    limits,
                    strings: vec![string(&south, 10, 0..16), string(&north, 8, 0..16)],
                },
                Input {
                    limits,
                    strings: vec![string(&south, 10, 16..30)],
                },
            ],
            ac: None,
        }],
        occluders: occluders(&south),
    }
}

fn strings(layout: &Layout) -> impl Iterator<Item = &PvString> {
    let inputs = layout.inverters.iter().flat_map(|i| &i.inputs);
    inputs.flat_map(|i| &i.strings)
}

fn sky(layout: &Layout, weather: &Weather) -> Sky {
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
fn shaded(layout: &Layout, weather: &Weather) -> Vec<u32> {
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

/// The best of five runs, in milliseconds.
fn time(run: impl Fn()) -> f64 {
    let once = || {
        let start = Instant::now();
        run();
        start.elapsed().as_secs_f64() * 1e3
    };
    (0..5).map(|_| once()).fold(f64::MAX, f64::min)
}

/// The beam shade traced past `casters` under an open sky.
const fn traced(casters: &Casters) -> Rays<'_> {
    Rays {
        shade: Shade::Traced(casters),
        open: Open::SKY,
    }
}

/// Milliseconds each stage takes over a day's `weather`.
fn stages(layout: &Layout, weather: &[Weather]) -> [(&'static str, f64); 7] {
    let skies: Vec<Sky> = weather.iter().map(|w| sky(layout, w)).collect();
    let each = |run: &dyn Fn(&Sky)| time(|| skies.iter().for_each(run));
    let sun = time(|| {
        for w in weather {
            black_box(sun_position(w.unix, layout.location));
        }
    });
    let transposition = each(&|sky| {
        for module in strings(layout).flat_map(|s| &s.modules) {
            black_box(plane_irradiance(module.plane, sky));
        }
    });
    let shade = time(|| {
        for w in weather.iter().filter(|w| w.dni > 0.0) {
            black_box(shaded(layout, w));
        }
    });
    let fitting = each(&|_| {
        for string in strings(layout) {
            black_box(fit(&string.module));
        }
    });
    let plan = Nodes::of(layout);
    let curves = each(&|sky| {
        let casters = Casters::under(sky.sun, &layout.occluders);
        black_box(plan.curves(sky, traced(&casters)));
    });
    let operating = each(&|sky| {
        for input in layout.inverters.iter().flat_map(|i| &i.inputs) {
            black_box(input_output(input, sky, &layout.occluders));
        }
    });
    let whole = time(|| {
        for w in weather {
            black_box(estimate(layout, w));
        }
    });
    [
        ("sun position", sun),
        ("transposition", transposition),
        ("shade", shade),
        ("datasheet fit", fitting),
        (
            "rest of the curves",
            curves - transposition - shade - fitting,
        ),
        ("operating point", operating - curves),
        ("estimate", whole),
    ]
}

#[test]
#[ignore = "a profile, read by a person"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn cost_by_stage() {
    let layout = layout();
    for (day, start) in [("June", JUNE), ("March", MARCH), ("December", DECEMBER)] {
        let weather: Vec<Weather> = (0..96)
            .map(|k| clear_weather(start + QUARTER * k, BERLIN))
            .collect();
        let lit = weather.iter().filter(|w| w.ghi > 0.0).count();

        println!("{day}: {lit} of 96 instants lit; ms per instant");
        for (stage, milliseconds) in stages(&layout, &weather) {
            println!("  {stage:<18} {:.4}", milliseconds / 96.0);
        }
    }
}

#[test]
#[ignore = "a profile, read by a person"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn a_years_run() {
    let layout = layout();
    let weather: Vec<Weather> = (0..365 * 96)
        .map(|k| clear_weather(NEW_YEAR + QUARTER * k, BERLIN))
        .collect();
    let start = Instant::now();
    let run = black_box(year(&layout, &weather, QUARTER));
    let elapsed = start.elapsed().as_secs_f64();

    let kwh = run.inverters[0].dc.total / 1e3;
    println!("a clear 2026 at quarter hours: {elapsed:.2} s, {kwh:.0} kWh");

    let profile: Vec<[f64; 2]> = (-180_i16..180)
        .map(|azimuth| {
            let azimuth = f64::from(azimuth);
            [azimuth, 6.0f64.mul_add((azimuth / 30.0).sin(), 12.0)]
        })
        .collect();
    let horizon = Horizon::new(&profile).unwrap();
    let start = Instant::now();
    let run = black_box(year_with(
        &layout,
        &mut ShadingTable::default(),
        Some(&horizon),
        &weather,
        QUARTER,
    ));
    let elapsed = start.elapsed().as_secs_f64();
    let kwh = run.inverters[0].dc.total / 1e3;
    println!("the same under hills of 6–18°: {elapsed:.2} s, {kwh:.0} kWh");
}

#[test]
#[ignore = "a profile, read by a person"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn a_shading_table() {
    let layout = layout();
    let weather: Vec<Weather> = (0..365 * 96)
        .map(|k| clear_weather(NEW_YEAR + QUARTER * k, BERLIN))
        .collect();
    let mut table = ShadingTable::default();
    let start = Instant::now();
    table.refresh(&layout);
    let built = start.elapsed().as_secs_f64();
    let start = Instant::now();
    let run = black_box(year_with(&layout, &mut table, None, &weather, QUARTER));
    let looked_up = start.elapsed().as_secs_f64();

    let views = SkyViews::new(&layout, &mut table, None);
    let start = Instant::now();
    let mut traced = [[0.0; 12]; 2];
    for sample in weather
        .iter()
        .filter(|w| w.ghi > 0.0 || w.dni > 0.0 || w.dhi > 0.0)
    {
        let month = crate::estimate::month(sample.unix.div_euclid(SECONDS_PER_DAY));
        let at = estimate_with(&layout, &views, sample);
        for (input, at) in traced.iter_mut().zip(&at.inverters[0].inputs) {
            input[month] += at.power / 4.0;
        }
    }
    let by_tracing = start.elapsed().as_secs_f64();

    let inputs = &run.inverters[0].inputs;
    let off = |looked: f64, traced: f64| (looked - traced).abs() / traced;
    let monthly = inputs.iter().zip(&traced).flat_map(|(input, traced)| {
        input
            .energy
            .months
            .iter()
            .zip(traced)
            .map(|(&l, &t)| off(l, t))
    });
    let yearly = inputs
        .iter()
        .zip(&traced)
        .map(|(input, traced)| off(input.energy.total, traced.iter().sum()));
    println!(
        "a shading table: traced in {built:.2} s; a clear year looked up {looked_up:.2} s, traced {by_tracing:.2} s"
    );
    println!(
        "  off by at most {:.3} % in a month and {:.3} % in the year, per input",
        100.0 * monthly.fold(0.0, f64::max),
        100.0 * yearly.fold(0.0, f64::max),
    );
}

/// Diffuse light alone, as under overcast or a sun below a horizon, against the same day clear.
#[test]
#[ignore = "a profile, read by a person"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn diffuse_only() {
    let layout = layout();
    let clear: Vec<Weather> = (0..96)
        .map(|k| clear_weather(MARCH + QUARTER * k, BERLIN))
        .filter(|w| w.ghi > 0.0)
        .collect();
    let overcast: Vec<Weather> = clear
        .iter()
        .map(|w| Weather {
            ghi: w.dhi,
            dni: 0.0,
            ..*w
        })
        .collect();
    for (what, weather) in [("clear", &clear), ("overcast", &overcast)] {
        let n = f64::from(u32::try_from(weather.len()).unwrap());
        let skies: Vec<Sky> = weather.iter().map(|w| sky(&layout, w)).collect();
        let plan = Nodes::of(&layout);
        let curves = time(|| {
            for sky in &skies {
                let casters = Casters::under(sky.sun, &layout.occluders);
                black_box(plan.curves(sky, traced(&casters)));
            }
        });
        let whole = time(|| {
            for w in weather {
                black_box(estimate(&layout, w));
            }
        });
        println!(
            "March, {what}: ms per instant: curves {:.4}, estimate {:.4}",
            curves / n,
            whole / n
        );
    }
}
/// A clear March day and the same overcast through a year's run, which lays the scene's sky
/// views: their cost over the open sky's, which `cost_by_stage` and `diffuse_only` run.
#[test]
#[ignore = "a profile, read by a person"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn a_day_under_the_scenes_sky() {
    let layout = layout();
    let clear: Vec<Weather> = (0..96)
        .map(|k| clear_weather(MARCH + QUARTER * k, BERLIN))
        .collect();
    let overcast: Vec<Weather> = clear
        .iter()
        .map(|w| Weather {
            ghi: w.dhi * 1.5,
            dni: 0.0,
            dhi: w.dhi * 1.5,
            ..*w
        })
        .collect();
    let mut table = ShadingTable::default();
    table.refresh(&layout);
    let table = std::cell::RefCell::new(table);
    for (what, weather) in [("clear", &clear), ("overcast", &overcast)] {
        let run = || year_with(&layout, &mut table.borrow_mut(), None, weather, QUARTER);
        let ms = time(|| _ = black_box(run()));
        let strings = run().inverters[0]
            .inputs
            .iter()
            .flat_map(|i| &i.strings)
            .map(|e| e.total)
            .collect::<Vec<_>>();
        println!(
            "March, {what}, sky views laid: {:.4} ms per instant; strings {strings:.0?} Wh",
            ms / 96.0
        );
    }
    // What the browser's clear sky runs: each instant traced, under views laid once.
    let hills: Vec<[f64; 2]> = (-180_i16..180)
        .map(|azimuth| [f64::from(azimuth), 15.0])
        .collect();
    let hills = Horizon::new(&hills).unwrap();
    for (what, weather, horizon) in [
        ("clear", &clear, None),
        ("overcast", &overcast, None),
        ("clear under hills of 15°", &clear, Some(&hills)),
    ] {
        let views = SkyViews::new(&layout, &mut table.borrow_mut(), horizon);
        let ms = time(|| {
            for w in weather {
                black_box(estimate_with(&layout, &views, w));
            }
        });
        println!(
            "March, {what}, estimate_with: {:.4} ms per instant",
            ms / 96.0
        );
    }
}

/// Each lit clear quarter hour of 2026 at Berlin.
fn clear_year() -> Vec<Weather> {
    (0..365 * 96)
        .map(|k| clear_weather(NEW_YEAR + QUARTER * k, BERLIN))
        .filter(|w| w.ghi > 0.0 || w.dni > 0.0 || w.dhi > 0.0)
        .collect()
}

/// Each string's watt-hours over `weather` at quarter hours, its shade looked up in `table`.
fn energy(
    layout: &Layout,
    table: &ShadingTable,
    views: &SkyViews,
    weather: &[Weather],
) -> Vec<f64> {
    let mut wh = vec![0.0; 3];
    // A year's run tallies its loss chain: its cost is part of the run's.
    let mut tallies = Tallies::default();
    let plan = Nodes::of(layout);
    for w in weather {
        let sky = sky(layout, w);
        let looked = table.shade(&plan, &layout.occluders, sky.sun);
        let rays = Rays {
            shade: looked.shade(),
            open: views.open(sky.sun),
        };
        let at = plan.step(&sky, rays, Some(&mut tallies));
        for (wh, watts) in wh.iter_mut().zip(&at.strings) {
            *wh += watts / 4.0;
        }
    }
    wh
}

/// ADR 17: laying the scene's sky views at most doubles a clear year's cost over the open sky's.
#[test]
#[ignore = "a timing, run in release"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn a_clear_year_under_the_scenes_sky_costs_at_most_twice_the_open_skys() {
    let layout = layout();
    let weather = clear_year();
    let mut table = ShadingTable::default();
    let views = SkyViews::new(&layout, &mut table, None);
    let seconds = |views: &SkyViews| {
        let start = Instant::now();
        black_box(energy(&layout, &table, views, &weather));
        start.elapsed().as_secs_f64()
    };

    let open = seconds(&SkyViews::open_sky());
    let laid = seconds(&views);

    println!(
        "a clear year: open sky {open:.2} s, sky views {laid:.2} s, {:.2}×",
        laid / open
    );
    assert!(laid <= 2.0 * open, "{laid:.2} s against {open:.2} s");
}

/// ADR 17: merging substrings alike moves no string's energy by more than 0.3 % from a circuit
/// per substring, over the 21st of each month, clear.
#[test]
#[ignore = "exact views cost minutes, run in release"]
#[expect(clippy::print_stdout, reason = "a profile, read by a person")]
fn merging_substrings_alike_keeps_each_strings_energy_within_three_permille() {
    let layout = layout();
    let weather: Vec<Weather> = (0..12)
        .flat_map(|month| {
            let day = NEW_YEAR + SECONDS_PER_DAY * (30 * month + 20);
            (0..96).map(move |k| clear_weather(day + QUARTER * k, BERLIN))
        })
        .filter(|w| w.ghi > 0.0)
        .collect();
    let mut table = ShadingTable::default();
    let views = SkyViews::new(&layout, &mut table, None);

    let merged = energy(&layout, &table, &views, &weather);
    crate::string::EXACT.set(true);
    let exact = energy(&layout, &table, &views, &weather);
    crate::string::EXACT.set(false);

    let open = energy(&layout, &table, &SkyViews::open_sky(), &weather);
    for (k, ((m, e), o)) in merged.iter().zip(&exact).zip(&open).enumerate() {
        let off = (m - e) / e;
        println!(
            "string {k}: {:.4} % off a circuit each; the scene's diffuse shade takes {:.3} %",
            100.0 * off,
            100.0 * (o - e) / o
        );
        assert!(off.abs() <= 0.003, "string {k}: {m} Wh against {e} Wh");
    }
}
