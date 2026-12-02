//! ADR 17's proof against pvlib on the plant path (#994): the `pv` crate's four proof plants, an
//! open roof, a roof behind a long wall, east and west in parallel on one input and a row in a
//! field of rows, built through the engine's own calls and run as a year's run over the
//! fixture's made-up year. pvlib's energies are `crates/pv/fixtures/proof.csv`, written by
//! `fixtures/proof.py`; the write-up is `docs/pv-proof.md`.
//!
//! pvlib knows no scene: its wall and its front row are endless and closed. Here the wall is a
//! box 600 m long and 1 cm deep, and the front row thirty modules with 2 cm between them; each
//! module is read 2 cm over its roof, where it is drawn.

use std::collections::HashMap;

use serde_json::{Value, json};
use sunreye_pv::{Energy, Plan, Weather};

use super::lay_row::row;
use super::openings::{apply, read};
use super::racks::rack;
use super::strings::{set, string};
use super::wiring::wire;
use super::year_run::BERLIN;
use crate::{Engine, Id, YearResults, YearRun};

const HOUR: i64 = 3600;
/// How far a plant's yearly and monthly energy may stand from pvlib's, as a share of it, and a
/// substring's sky view from pvlib's mean over its strip, as ADR 17 bounds them.
const ENERGY: f64 = 0.001;
const SKY_VIEW: f64 = 0.002;
/// How far looking a step's shade up may move an input's energy from tracing it at the sun.
const LOOKUP: f64 = 0.001;

/// The fixture's rows by column.
fn rows(csv: &str) -> Vec<HashMap<String, String>> {
    let mut lines = csv.lines();
    let header: Vec<String> = lines.next().unwrap().split(',').map(String::from).collect();

    lines
        .map(|line| {
            header
                .iter()
                .cloned()
                .zip(line.split(',').map(String::from))
                .collect()
        })
        .collect()
}

fn number(row: &HashMap<String, String>, column: &str) -> f64 {
    row[column].parse().unwrap()
}

/// The made-up hourly year, each sample stamped at its hour.
fn weather() -> Vec<Weather> {
    rows(include_str!("../../../pv/fixtures/proof-weather.csv"))
        .iter()
        .map(|row| Weather {
            unix: row["unix"].parse().unwrap(),
            ghi: number(row, "ghi"),
            dni: number(row, "dni"),
            dhi: number(row, "dhi"),
            temperature: number(row, "temperature"),
            wind: Some(number(row, "wind")),
        })
        .collect()
}

/// The year's run over Berlin under the fixture's weather.
fn year_run() -> YearRun {
    let samples = weather();
    let column = |of: fn(&Weather) -> f64| samples.iter().map(of).collect::<Vec<f64>>();
    let wind: Vec<Option<f64>> = samples.iter().map(|w| w.wind).collect();

    serde_json::from_value(json!({
        "latitude": BERLIN.latitude, "longitude": BERLIN.longitude,
        "weather": {
            "start": samples[0].unix, "step": HOUR,
            "ghi": column(|w| w.ghi), "dni": column(|w| w.dni), "dhi": column(|w| w.dhi),
            "temperature": column(|w| w.temperature), "wind": wind,
        },
    }))
    .unwrap()
}

/// pvlib's energy of one series of `plant`: `input`, or `string<n>` on it.
fn pvlib(plant: &str, series: &str) -> Energy {
    let fixture = rows(include_str!("../../../pv/fixtures/proof.csv"));
    let row = fixture
        .iter()
        .find(|row| row["plant"] == plant && row["series"] == series)
        .unwrap_or_else(|| panic!("no {plant} {series} in proof.csv"));

    Energy {
        months: std::array::from_fn(|m| number(row, &(m + 1).to_string())),
        total: number(row, "total"),
    }
}

/// The module `fixtures/generate.py` models, as a module type.
fn module_type() -> Value {
    json!({"op": "addType", "type": {
        "kind": "module", "name": "PROOF", "pmax": 399.84, "vmp": 34.0, "imp": 11.76,
        "voc": 41.0, "isc": 12.5, "powerCoefficient": -0.35, "voltageCoefficient": -0.27,
        "currentCoefficient": 0.05, "width": 1.134, "height": 1.722, "bypassDiodes": 3
    }})
}

/// A new string on input 1 of inverter 7, which lists no inputs: nothing caps it.
fn strung(engine: &mut Engine, sets: &[(&str, Value)]) -> u64 {
    let id = apply(engine, &string("S")).unwrap().created[0].0;

    for (property, value) in [("device", json!(7)), ("input", json!(1))]
        .iter()
        .chain(sets)
    {
        apply(engine, &set(id, property, value)).unwrap();
    }

    id
}

/// The proof module's type in an engine of its own: element 1. A roof placed first takes the
/// usual ids: building 1, part 2, faces from 11.
fn typed() -> Engine {
    let mut engine = Engine::default();

    apply(&mut engine, &module_type()).unwrap();

    engine
}

