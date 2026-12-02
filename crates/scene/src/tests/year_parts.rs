//! A year's run split over parts by UTC month (ADR 37, #999): each part runs its months alone,
//! as a Web Worker does, crosses as text, and the parts merge into the bytes of one run.

use serde_json::json;

use super::micro_inverters::micro_inverter_type;
use super::openings::apply;
use super::year_run::{bytes, clear, house, run, year};
use crate::{Engine, YearPart, YearRun};

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;

/// A clear year sampled every seven hours, which walks each sample through the hours of the day,
/// with what `given` adds.
fn year_round(given: &serde_json::Value) -> YearRun {
    run(clear(NEW_YEAR, 7 * 3600, 1252), given)
}

/// Soiled, cabled and warranted, so every loss of the chain and each year's yield are in it.
fn given() -> YearRun {
    let copper = json!({"length": 30.0, "crossSection": 4.0});
    year_round(&json!({
        "soiling": 2.0,
        "cables": {
            "dc": {"18": copper},
            "ac": {"8": {"length": 25.0, "crossSection": 6.0, "threePhase": true}},
        },
        "warranty": {"firstYear": 98.0, "yearly": 0.5, "years": 25},
    }))
}

/// The parts of `run` over `split`, each on an engine of its own loaded from `engine`'s
/// document and crossing as text, merged on `engine`.
fn merged(engine: &Engine, run: &YearRun, split: &[Vec<u8>]) -> String {
    let parts: Vec<YearPart> = split
        .iter()
        .map(|months| {
            let mut worker = Engine::default();
            worker.load(&engine.save().unwrap()).unwrap();
            let part = worker.year_part(run, months).unwrap();
            serde_json::from_str(&serde_json::to_string(&part).unwrap()).unwrap()
        })
        .collect();
    bytes(&engine.merge_years(&parts, run.warranty).unwrap())
}

/// One part; two, each every other month; four, each three months in a row.
fn splits() -> [Vec<Vec<u8>>; 3] {
    [
        vec![(0..12).collect()],
        vec![(0..12).step_by(2).collect(), (1..12).step_by(2).collect()],
        (0..4).map(|k| (3 * k..3 * k + 3).collect()).collect(),
    ]
}

#[test]
fn a_years_months_split_over_one_two_or_four_parts_merge_to_the_bytes_of_one_run() {
    let mut engine = house();
    let run = given();
    let whole = bytes(&year(&mut engine, &run));

    for split in splits() {
        assert_eq!(merged(&engine, &run, &split), whole, "{split:?}");
    }
}

#[test]
fn micro_inverters_and_their_circuits_merge_to_the_bytes_of_one_run() {
    let mut engine = house();
    apply(&mut engine, &json!({"op": "unwire", "ids": [15, 16]})).unwrap();
    apply(&mut engine, &micro_inverter_type("M", 1)).unwrap();
    let micro = apply(
        &mut engine,
        &json!({"op": "attach", "ids": [15, 16], "type": 19}),
    )
    .unwrap()
    .created;
    apply(
        &mut engine,
        &json!({"op": "wire", "ids": micro, "into": "new"}),
    )
    .unwrap();
    let run = year_round(&json!({}));
    let whole = bytes(&year(&mut engine, &run));

    for split in splits() {
        assert_eq!(merged(&engine, &run, &split), whole, "{split:?}");
    }
}

#[test]
fn an_engine_running_its_months_one_by_one_keeps_each_months_years() {
    let mut worker = house();
    let run = given();
    let ran = |worker: &mut Engine, months: &[u8]| {
        let part = worker.year_part(&run, months).unwrap();
        worker.merge_years(&[part], None).unwrap().ran.inputs
    };

    let first = [ran(&mut worker, &[0, 1, 2]), ran(&mut worker, &[3, 4, 5])];
    let again = [ran(&mut worker, &[0, 1, 2]), ran(&mut worker, &[3, 4, 5])];

    assert_eq!(first, [vec![(8, 1)], vec![(8, 1)]]);
    assert_eq!(again, [Vec::<(u32, u32)>::new(), Vec::new()]);
}
