//! The proof against pvlib (ADR 17): four plants run over one year of weather, their
//! energy computed offline by `fixtures/proof.py` and committed. Write-up: `docs/pv-proof.md`.
//!
//! pvlib knows no scene, so shade comes from two long obstacles it can model in two dimensions:
//! a wall south of a roof and the row in front in a field of rows.

use super::fixtures::{MODULE, rows};
use super::rig::{
    Rig, RigInput, RigInverter, RigModule, RigString, RigViews, estimate_of, estimate_under, plan,
    year,
};
use crate::{Energy, Location, MpptLimits, Occluder, Place, Plane, Point, Weather, split_hours};

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};
const HOUR: i64 = 3600;
const DAY: i64 = 86_400;
/// Half the length of a wall or row that stands for an endless one, in metres.
const ENDLESS: f64 = 300.0;
/// Between modules side by side, in metres.
const GAP: f64 = 0.02;

/// The plants, by the names the fixture gives them.
const PLANTS: [&str; 4] = ["open_roof", "shaded_roof", "east_west", "rack_field"];

/// How far each plant's yearly and monthly energy may stand from pvlib's, as a share of it
/// (ADR 17), shaded or not: a step traces the beam's shade wherever the shading table's nodes
/// around the sun disagree (#890).
const TOLERANCE: f64 = 0.001;

fn weather() -> Vec<Weather> {
    rows(include_str!("../../fixtures/proof-weather.csv"))
        .iter()
        .map(|row| Weather {
            unix: row.get("unix"),
            ghi: row.get("ghi"),
            dni: row.get("dni"),
            dhi: row.get("dhi"),
            temperature: row.get("temperature"),
            wind: Some(row.get("wind")),
        })
        .collect()
}

fn one_input(strings: Vec<RigString>, limits: Option<MpptLimits>, occluders: Vec<Occluder>) -> Rig {
    Rig {
        location: BERLIN,
        inverters: vec![RigInverter {
            inputs: vec![RigInput { limits, strings }],
            ac: None,
        }],
        occluders,
    }
}

/// 16 modules facing south at 35°, nothing around them.
fn open_roof() -> Rig {
    let plane = Plane {
        tilt: 35.0,
        azimuth: 0.0,
    };
    one_input(
        vec![RigString::on_one_plane(MODULE, plane, 16, 0.0)],
        None,
        Vec::new(),
    )
}

/// 10 modules facing east and 10 facing west at 20°, in parallel on one input.
fn east_west() -> Rig {
    let string = |azimuth| {
        let plane = Plane {
            tilt: 20.0,
            azimuth,
        };
        RigString::on_one_plane(MODULE, plane, 10, 0.0)
    };
    let limits = MpptLimits {
        max_current: 30.0,
        min_voltage: 150.0,
        max_voltage: 850.0,
        start_voltage: 180.0,
    };
    one_input(vec![string(-90.0), string(90.0)], Some(limits), Vec::new())
}

/// An endless rectangle along x: its foot on the ground at `y`, its top `top` metres up and
/// `lean` metres north of its foot.
fn panel(y: f64, lean: f64, top: f64) -> [Occluder; 2] {
    let at = |x: f64, up: bool| -> Point { if up { [x, y + lean, top] } else { [x, y, 0.0] } };
    [
        Occluder::Triangle([at(-ENDLESS, false), at(ENDLESS, false), at(ENDLESS, true)]),
        Occluder::Triangle([at(-ENDLESS, false), at(ENDLESS, true), at(-ENDLESS, true)]),
    ]
}

/// Modules in a row along x on `plane`, their lower edge at `foot` metres up the slope from the
/// origin.
fn row(plane: Plane, count: u16, landscape: bool, foot: f64) -> Vec<RigModule> {
    let (across, up) = if landscape {
        (MODULE.height, MODULE.width)
    } else {
        (MODULE.width, MODULE.height)
    };
    let (rise, run) = (plane.tilt.to_radians().sin(), plane.tilt.to_radians().cos());
    let middle = foot + up / 2.0;
    (0..count)
        .map(|m| RigModule {
            plane,
            place: Some(Place {
                centre: [(across + GAP) * f64::from(m), middle * run, middle * rise],
                landscape,
            }),
        })
        .collect()
}

const WALL_HEIGHT: f64 = 4.0;
const WALL_DISTANCE: f64 = 8.0;

/// 16 modules facing south at 35° in portrait, two rows of 8 in one string, and a wall 4 m tall
/// 8 m south of the lower row's edge. It shades the lower row's every substring at once through
/// the winter, the upper row less.
fn shaded_roof() -> Rig {
    let plane = Plane {
        tilt: 35.0,
        azimuth: 0.0,
    };
    let modules = [
        row(plane, 8, false, 0.0),
        row(plane, 8, false, MODULE.height + GAP),
    ]
    .concat();
    let string = RigString {
        module: MODULE,
        optimizers: vec![],
        modules,
        loss: 0.0,
    };
    one_input(
        vec![string],
        None,
        panel(-WALL_DISTANCE, 0.0, WALL_HEIGHT).into(),
    )
}