/// 16 modules facing south at 35°, nothing around them: a string typed by form.
fn open_roof() -> Engine {
    let mut engine = typed();
    let plane = [("tilt", json!(35.0)), ("azimuth", json!(0.0))];

    strung(
        &mut engine,
        &[
            &[("moduleType", json!(1)), ("count", json!(16))][..],
            &plane,
        ]
        .concat(),
    );

    engine
}

/// 10 modules facing east and 10 facing west at 20°, in parallel on one input of 150 to 850 V,
/// 180 V to start and 30 A, which the inverter's profile hands.
fn east_west() -> Engine {
    let mut engine = typed();

    for azimuth in [-90.0, 90.0] {
        let sets = [
            ("moduleType", json!(1)),
            ("count", json!(10)),
            ("tilt", json!(20.0)),
            ("azimuth", json!(azimuth)),
        ];
        strung(&mut engine, &sets);
    }
    engine.hand(
        serde_json::from_value(json!({"7": {"maxInputVoltage": 1000.0, "inputs": [{
            "maxCurrent": 30.0, "minVoltage": 150.0, "maxVoltage": 850.0, "startVoltage": 180.0
        }]}}))
        .unwrap(),
    );

    engine
}

/// A drawn module's corner, its across and its up, as the engine reads them.
fn drawn(engine: &Engine, id: Id) -> [[f64; 3]; 3] {
    let field = |name: &str| serde_json::from_value(read(engine, id.0)[name].clone()).unwrap();

    [field("corner"), field("across"), field("up")]
}

/// 16 modules facing south at 35° in portrait, two rows of 8 in one string on a Satteldach, and
/// a wall 4 m tall 8 m south of the lower row's lower edge, as high above it.
fn shaded_roof() -> Engine {
    let mut engine = Engine::default();
    // Eaves at z 10, the ridge 5 m north of them, 5 tan 35° higher.
    let rise = 5.0 * 35.0_f64.to_radians().tan();
    apply(
        &mut engine,
        &json!({
            "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 12, "depth": 10,
            "eaveHeight": 3, "top": 3.0 + rise
        }),
    )
    .unwrap();
    apply(&mut engine, &module_type()).unwrap();
    let lower = apply(&mut engine, &row(11, [1.5, 8.6], [9.578, 8.6]))
        .unwrap()
        .created;
    let upper = apply(&mut engine, &row(11, [1.5, 7.2], [9.578, 7.2]))
        .unwrap()
        .created;
    // The lower row makes the field; the upper joins it.
    let modules: Vec<Id> = [&lower[..], &upper[..]]
        .concat()
        .into_iter()
        .filter(|id| read(&engine, id.0)["kind"] == "module")
        .collect();
    assert_eq!(modules.len(), 16, "{lower:?} {upper:?}");
    let ids: Vec<u64> = modules.iter().map(|id| id.0).collect();
    let id = strung(&mut engine, &[]);
    apply(&mut engine, &wire(&ids, &json!(id))).unwrap();
    // The lower row's lower edge: its corner, the lowest and southmost of its drawn corners.
    let [corner, ..] = drawn(&engine, modules[0]);
    let [last, across, _] = drawn(&engine, modules[7]);
    let middle = f64::midpoint(corner[0], last[0] + across[0]);
    let depth = 0.01;
    apply(
        &mut engine,
        &json!({
            "op": "add",
            "object": {"kind": "obstacle", "obstacle": {
                "kind": "box", "width": 600.0, "depth": depth, "height": corner[1] + 4.0
            }},
            "place": {"ground": [middle, corner[2] + 8.0 + depth / 2.0]},
        }),
    )
    .unwrap();

    engine
}

/// 16 modules facing south at 25° in landscape, the middle of the back row of a rack field of
/// two rows of thirty 2.5 m apart on a Flachdach: the row in front shades its lowest substrings
/// first.
fn rack_field() -> Engine {
    let mut engine = Engine::default();
    apply(
        &mut engine,
        &json!({
            "op": "placeRoof", "roof": "flachdach", "corner": [0, 0], "width": 60, "depth": 100,
            "eaveHeight": 3, "top": 7
        }),
    )
    .unwrap();
    apply(&mut engine, &module_type()).unwrap();
    let depth = 1.134 * 25.0_f64.to_radians().cos();
    let sized = json!({
        "orientation": "landscape", "tilt": 25.0, "spacing": 2.5,
        "width": 30.0_f64.mul_add(1.742, -0.02) + 0.001, "length": 2.5 + depth + 0.001,
    });
    let created = apply(&mut engine, &rack([30.0, 50.0], &sized))
        .unwrap()
        .created;
    assert_eq!(created.len(), 61, "{created:?}");
    // Row by row from the front, each from the west: the back row's 8th to 23rd.
    let ids: Vec<u64> = created[31 + 7..31 + 23].iter().map(|id| id.0).collect();
    let id = strung(&mut engine, &[]);
    apply(&mut engine, &wire(&ids, &json!(id))).unwrap();

    engine
}

fn plant(name: &str) -> Engine {
    match name {
        "open_roof" => open_roof(),
        "shaded_roof" => shaded_roof(),
        "east_west" => east_west(),
        "rack_field" => rack_field(),
        _ => panic!("unknown plant {name}"),
    }
}

