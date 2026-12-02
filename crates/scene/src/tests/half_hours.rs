//! The typical year at half hours (ADR 17, amended for #1008): the profile's plant run at 30-minute
//! steps keeps its energy near the same hours run at 15-minute steps, clear and overcast. Hourly
//! days of 2026 are split both ways along the clear sky's shape: clear, each month's 7th and 8th
//! and its 21st and 22nd, where a low sun's shade crossing a half hour scatters a day's energy;
//! overcast, which scatters it less, each month's 15th.

use serde_json::{Value, json};
use sunreye_pv::{Weather, clear_weather, split_hours};

use super::profile_plant::profile_plant;
use super::year_run::{BERLIN, run};

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;
const HOUR: i64 = 3600;
const DAY: i64 = 86_400;
/// 2026's months' first days, from New Year.
const MONTHS: [i64; 12] = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
/// How near an input's half-hourly year stays to its quarter-hourly one, and each month's days
/// (ADR 17's bounds). Measured: clear 0.05 % and 0.54 %; overcast 0.02 % and 0.18 %. A whole
/// clear January and December came within 0.35 %; a single clear December day 1.03 %.
const YEAR: f64 = 0.005;
const MONTH: f64 = 0.01;

/// The runs: `days` hourly days of 2026 from each of `from`, each hour stamped at its middle;
/// overcast, a third as bright and all of it diffuse.
fn runs(from: &[i64], days: i64, overcast: bool) -> Vec<Vec<Weather>> {
    from.iter()
        .map(|&d| {
            (0..24 * days)
                .map(|h| {
                    let clear = clear_weather(NEW_YEAR + d * DAY + h * HOUR + HOUR / 2, BERLIN);
                    if overcast {
                        Weather {
                            ghi: clear.ghi / 3.0,
                            dni: 0.0,
                            dhi: clear.ghi / 3.0,
                            ..clear
                        }
                    } else {
                        clear
                    }
                })
                .collect()
        })
        .collect()
}

/// The clear runs and the overcast ones.
fn skies() -> [(bool, Vec<Vec<Weather>>); 2] {
    let clear: Vec<i64> = MONTHS.iter().flat_map(|&m| [m + 6, m + 20]).collect();
    let overcast: Vec<i64> = MONTHS.iter().map(|&m| m + 14).collect();
    [
        (false, runs(&clear, 2, false)),
        (true, runs(&overcast, 1, true)),
    ]
}

/// `samples`, `step` seconds apart, as a run's weather.
fn steps(samples: &[Weather], step: i64) -> Value {
    let column = |of: fn(&Weather) -> f64| samples.iter().map(of).collect::<Vec<f64>>();

    json!({
        "start": samples[0].unix, "step": step,
        "ghi": column(|w| w.ghi), "dni": column(|w| w.dni), "dhi": column(|w| w.dhi),
        "temperature": column(|w| w.temperature),
    })
}

/// Each input's energy over `days`, each hour split into `parts`: by month, then the year.
fn inputs(days: &[Vec<Weather>], parts: u8) -> Vec<[f64; 13]> {
    let mut plant = profile_plant();
    let mut sums: Vec<[f64; 13]> = Vec::new();
    for day in days {
        let split = split_hours(day, BERLIN, parts);
        let results = plant
            .year(&run(steps(&split, HOUR / i64::from(parts)), &json!({})))
            .unwrap();
        let results = serde_json::to_value(results).unwrap();
        let inputs = results["inputs"].as_array().unwrap();
        sums.resize(inputs.len(), [0.0; 13]);
        for (sum, input) in sums.iter_mut().zip(inputs) {
            let energy = &input["energy"];
            for (m, month) in energy["months"].as_array().unwrap().iter().enumerate() {
                sum[m] += month.as_f64().unwrap();
            }
            sum[12] += energy["total"].as_f64().unwrap();
        }
    }
    sums
}

#[test]
#[expect(
    clippy::print_stdout,
    reason = "the measured bounds ADR 17 quotes, with --nocapture"
)]
fn half_hours_keep_the_profiles_plant_near_its_quarter_hours() {
    for (overcast, days) in skies() {
        let (halves, quarters) = (inputs(&days, 2), inputs(&days, 4));

        for (k, (half, quarter)) in halves.iter().zip(&quarters).enumerate() {
            let off = |m: usize| half[m] / quarter[m] - 1.0;
            let worst = (0..12)
                .filter(|&m| quarter[m] > 0.0)
                .map(off)
                .fold(0.0_f64, |a, b| a.max(b.abs()));
            println!(
                "overcast {overcast} input {k}: year {:+.4} %, worst month {:.4} %",
                100.0 * off(12),
                100.0 * worst
            );
            assert!(
                off(12).abs() <= YEAR,
                "input {k}: year {:+.4} %",
                100.0 * off(12)
            );
            assert!(
                worst <= MONTH,
                "input {k}: worst month {:.4} %",
                100.0 * worst
            );
        }
    }
}