const RACK_TILT: f64 = 25.0;
const PITCH: f64 = 2.5;

/// 16 modules facing south at 25° in landscape, one row of a field of rows 2.5 m apart: the row in
/// front shades its lowest substrings first.
fn rack_field() -> Rig {
    let plane = Plane {
        tilt: RACK_TILT,
        azimuth: 0.0,
    };
    let string = RigString {
        module: MODULE,
        optimizers: vec![],
        modules: row(plane, 16, true, 0.0),
        loss: 0.0,
    };
    let (rise, run) = (RACK_TILT.to_radians().sin(), RACK_TILT.to_radians().cos());
    let front = panel(-PITCH, MODULE.width * run, MODULE.width * rise);
    one_input(vec![string], None, front.into())
}

fn layout(plant: &str) -> Rig {
    match plant {
        "open_roof" => open_roof(),
        "shaded_roof" => shaded_roof(),
        "east_west" => east_west(),
        "rack_field" => rack_field(),
        _ => panic!("unknown plant {plant}"),
    }
}

/// pvlib's energy of one series: `input`, or `string<n>` on it.
fn pvlib(plant: &str, series: &str) -> Energy {
    let fixture = rows(include_str!("../../fixtures/proof.csv"));
    let row = fixture
        .iter()
        .find(|row| row.get::<String>("plant") == plant && row.get::<String>("series") == series)
        .unwrap_or_else(|| panic!("no {plant} {series} in proof.csv"));
    Energy {
        months: std::array::from_fn(|m| row.get(&(m + 1).to_string())),
        total: row.get("total"),
    }
}

fn deviation(crate_wh: f64, pvlib_wh: f64) -> f64 {
    crate_wh / pvlib_wh - 1.0
}

#[expect(
    clippy::print_stdout,
    reason = "the deviations `docs/pv-proof.md` quotes, read with --nocapture"
)]
fn check(plant: &str, weather: &[Weather]) {
    let run = year(&layout(plant), weather, HOUR);
    let input = &run.inverters[0].inputs[0];
    let series = std::iter::once(("input".to_owned(), input.energy)).chain(
        input
            .strings
            .iter()
            .enumerate()
            .map(|(s, energy)| (format!("string{s}"), *energy)),
    );
    for (name, energy) in series {
        let expected = pvlib(plant, &name);
        let months: Vec<String> = energy
            .months
            .iter()
            .zip(expected.months)
            .map(|(&ours, theirs)| format!("{:+.2}", 100.0 * deviation(ours, theirs)))
            .collect();
        let off = deviation(energy.total, expected.total);
        println!(
            "{plant} {name}: {:.1} kWh, pvlib {:.1} kWh, {:+.3} %; by month % {}",
            energy.total / 1000.0,
            expected.total / 1000.0,
            100.0 * off,
            months.join(" ")
        );
        assert!(
            off.abs() <= TOLERANCE,
            "{plant} {name}: {:.1} Wh against pvlib's {:.1} Wh, {:+.3} %",
            energy.total,
            expected.total,
            100.0 * off
        );
        for (m, (&ours, theirs)) in energy.months.iter().zip(expected.months).enumerate() {
            let off = deviation(ours, theirs);
            assert!(
                off.abs() <= TOLERANCE,
                "{plant} {name}, month {}: {ours:.1} Wh against pvlib's {theirs:.1} Wh, {:+.2} %",
                m + 1,
                100.0 * off
            );
        }
    }
}

#[test]
fn an_open_roofs_year_matches_pvlib() {
    check("open_roof", &weather());
}

#[test]
fn a_shaded_roofs_year_matches_pvlib() {
    check("shaded_roof", &weather());
}

#[test]
fn two_orientations_on_one_input_match_pvlib_over_a_year() {
    check("east_west", &weather());
}

#[test]
fn a_rack_fields_year_matches_pvlib() {
    check("rack_field", &weather());
}

/// How near the rack field's year at half hours stays to the same hours at quarter hours (ADR 17,
/// amended for #1008), and its worst month: measured 0.006 % and 0.23 %.
const HALF_YEAR: f64 = 0.001;
const HALF_MONTH: f64 = 0.005;

