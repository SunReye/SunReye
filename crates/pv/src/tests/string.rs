//! One string on one plane against pvlib 0.16.1 (`fixtures/string.csv`) and its datasheet.

use super::fixtures::{MODULE, Row, assert_peak, rows};
use super::rig::{RigInput, RigString, input_output};
use crate::{Plane, Sky, Sun};

fn sky(row: &Row) -> Sky {
    let wind: String = row.get("wind");
    Sky {
        sun: Sun {
            zenith: row.get("zenith"),
            azimuth: row.get("sun_azimuth"),
        },
        day_of_year: row.get("day_of_year"),
        ghi: row.get("ghi"),
        dni: row.get("dni"),
        dhi: row.get("dhi"),
        temperature: row.get("temperature"),
        wind: wind.parse().ok(),
    }
}

/// 16 modules, 2 % loss, alone on an input without limits.
fn alone(plane: Plane) -> RigInput {
    RigInput {
        limits: None,
        strings: vec![RigString::on_one_plane(MODULE, plane, 16, 2.0)],
    }
}

const HORIZONTAL: Plane = Plane {
    tilt: 0.0,
    azimuth: 0.0,
};

#[test]
fn a_strings_maximum_power_point_matches_pvlib() {
    for (i, row) in rows(include_str!("../../fixtures/string.csv"))
        .iter()
        .enumerate()
    {
        let plane = Plane {
            tilt: row.get("tilt"),
            azimuth: row.get("plane_azimuth"),
        };

        let output = input_output(&alone(plane), &sky(row), &[]);

        assert_peak(output.power, row.get("power"), &format!("row {i} power"));
        assert_peak(
            output.voltage,
            row.get("voltage"),
            &format!("row {i} voltage"),
        );
        assert_peak(
            output.current,
            row.get("current"),
            &format!("row {i} current"),
        );
    }
}

#[test]
fn at_standard_test_conditions_a_string_delivers_its_datasheet() {
    // The sun overhead: 1000 W/m² of beam, no diffuse; a NOCT rise of 31.25 K holds the cell at 25
    // °C.
    let stc = Sky {
        sun: Sun {
            zenith: 0.0,
            azimuth: 0.0,
        },
        day_of_year: 172,
        ghi: 1000.0,
        dni: 1000.0,
        dhi: 0.0,
        temperature: -6.25,
        wind: None,
    };

    let output = input_output(&alone(HORIZONTAL), &stc, &[]);

    // 16 × 34 V; 11.76 A less 2 %
    assert_peak(output.voltage, 544.0, "voltage");
    assert_peak(output.current, 11.76 * 0.98, "current");
}

#[test]
fn a_dark_string_has_no_current_or_voltage() {
    let night = Sky {
        sun: Sun {
            zenith: 110.0,
            azimuth: 180.0,
        },
        day_of_year: 172,
        ghi: 0.0,
        dni: 0.0,
        dhi: 0.0,
        temperature: 10.0,
        wind: None,
    };

    let output = input_output(&alone(HORIZONTAL), &night, &[]);

    assert_eq!(
        [
            output.power,
            output.current,
            output.voltage,
            output.strings[0]
        ],
        [0.0; 4]
    );
}

/// Equal strings in parallel, as under diffuse light alone, offer every candidate voltage twice:
/// the search refines their one peak once, not once per pair.
#[test]
fn a_candidate_offered_twice_is_searched_once() {
    let calls = std::cell::Cell::new(0_u32);
    let power = |v: f64| {
        calls.set(calls.get() + 1);
        v * (10.0 - v)
    };
    let once: Vec<f64> = (0..=100).map(|k| f64::from(k) / 10.0).collect();
    let twice: Vec<f64> = once.iter().flat_map(|&v| [v, v]).collect();

    let at_once = crate::string::peak(&once, &power, |_| true, 1e-13);
    let searched_once = calls.replace(0);
    let at_twice = crate::string::peak(&twice, &power, |_| true, 1e-13);

    assert!((at_twice - at_once).abs() < 1e-9, "{at_twice} != {at_once}");
    assert!(
        calls.get() <= searched_once + 2,
        "{} calls offered twice, {searched_once} once",
        calls.get()
    );
}
