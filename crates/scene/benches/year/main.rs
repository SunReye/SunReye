//! The year's run's profile (ADR 37, #996, #998), natively: where a year's run on the plant path
//! spends its time on the profile's plant (`plant.json`, built by the scene's own steps in
//! `src/tests/profile_plant.rs`) over a clear year at Berlin at half hours, the typical year's
//! step (ADR 17, amended for #1008). It writes what it ran to `target/bench/`, where
//! `scripts/bench-year.ts` times the same in WASM. It reports times and judges nothing:
//! `bun run bench:year`, or `bun run bench:year <word>…` for the rows whose names hold one of the
//! words.

use std::hint::black_box;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use sunreye_pv::{Location, Plan, PlantRun, Weather, clear_weather};
use sunreye_scene::{Engine, MapRun, YearRun};

/// The profile's plant as saved.
const PLANT: &str = include_str!("plant.json");

/// How often each row is measured.
const SAMPLES: usize = 3;

const BERLIN: Location = Location {
    latitude: 52.52,
    longitude: 13.38,
};

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;
const HALF: i64 = 1800;
const HALVES: i64 = 365 * 48;

/// Module 49 is on input 2, alone in its string; module 35 on input 1, which has two strings in
/// parallel; 18 is the pole, which both inputs see.
const EDITS: [(&str, u64, Edit); 4] = [
    (
        "year: after a module moved, input 2",
        49,
        Edit::Moved([1.5, 0.0]),
    ),
    ("year: after a module unwired, input 2", 49, Edit::Unwired),
    ("year: after a module unwired, input 1", 35, Edit::Unwired),
    (
        "year: after the pole moved, both",
        18,
        Edit::Moved([0.4, 0.0]),
    ),
];
const SHED_ROW: &str = "year: after the shed moved, input 1";
const LIMIT_ROW: &str = "year: after the input limit changed";

#[derive(Clone, Copy)]
enum Edit {
    Moved([f64; 2]),
    Unwired,
}

impl Edit {
    fn of(self, id: u64) -> Value {
        match self {
            Self::Moved(offset) => json!({"op": "move", "ids": [id], "offset": offset}),
            Self::Unwired => json!({"op": "unwire", "ids": [id]}),
        }
    }
}

/// The runs every row reads.
struct Runs {
    clear: YearRun,
    dull: YearRun,
    /// The clear year with string 67 cabled, and soiled at 3 %.
    cabled: YearRun,
    soiled: YearRun,
}

/// Whether the row `name` was asked for: every row without a word, else those whose names hold
/// one of the words given after `--`.
fn wanted(name: &str) -> bool {
    let words: Vec<String> = std::env::args()
        .skip(1)
        .filter(|arg| !arg.starts_with("--"))
        .collect();

    words.is_empty() || words.iter().any(|word| name.contains(word.as_str()))
}

/// The profile's plant, loaded.
fn plant() -> Result<Engine, String> {
    let mut engine = Engine::default();

    engine
        .load(PLANT)
        .map_err(|refusal| format!("the plant: {refusal:?}"))?;

    Ok(engine)
}

/// A year's run at half hours under `sky`, each clear sample as it turns that weather.
fn year(sky: impl Fn(Weather) -> Weather) -> Value {
    let samples: Vec<Weather> = (0..HALVES)
        .map(|k| sky(clear_weather(NEW_YEAR + k * HALF, BERLIN)))
        .collect();
    let column = |of: fn(&Weather) -> f64| samples.iter().map(of).collect::<Vec<f64>>();

    json!({
        "latitude": BERLIN.latitude, "longitude": BERLIN.longitude,
        "weather": {
            "start": NEW_YEAR, "step": HALF,
            "ghi": column(|w| w.ghi), "dni": column(|w| w.dni), "dhi": column(|w| w.dhi),
            "temperature": column(|w| w.temperature),
        },
    })
}

/// Overcast: a third of the clear sky's light, all of it diffuse.
const fn overcast(clear: Weather) -> Weather {
    Weather {
        ghi: clear.ghi / 3.0,
        dni: 0.0,
        dhi: clear.ghi / 3.0,
        ..clear
    }
}

/// `run` given `value` under `key`, as a year's run is given soiling or cables.
fn given(run: &Value, key: &str, value: Value) -> Value {
    let mut given = run.clone();

    if let Some(fields) = given.as_object_mut() {
        fields.insert(key.to_owned(), value);
    }

    given
}

/// Where the WASM half finds what this half ran.
fn written(name: &str) -> PathBuf {
    PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../../target/bench")).join(name)
}

/// The middle and the longest of `times`, in milliseconds.
fn spread(mut times: Vec<Duration>) -> (f64, f64) {
    let millis = |time: Option<&Duration>| time.map_or(0.0, |time| time.as_secs_f64() * 1e3);

    times.sort_unstable();

    (millis(times.get(times.len() / 2)), millis(times.last()))
}