#[test]
#[expect(
    clippy::print_stdout,
    reason = "the measured bounds ADR 17 quotes, with --nocapture"
)]
fn half_hours_keep_a_rack_fields_year_near_its_quarter_hours() {
    let hourly = weather();
    let at = |parts: u8| {
        let split = split_hours(&hourly, BERLIN, parts);
        year(&rack_field(), &split, HOUR / i64::from(parts)).inverters[0].inputs[0].energy
    };

    let (half, quarter) = (at(2), at(4));

    let off = |h: f64, q: f64| h / q - 1.0;
    let worst = half
        .months
        .iter()
        .zip(quarter.months)
        .map(|(&h, q)| off(h, q).abs())
        .fold(0.0, f64::max);
    let year = off(half.total, quarter.total);
    println!(
        "rack_field half against quarter hours: year {:+.4} %, worst month {:.4} %",
        100.0 * year,
        100.0 * worst
    );
    assert!(year.abs() <= HALF_YEAR, "year: {:+.4} %", 100.0 * year);
    assert!(worst <= HALF_MONTH, "worst month: {:.4} %", 100.0 * worst);
}

/// Each substring's view of the sky averaged over it, as pvlib has it: beside the wall the 2D
/// closed form along each row's strip, in the field `vf_row_sky_2d_integ` over each substring's
/// strip, each over the open sky's (`fixtures/proof.py`).
#[test]
#[expect(clippy::print_stdout, reason = "the views `docs/pv-proof.md` quotes")]
fn a_substrings_sky_view_is_pvlibs_mean_over_its_strip() {
    let cases: [(&str, &[f64]); 2] = [
        ("shaded_roof", &[0.84871, 0.91039]),
        ("rack_field", &[0.93321, 0.96947, 0.99180]),
    ];
    for (plant, expected) in cases {
        let layout = layout(plant);
        let views = RigViews::new(&layout, None);
        let views = views.of(0);
        // The roof's lower row is its first 8 modules, all substrings alike; in the field, each
        // module's substrings run up the slope.
        let pairs: Vec<(usize, f64)> = if plant == "shaded_roof" {
            vec![(4 * 3 + 1, expected[0]), (12 * 3 + 1, expected[1])]
        } else {
            (0..3).map(|j| (8 * 3 + j, expected[j])).collect()
        };
        for (k, pvlib) in pairs {
            let view = views[k];
            println!("{plant} substring {k}: {view:.5}, pvlib {pvlib:.5}");
            assert!(
                (view - pvlib).abs() <= SKY_VIEW_TOLERANCE,
                "{plant} substring {k}: {view:.5} against pvlib's {pvlib:.5}"
            );
        }
    }
}

/// How far a substring's view may stand from pvlib's.
const SKY_VIEW_TOLERANCE: f64 = 0.001;

/// A shaded plant's plan compiled once answers each hour as one compiled at that hour does, to
/// the bit: the solar forecast compiles a layout version once for all its targets (ADR 34).
#[test]
fn a_plan_compiled_once_answers_each_hour_as_one_compiled_at_each() {
    for plant in ["shaded_roof", "rack_field"] {
        let layout = layout(plant);
        let mut once = plan(&layout);

        for sample in weather().iter().step_by(400) {
            assert_eq!(
                estimate_of(&layout, &mut once, None, sample),
                estimate_under(&layout, None, sample),
                "{plant} at {}",
                sample.unix
            );
        }
    }
}

/// The shaded plants' months with the beam's shade traced at each hour's own sun, under the same
/// sky views, as the solar forecast reads each target.
#[test]
#[expect(
    clippy::print_stdout,
    reason = "the deviations `docs/pv-proof.md` quotes, read with --nocapture"
)]
fn traced_every_hour_a_shaded_plants_months_match_pvlib() {
    for plant in ["shaded_roof", "rack_field"] {
        let layout = layout(plant);
        let mut once = plan(&layout);
        let mut months = [0.0; 12];
        for sample in weather() {
            let month = crate::estimate::month(sample.unix.div_euclid(DAY));
            let at = estimate_of(&layout, &mut once, None, &sample);
            // Watts held for the hour: watt-hours.
            months[month] += at.inverters[0].inputs[0].power;
        }
        let expected = pvlib(plant, "input");
        let offs: Vec<f64> = months
            .iter()
            .zip(expected.months)
            .map(|(&ours, theirs)| deviation(ours, theirs))
            .collect();
        let shown: Vec<String> = offs
            .iter()
            .map(|off| format!("{:+.2}", 100.0 * off))
            .collect();
        println!("{plant} traced, by month % {}", shown.join(" "));
        for (m, off) in offs.iter().enumerate() {
            assert!(
                off.abs() <= TOLERANCE,
                "{plant}, month {}, traced: {:+.3} %",
                m + 1,
                100.0 * off
            );
        }
    }
}

#[test]
fn the_fixture_holds_every_plant() {
    let fixture = rows(include_str!("../../fixtures/proof.csv"));
    for plant in PLANTS {
        assert!(
            fixture
                .iter()
                .any(|row| row.get::<String>("plant") == plant),
            "{plant}"
        );
    }
}