/// 0 for January to 11 for December, of the UTC instant `unix` in the fixture's year 2026.
fn month(unix: i64) -> usize {
    const STARTS: [i64; 12] = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    let day = (unix - 1_767_225_600).div_euclid(86_400);

    STARTS.iter().rposition(|&start| day >= start).unwrap()
}

fn deviation(ours: f64, theirs: f64) -> f64 {
    ours / theirs - 1.0
}

/// Each of `plant`'s series against pvlib's, a year and a month.
#[expect(
    clippy::print_stdout,
    reason = "the deviations `docs/pv-proof.md` quotes, read with --nocapture"
)]
fn check(name: &str) {
    let mut engine = plant(name);
    let found: YearResults = engine.year(&year_run()).unwrap();
    let [input] = &found.inputs[..] else {
        panic!("{found:?}");
    };
    let strings = found
        .strings
        .iter()
        .enumerate()
        .map(|(s, string)| (format!("string{s}"), &string.energy));
    let series = std::iter::once(("input".to_owned(), &input.energy)).chain(strings);

    for (series, energy) in series {
        let expected = pvlib(name, &series);
        let by_month: Vec<f64> = (0..12)
            .map(|m| deviation(energy.months[m], expected.months[m]))
            .collect();
        let shown: Vec<String> = by_month
            .iter()
            .map(|off| format!("{:+.2}", 100.0 * off))
            .collect();
        let off = deviation(energy.total, expected.total);
        println!(
            "{name} {series}: {:+.3} %; by month % {}",
            100.0 * off,
            shown.join(" ")
        );
        assert!(
            off.abs() <= ENERGY,
            "{name} {series}: {:+.3} %",
            100.0 * off
        );
        for (m, off) in by_month.iter().enumerate() {
            assert!(
                off.abs() <= ENERGY,
                "{name} {series}, month {}: {:+.3} %",
                m + 1,
                100.0 * off
            );
        }
    }
}

#[test]
fn an_open_roofs_year_matches_pvlib() {
    check("open_roof");
}

#[test]
fn two_orientations_on_one_input_match_pvlib_over_a_year() {
    check("east_west");
}

#[test]
fn a_roof_behind_a_long_walls_year_matches_pvlib() {
    check("shaded_roof");
}

#[test]
fn a_row_in_a_field_of_rows_matches_pvlib_over_a_year() {
    check("rack_field");
}

/// Each substring's view of the sky against pvlib's mean over its strip: beside the wall the
/// closed form along each row's strip, in the field `vf_row_sky_2d_integ` up the slope.
#[test]
#[expect(clippy::print_stdout, reason = "the views `docs/pv-proof.md` quotes")]
fn a_substrings_sky_view_is_pvlibs_mean_over_its_strip_on_the_plant_path() {
    let cases: [(&str, &[(usize, f64)]); 2] = [
        // The roof's lower row is its first 8 modules, the upper its last.
        (
            "shaded_roof",
            &[(4 * 3 + 1, 0.84871), (12 * 3 + 1, 0.91039)],
        ),
        // A module's three substrings up its slope.
        (
            "rack_field",
            &[(8 * 3, 0.93321), (8 * 3 + 1, 0.96947), (8 * 3 + 2, 0.99180)],
        ),
    ];

    for (name, expected) in cases {
        let views = Plan::compile(&plant(name).plant()).sky_views(None);

        for &(k, pvlib) in expected {
            let view = views[0][k];
            println!("{name} substring {k}: {view:.5}, pvlib {pvlib:.5}");
            assert!(
                (view - pvlib).abs() <= SKY_VIEW,
                "{name} substring {k}: {view:.5} against {pvlib:.5}"
            );
        }
    }
}

/// Looking a step's beam shade up in the shading table keeps an input's energy within 0.1 % of
/// tracing it at each hour's own sun, a year and a month (ADR 17, #890).
#[test]
#[expect(
    clippy::print_stdout,
    reason = "the deviations `docs/pv-proof.md` quotes"
)]
fn looking_the_shade_up_keeps_within_a_thousandth_of_tracing_it_at_each_step() {
    for name in ["shaded_roof", "rack_field"] {
        let mut engine = plant(name);
        let looked = engine.year(&year_run()).unwrap().inputs[0].energy.clone();
        let mut plan = Plan::compile(&engine.plant());
        let mut traced = [0.0; 12];
        for sample in weather() {
            let month = month(sample.unix);
            // Watts held for the hour: watt-hours.
            traced[month] += plan.traced_at(BERLIN, &sample, None).inputs[0].power;
        }
        let total: f64 = traced.iter().sum();
        let off = deviation(looked.total, total);
        println!("{name} looked up against traced: {:+.4} %", 100.0 * off);
        assert!(off.abs() <= LOOKUP, "{name}: {:+.4} %", 100.0 * off);
        for (m, &wh) in traced.iter().enumerate() {
            let off = deviation(looked.months[m], wh);
            assert!(
                off.abs() <= LOOKUP,
                "{name}, month {}: {:+.4} %",
                m + 1,
                100.0 * off
            );
        }
    }
}
