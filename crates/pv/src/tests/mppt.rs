//! An input's operating point (ADR 17, amended for #1008): read off its strings' solved points and
//! climbed on their exact curves, it lands on the exact curves' peak within its window.

use super::fixtures::MODULE;
use crate::MpptLimits;
use crate::module::{Dc, Kind, Lit, Part};
use crate::mppt::Mppt;
use crate::string::{Curve, Str};

/// A string of `lights`' modules, each module's three substrings at its effective irradiance.
fn string(kind: &Kind, lights: &[f64]) -> Curve {
    let below: Vec<Dc> = lights
        .iter()
        .map(|&effective| Dc {
            lit: Lit {
                parts: (0..3)
                    .map(|_| Part {
                        effective,
                        cell: 10.0,
                        light: [0.0; crate::module::LIGHT],
                    })
                    .collect(),
            },
            own: None,
            like: 1,
        })
        .collect();
    let str = Str {
        kind: Some(0),
        loss: 2.0,
        modules: lights.len(),
    };
    str.up(Some(kind), &below, None)
}

/// Voltages the exact curves are swept at across a window.
const SWEEP: u32 = 100_000;

/// The exact curves' peak within `limits`, swept.
fn swept(curves: &[Curve], limits: MpptLimits) -> f64 {
    let span = limits.max_voltage - limits.min_voltage;
    (0..=SWEEP)
        .map(|k| {
            let v = span.mul_add(f64::from(k) / f64::from(SWEEP), limits.min_voltage);
            let i: f64 = curves.iter().map(|c| c.current(v)).sum();
            v * i.min(limits.max_current)
        })
        .fold(0.0, f64::max)
}

/// Five of thirteen modules lit at 15 W/m², the rest and a second string at 2.5 W/m²: below
/// 165 V the bright substrings carry the input, and their knee peaks at the window's low end,
/// where the solved points read it low: the peak climbed inside the window was 0.8 % below it.
#[test]
fn a_peak_at_the_windows_low_end_is_not_missed_for_one_inside_it() {
    let kind = Kind::of(&MODULE);
    let mut lit = [2.5; 13];
    lit[..5].fill(15.0);
    let curves = [string(&kind, &lit), string(&kind, &[2.5; 13])];
    let limits = MpptLimits {
        max_current: 26.0,
        min_voltage: 165.0,
        max_voltage: 850.0,
        start_voltage: 180.0,
    };
    let mppt = Mppt {
        limits: Some(limits),
        strings: 2,
    };

    let point = mppt.up(&curves, false).point.expect("a running input");
    let got = point.voltage * point.flowing;

    let exact = swept(&curves, limits);
    assert!(
        got >= exact * (1.0 - 1e-6),
        "{got} W at {} V, the exact curves {exact} W",
        point.voltage
    );
}
