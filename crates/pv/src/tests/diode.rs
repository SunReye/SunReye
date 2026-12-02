//! De Soto's fit against pvlib 0.16.1 `ivtools.sdm.fit_desoto` (`fixtures/desoto.csv`).

use super::fixtures::{Row, rows};
use crate::ModuleType;
use crate::diode::{fit, saturation_drift};

fn module(row: &Row) -> ModuleType {
    ModuleType {
        vmp: row.get("vmp"),
        imp: row.get("imp"),
        voc: row.get("voc"),
        isc: row.get("isc"),
        voltage_coefficient: row.get("voltage_coefficient"),
        current_coefficient: row.get("current_coefficient"),
        width: 1.134,
        height: 1.722,
        bypass_diodes: 3,
    }
}

/// scipy's root finder stops near 1e-8 relative.
fn assert_fitted(actual: f64, expected: f64, what: &str) {
    assert!(
        (actual - expected).abs() <= 1e-7 * expected.abs(),
        "{what}: {actual} != pvlib {expected}"
    );
}

#[test]
fn the_datasheet_fit_matches_pvlib() {
    for (i, row) in rows(include_str!("../../fixtures/desoto.csv"))
        .iter()
        .enumerate()
    {
        let diode = fit(&module(row)).unwrap();

        assert_fitted(
            diode.photocurrent,
            row.get("photocurrent"),
            &format!("row {i} IL"),
        );
        assert_fitted(
            diode.saturation_current,
            row.get("saturation_current"),
            &format!("row {i} I0"),
        );
        assert_fitted(
            diode.series_resistance,
            row.get("series_resistance"),
            &format!("row {i} Rs"),
        );
        assert_fitted(
            diode.shunt_resistance,
            row.get("shunt_resistance"),
            &format!("row {i} Rsh"),
        );
        assert_fitted(diode.ideality, row.get("ideality"), &format!("row {i} a"));
    }
}

#[test]
fn a_datasheet_without_a_maximum_power_point_has_no_fit() {
    let row = &rows(include_str!("../../fixtures/desoto.csv"))[0];
    let impossible = ModuleType {
        vmp: 45.0,
        ..module(row)
    };

    assert!(fit(&impossible).is_none());
}

/// A release build folds a constant's `powi` through a correctly rounded `pow`, which repeated
/// multiplication, the run-time way, does not match: the test is red only where that folds.
#[test]
fn a_saturation_current_drifts_as_far_for_a_constant_temperature_as_for_one_read_at_run_time() {
    let warm = 298.15 + 2.0;

    assert_eq!(
        saturation_drift(warm).to_bits(),
        saturation_drift(std::hint::black_box(warm)).to_bits()
    );
}

/// Every desoto row's circuit as a substring of three, across the light and the warmth a year
/// brings, each at currents from none past its photocurrent, where its bypass diode conducts.
fn substrings_and_currents() -> Vec<(crate::diode::Diode, f64)> {
    let skies = [0.5, 3.0, 20.0, 110.0, 400.0, 870.0, 1000.0, 1250.0]
        .into_iter()
        .flat_map(|effective| [-20.0, 0.0, 25.0, 48.0, 75.0].map(|cell| (effective, cell)));
    let skies: Vec<(f64, f64)> = skies.collect();
    let parts = rows(include_str!("../../fixtures/desoto.csv"))
        .into_iter()
        .flat_map(|row| {
            let datasheet = module(&row);
            let diode = fit(&datasheet).unwrap();
            skies.clone().into_iter().map(move |(effective, cell)| {
                diode.substring(&datasheet, 3, effective, cell).unwrap()
            })
        });
    parts
        .flat_map(|part| (0..=240).map(move |k| (part, part.photocurrent * f64::from(k) / 200.0)))
        .collect()
}

#[test]
fn a_substrings_voltage_by_wrights_omega_keeps_the_iterative_solve_within_rounding() {
    let mut worst = 0.0f64;
    for (part, current) in substrings_and_currents() {
        let (found, expected) = (part.voltage(current), part.voltage_iterated(current));
        // Rounding of the volts across the diode, which the open circuit's bound.
        let scale = part.voltage_iterated(0.0).abs().max(1.0);
        worst = worst.max((found - expected).abs() / scale);
    }
    assert!(worst <= 1e-13, "{worst}");
}

#[test]
fn wrights_omega_solves_its_equation_to_the_double_across_the_line() {
    let mut worst = 0.0f64;
    for k in -40_000..=200_000 {
        let y = f64::from(k) / 1000.0 + 1e-7;
        let (w, log) = crate::omega::omega(y);
        // w + ln w = y, and its log is w's.
        let residual = (w + w.ln() - y).abs() / y.abs().max(1.0);
        let logged = (log - w.ln()).abs() / w.ln().abs().max(1.0);
        worst = worst.max(residual).max(logged);
    }
    assert!(worst <= 4.0 * f64::EPSILON, "{worst}");
}