#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn row(name: &str, times: Vec<Duration>) {
    let (median, worst) = spread(times);

    println!("{name:<40}{median:>12.1}{worst:>12.1}");
}

/// `run`'s time, `SAMPLES` times, each after a fresh `before`.
fn timed<T>(
    before: impl Fn() -> Result<T, String>,
    run: impl Fn(&mut T) -> bool,
) -> Result<Vec<Duration>, String> {
    let mut times = Vec::with_capacity(SAMPLES);

    for _ in 0..SAMPLES {
        let mut state = before()?;
        let start = Instant::now();
        let ran = run(black_box(&mut state));

        times.push(start.elapsed());

        if !ran {
            return Err("a sample did not run".to_owned());
        }
    }

    Ok(times)
}

/// Whether `engine` answered `run` with results.
fn ran(engine: &mut Engine, run: &YearRun) -> bool {
    engine.year(run).is_ok()
}

/// `engine` answering `run`, untimed: what it keeps of it.
fn answered(engine: &mut Engine, run: &YearRun) -> Result<(), String> {
    engine
        .year(run)
        .map(drop)
        .map_err(|refusal| format!("{refusal:?}"))
}

/// The time `engine` takes to answer `run`.
fn timed_year(engine: &mut Engine, run: &YearRun) -> Result<Duration, String> {
    let start = Instant::now();
    let ran = ran(black_box(engine), black_box(run));
    let taken = start.elapsed();

    ran.then_some(taken)
        .ok_or_else(|| "a sample did not run".to_owned())
}

/// `step` applied to `engine`, and the ids it made.
fn apply(engine: &mut Engine, step: &Value) -> Result<Vec<u64>, String> {
    let operation = serde_json::from_value(step.clone()).map_err(|error| error.to_string())?;
    let answer = engine
        .apply(&operation)
        .map_err(|refusal| format!("{refusal:?}"))?;

    Ok(answer.created.iter().map(|id| id.0).collect())
}

/// Undone (`back`) or redone on `engine`.
fn turned(engine: &mut Engine, back: bool) -> Result<(), String> {
    let turned = if back { engine.undo() } else { engine.redo() };

    turned.map(drop).map_err(|refusal| format!("{refusal:?}"))
}

/// The plant's strings moved onto inverter 9, which has no type: no MPPT limits, no AC side.
fn unlimited() -> Result<Engine, String> {
    let mut engine = plant()?;

    for string in [67, 68, 69] {
        apply(
            &mut engine,
            &json!({"op": "set", "ids": [string], "property": "device", "value": 9}),
        )?;
    }

    Ok(engine)
}

/// A shed north of the house, which the north face's modules alone see.
fn shed() -> Value {
    json!({
        "op": "add",
        "object": {"kind": "obstacle", "obstacle": {
            "kind": "box", "width": 3.0, "depth": 2.0, "height": 6.0,
        }},
        "place": {"ground": [9.0, -3.0]},
    })
}

/// The plant saved with its inverter type's inputs limited to 9 A each, as a changed type.
fn limited() -> Result<String, String> {
    let saved = plant()?.save().map_err(|refusal| format!("{refusal:?}"))?;
    let mut document: Value = serde_json::from_str(&saved).map_err(|error| error.to_string())?;
    let inputs = document
        .pointer_mut("/scene/inverterTypes/8/inputs")
        .and_then(Value::as_array_mut)
        .ok_or_else(|| "no inverter type 8".to_owned())?;

    for input in inputs.iter_mut().filter_map(Value::as_object_mut) {
        input.insert("maxCurrent".to_owned(), json!(9.0));
    }

    Ok(document.to_string())
}

/// The plan's own stages: compiling, tracing the table and laying the sky views over it.
fn plan_rows() -> Result<(), String> {
    let plant = plant()?.plant();

    if wanted("plan: compile") {
        let compile = |(): &mut ()| {
            black_box(Plan::compile(&plant));
            true
        };
        row("plan: compile", timed(|| Ok(()), compile)?);
    }
    if wanted("plan: trace") {
        row(
            "plan: trace",
            timed(|| Ok(Plan::compile(&plant)), Plan::trace)?,
        );
    }
    if wanted("plan: sky views") {
        let traced = || {
            let mut plan = Plan::compile(&plant);
            plan.trace();
            Ok(plan)
        };
        row(
            "plan: sky views",
            timed(traced, |plan| !plan.sky_views(None).is_empty())?,
        );
    }

    Ok(())
}

