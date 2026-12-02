//! The shading table traced in shares (ADR 37, #1009): each engine traces every nth node of the
//! sky, as a Web Worker does, and the shares together are the table one engine traces alone, to
//! the byte. An engine handed them traces nothing and answers the bytes of a run that traced.

use serde_json::json;

use super::openings::apply;
use super::profile_plant::profile_plant;
use super::year_run::{bytes, clear, run, year};
use crate::{Code, Engine, YearPart, YearRun};

/// 00:00 UTC on 2026-06-20.
const JUNE: i64 = 1_781_913_600;

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;

/// Three June days at the hour.
fn june() -> YearRun {
    run(clear(JUNE, 3600, 3 * 24), &json!({"soiling": 2.0}))
}

/// A fresh engine on `engine`'s scene.
fn loaded(engine: &Engine) -> Engine {
    let mut fresh = Engine::default();
    fresh.load(&engine.save().unwrap()).unwrap();
    fresh
}

/// The table of `engine`'s scene traced in `shares`, each by `tracer`, one after the other; and
/// how many cells they traced together.
fn shared(tracer: &mut dyn FnMut(usize) -> Engine, shares: usize) -> (Vec<u8>, usize) {
    let mut table = Vec::new();
    let mut cells = 0;
    for share in 0..shares {
        let part = tracer(share)
            .trace_part(share, shares, usize::MAX)
            .unwrap()
            .unwrap();
        table.extend(part.table);
        cells += part.cells;
    }
    (table, cells)
}

#[test]
fn a_table_traced_in_one_two_four_or_twelve_shares_is_the_table_one_engine_traces_alone() {
    let mut alone = profile_plant();
    let answered = year(&mut alone, &june());
    assert!(answered.traced);

    for shares in [1, 2, 4, 12] {
        let (table, _) = shared(&mut |_| loaded(&alone), shares);
        let mut handed = loaded(&alone);
        handed.keep(&table, &[]);
        let again = year(&mut handed, &june());

        assert_eq!(handed.kept_table(), alone.kept_table(), "{shares} shares");
        assert!(!again.traced, "{shares} shares");
        assert!(again.ran.traced.is_empty(), "{shares} shares");
        assert_eq!(bytes(&again), bytes(&answered), "{shares} shares");
    }
}

#[test]
fn the_shares_trace_together_what_one_engine_traces_first_and_after_an_edit() {
    let first = profile_plant();
    let (table, alone) = shared(&mut |_| loaded(&first), 1);
    let (_, together) = shared(&mut |_| loaded(&first), 4);

    assert!(alone > 0);
    assert_eq!(together, alone, "a first trace");

    // The pole moved: each engine holds the table of the scene before.
    let mut moved = loaded(&first);
    apply(
        &mut moved,
        &json!({"op": "move", "ids": [18], "offset": [0.4, 0.0]}),
    )
    .unwrap();
    let mut holding = |_| {
        let mut engine = loaded(&first);
        engine.keep(&table, &[]);
        engine.load(&moved.save().unwrap()).unwrap();
        engine
    };
    let (edited, once) = shared(&mut holding, 1);
    let (again, shares) = shared(&mut holding, 4);

    assert!(once > 0 && once < alone, "only what the pole may shade");
    assert_eq!(shares, once, "after an edit");
    for table in [edited, again] {
        let mut handed = loaded(&moved);
        handed.keep(&table, &[]);

        assert_eq!(handed.kept_table(), {
            let mut fresh = loaded(&moved);
            year(&mut fresh, &june());
            fresh.kept_table()
        });
    }
}

#[test]
fn a_share_past_its_limit_of_cells_stops_and_one_within_it_traces() {
    let mut engine = profile_plant();
    let whole = engine.trace_part(0, 1, usize::MAX).unwrap().unwrap().cells;

    assert!(engine.trace_part(0, 1, whole - 1).unwrap().is_none());
    assert!(engine.trace_part(0, 1, whole).unwrap().is_some());
}

#[test]
fn an_engine_that_holds_its_scenes_table_traces_no_cell_for_a_share() {
    let mut engine = profile_plant();
    year(&mut engine, &june());

    let part = engine.trace_part(0, 1, 0).unwrap().unwrap();

    assert!(!part.traced);
    assert_eq!(part.cells, 0);
    assert_eq!(part.table, engine.kept_table());
}

#[test]
fn a_share_that_is_none_of_its_count_is_refused() {
    let mut engine = profile_plant();

    for (share, shares) in [(0, 0), (2, 2), (5, 4)] {
        let refused = engine.trace_part(share, shares, usize::MAX).unwrap_err();

        assert_eq!(refused.code, Code::InvalidNumber, "{share} of {shares}");
    }
}

#[test]
fn shares_that_are_no_whole_table_are_not_taken() {
    let engine = profile_plant();
    let (whole, _) = shared(&mut |_| loaded(&engine), 1);
    let part = |share| {
        loaded(&engine)
            .trace_part(share, 2, usize::MAX)
            .unwrap()
            .unwrap()
            .table
    };
    let (even, odd) = (part(0), part(1));
    let cut = whole.get(..whole.len() - 1).unwrap().to_vec();
    let mut spoilt = whole.clone();
    // A count of cells no row holds.
    *spoilt.last_mut().unwrap() = 255;
    let lacking = [
        ("one share of two", even.clone()),
        ("a share twice", [even.clone(), even.clone()].concat()),
        ("shares of two counts", [even, whole.clone()].concat()),
        ("a share cut short", cut),
        ("a row spoilt", spoilt),
        (
            "a share and bytes after it",
            [whole, b"more".to_vec()].concat(),
        ),
    ];

    for (what, table) in lacking {
        let mut handed = loaded(&engine);
        handed.keep(&table, &[]);

        assert!(year(&mut handed, &june()).traced, "{what}");
    }
    let mut handed = loaded(&engine);
    handed.keep(&[odd, part(0)].concat(), &[]);
    assert!(
        !year(&mut handed, &june()).traced,
        "two shares in any order"
    );
}

#[test]
fn engines_handed_the_shared_table_run_their_months_to_the_bytes_of_one_run_and_none_traces() {
    let mut alone = profile_plant();
    // A clear year sampled every seven hours, which walks each sample through the hours of the
    // day: every month has samples.
    let run = run(clear(NEW_YEAR, 7 * 3600, 1252), &json!({"soiling": 2.0}));
    let whole = bytes(&year(&mut alone, &run));

    for workers in [1, 2, 4, 12] {
        let (table, _) = shared(&mut |_| loaded(&alone), workers);
        // Each Worker's months on an engine of its own, its part crossing as text.
        let part = |worker: usize| {
            let months: Vec<u8> = (0..12)
                .filter(|&month| usize::from(month) % workers == worker)
                .collect();
            let mut engine = loaded(&alone);
            engine.keep(&table, &[]);
            let part = engine.year_part(&run, &months).unwrap();
            let own = engine
                .merge_years(std::slice::from_ref(&part), None)
                .unwrap();

            assert!(!own.traced, "worker {worker} of {workers}");
            assert!(own.ran.traced.is_empty(), "worker {worker} of {workers}");
            serde_json::from_str(&serde_json::to_string(&part).unwrap()).unwrap()
        };
        let parts: Vec<YearPart> = (0..workers).map(part).collect();
        let merged = alone.merge_years(&parts, run.warranty).unwrap();

        assert_eq!(bytes(&merged), whole, "{workers} Workers");
    }
}