/// A clear year on a fresh plan, nothing kept, under the scene's sky (its table traced in the
/// year, then traced before it) and under an open one, the plant without an occluder (#911 story
/// 105: a clear year under a shaded scene costs at most twice the open sky's). Natively only.
fn sky_rows(run: &YearRun) -> Result<(), String> {
    let plant = plant()?.plant();
    let mut open = plant.clone();
    open.occluders.clear();
    let samples = run.samples().map_err(|refusal| format!("{refusal:?}"))?;
    let given = PlantRun {
        dc_cables: vec![None; plant.strings.len()],
        ac_cables: vec![None; plant.inverters.len()],
        ..PlantRun::default()
    };
    let year = |plan: &mut Plan| {
        black_box(plan.year(run.location(), &given, &samples, run.weather.step));
        true
    };

    let traced = |of: &sunreye_pv::Plant| {
        let mut plan = Plan::compile(of);
        plan.trace();
        plan
    };

    for (name, of, trace) in [
        ("plan: clear year, the scene's sky", &plant, false),
        ("plan: clear year, the table traced", &plant, true),
        ("plan: clear year, open sky", &open, false),
    ] {
        if wanted(name) {
            let fresh = || Ok(if trace { traced(of) } else { Plan::compile(of) });
            row(name, timed(fresh, year)?);
        }
    }

    Ok(())
}

/// A fresh engine.
type Opened = fn() -> Result<Engine, String>;

/// A year with nothing kept: under the clear sky, overcast, and without MPPT limits. An engine
/// keeps every run's years under that run's hash (#999), so a fresh engine is the only one that
/// keeps none; it traces its table first, which "plan: trace" times alone.
fn cold_rows(runs: &Runs) -> Result<(), String> {
    let rows: [(&str, Opened, &YearRun); 3] = [
        ("year: nothing kept", plant, &runs.clear),
        ("year: nothing kept, overcast", plant, &runs.dull),
        ("year: nothing kept, no limits", unlimited, &runs.clear),
    ];

    for (name, engine, run) in rows.into_iter().filter(|(name, ..)| wanted(name)) {
        row(name, timed(engine, |engine| ran(engine, run))?);
    }

    Ok(())
}

/// `engine`, which answered `base`, timed after `step` applied, undone and redone in turn, each
/// a minimal edit; then left as it was, `base` answered again.
fn edited(engine: &mut Engine, base: &YearRun, step: &Value) -> Result<Vec<Duration>, String> {
    apply(engine, step)?;

    let mut times = vec![timed_year(engine, base)?];

    for sample in 1..SAMPLES {
        turned(engine, sample % 2 == 1)?;
        times.push(timed_year(engine, base)?);
    }
    if SAMPLES % 2 == 1 {
        turned(engine, true)?;
        answered(engine, base)?;
    }

    Ok(times)
}

/// `engine`, which answered `base`, timed answering `changed` and `base` in turn; then left as
/// it was.
fn changed(
    engine: &mut Engine,
    base: &YearRun,
    changed: &YearRun,
) -> Result<Vec<Duration>, String> {
    let mut times = Vec::with_capacity(SAMPLES);

    for sample in 0..SAMPLES {
        let run = if sample % 2 == 0 { changed } else { base };
        times.push(timed_year(engine, run)?);
    }
    if SAMPLES % 2 == 1 {
        answered(engine, base)?;
    }

    Ok(times)
}

/// `engine`, which answered `base` on the plant, timed on `limited` and the plant in turn,
/// each loaded; then left as it was.
fn reloaded(engine: &mut Engine, base: &YearRun, limited: &str) -> Result<Vec<Duration>, String> {
    let mut times = Vec::with_capacity(SAMPLES);
    let load = |engine: &mut Engine, document: &str| {
        engine
            .load(document)
            .map(drop)
            .map_err(|refusal| format!("{refusal:?}"))
    };

    for sample in 0..SAMPLES {
        load(engine, if sample % 2 == 0 { limited } else { PLANT })?;
        times.push(timed_year(engine, base)?);
    }
    if SAMPLES % 2 == 1 {
        load(engine, PLANT)?;
        answered(engine, base)?;
    }

    Ok(times)
}

/// The clear year after one edit, each row on one engine that answered it before: a module or
/// an occluder moved, a module unwired, a loss changed.
fn edit_rows(runs: &Runs) -> Result<(), String> {
    let names = EDITS.iter().map(|(name, ..)| *name).chain([
        SHED_ROW,
        "year: after nothing changed",
        "year: after a DC cable changed",
        "year: after soiling changed",
        LIMIT_ROW,
    ]);
    if !names.into_iter().any(wanted) {
        return Ok(());
    }

    let base = &runs.clear;
    let mut engine = plant()?;

    answered(&mut engine, base)?;
    if wanted("year: after nothing changed") {
        let times = (0..SAMPLES).map(|_| timed_year(&mut engine, base));
        row(
            "year: after nothing changed",
            times.collect::<Result<_, _>>()?,
        );
    }
    for (name, id, edit) in EDITS.into_iter().filter(|(name, ..)| wanted(name)) {
        row(name, edited(&mut engine, base, &edit.of(id))?);
    }
    if wanted(SHED_ROW) {
        let id = apply(&mut engine, &shed())?.first().copied().unwrap_or(0);
        answered(&mut engine, base)?;
        row(
            SHED_ROW,
            edited(&mut engine, base, &Edit::Moved([1.0, 0.0]).of(id))?,
        );
        turned(&mut engine, true)?;
        answered(&mut engine, base)?;
    }
    if wanted("year: after a DC cable changed") {
        let times = changed(&mut engine, base, &runs.cabled)?;
        row("year: after a DC cable changed", times);
    }
    if wanted("year: after soiling changed") {
        row(
            "year: after soiling changed",
            changed(&mut engine, base, &runs.soiled)?,
        );
    }
    if wanted(LIMIT_ROW) {
        row(LIMIT_ROW, reloaded(&mut engine, base, &limited()?)?);
    }

    Ok(())
}

/// Each lit sample as an instant on one compiled plan whose table is traced, and the irradiance
/// maps of the plant's roof faces over the clear year (#997), which need no modules: what ADR
/// 37's 2 s ceiling reads.
fn instant_and_map_rows(clear: &Value, runs: &Runs) -> Result<(), String> {
    if wanted("instants: each lit sample, untallied") {
        let compiled = || {
            let mut plan = Plan::compile(&plant()?.plant());
            plan.trace();
            Ok(plan)
        };
        row(
            "instants: each lit sample, untallied",
            timed(compiled, |plan| instants(plan, &runs.clear))?,
        );
    }
    if wanted("maps: the roof faces") {
        let run: MapRun =
            serde_json::from_value(clear.clone()).map_err(|error| error.to_string())?;
        row(
            "maps: the roof faces",
            timed(plant, |engine| engine.maps(&run).is_ok())?,
        );
    }

    Ok(())
}

/// Each lit sample of `run` answered as an instant's results on one compiled plan, which tally
/// no loss chain: what a year's run costs besides its tallies.
fn instants(plan: &mut Plan, run: &YearRun) -> bool {
    let steps = &run.weather;
    let location = Location {
        latitude: run.latitude,
        longitude: run.longitude,
    };
    let mut lit = 0;

    for (k, unix) in (steps.start..)
        .step_by(usize::try_from(steps.step).unwrap_or(900))
        .take(steps.ghi.len())
        .enumerate()
    {
        let at = |column: &[f64]| column.get(k).copied().unwrap_or(0.0);
        let weather = Weather {
            unix,
            ghi: at(&steps.ghi),
            dni: at(&steps.dni),
            dhi: at(&steps.dhi),
            temperature: at(&steps.temperature),
            wind: None,
        };

        if weather.ghi > 0.0 || weather.dni > 0.0 || weather.dhi > 0.0 {
            black_box(plan.at(location, &weather, None));
            lit += 1;
        }
    }

    lit > 0
}

/// Writes what the WASM half runs: the runs, the shed's step and the limited plant.
fn write(files: &[(&str, String)]) -> Result<(), String> {
    std::fs::create_dir_all(written("")).map_err(|error| error.to_string())?;
    for (name, contents) in files {
        std::fs::write(written(name), contents).map_err(|error| error.to_string())?;
    }

    Ok(())
}

#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn main() -> Result<(), String> {
    let (clear, dull) = (year(|clear| clear), year(overcast));
    let cabled = given(
        &clear,
        "cables",
        json!({"dc": {"67": {"length": 30.0, "crossSection": 4.0}}}),
    );
    let soiled = given(&clear, "soiling", json!(3.0));
    let parse = |run: &Value| -> Result<YearRun, String> {
        serde_json::from_value(run.clone()).map_err(|error| error.to_string())
    };
    let runs = Runs {
        clear: parse(&clear)?,
        dull: parse(&dull)?,
        cabled: parse(&cabled)?,
        soiled: parse(&soiled)?,
    };

    write(&[
        ("year-clear.json", clear.to_string()),
        ("year-overcast.json", dull.to_string()),
        ("year-cabled.json", cabled.to_string()),
        ("year-soiled.json", soiled.to_string()),
        ("shed.json", shed().to_string()),
        ("plant-limited.json", limited()?),
    ])?;

    println!("The year's run on the profile's plant, natively: {SAMPLES} samples, in ms.");
    println!("{:<40}{:>12}{:>12}", "", "median", "worst");
    plan_rows()?;
    sky_rows(&runs.clear)?;
    cold_rows(&runs)?;
    edit_rows(&runs)?;
    instant_and_map_rows(&clear, &runs)
}
