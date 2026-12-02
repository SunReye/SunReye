//! The year's run's profile (ADR 37, #996, #998), natively: where a year's run on the plant path spends
//! its time on the profile's plant (`plant.json`, built by the scene's own steps in
//! `src/tests/profile_plant.rs`) over a clear year at Berlin at quarter hours. It writes the
//! runs it timed to `target/bench/`, where `scripts/bench-year.ts` times the same in WASM. It
//! reports times and judges nothing: `bun run bench:year`.

use std::hint::black_box;
use std::path::PathBuf;
use std::time::{Duration, Instant};

use serde_json::{Value, json};
use sunreye_pv::{Location, Plan, Weather, clear_weather};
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
const QUARTER: i64 = 900;
const QUARTERS: i64 = 365 * 96;

/// The profile's plant, loaded.
fn plant() -> Result<Engine, String> {
    let mut engine = Engine::default();

    engine
        .load(PLANT)
        .map_err(|refusal| format!("the plant: {refusal:?}"))?;

    Ok(engine)
}

/// A year's run at quarter hours under `sky`, each clear sample as it turns that weather.
fn year(sky: impl Fn(Weather) -> Weather) -> Value {
    let samples: Vec<Weather> = (0..QUARTERS)
        .map(|k| sky(clear_weather(NEW_YEAR + k * QUARTER, BERLIN)))
        .collect();
    let column = |of: fn(&Weather) -> f64| samples.iter().map(of).collect::<Vec<f64>>();

    json!({
        "latitude": BERLIN.latitude, "longitude": BERLIN.longitude,
        "weather": {
            "start": NEW_YEAR, "step": QUARTER,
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

/// Where the WASM half finds the runs.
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

    println!("{name:<36}{median:>12.1}{worst:>12.1}");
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

/// The plant's strings moved onto inverter 9, which has no type: no MPPT limits, no AC side.
fn unlimited() -> Result<Engine, String> {
    let mut engine = plant()?;

    for string in [67, 68, 69] {
        let step = json!({"op": "set", "ids": [string], "property": "device", "value": 9});

        engine = applied(engine, &step)?;
    }

    Ok(engine)
}

/// The plan's own stages: compiling, tracing the table and laying the sky views over it.
fn plan_rows() -> Result<(), String> {
    let plant = plant()?.plant();

    row(
        "plan: compile",
        timed(
            || Ok(()),
            |()| {
                black_box(Plan::compile(&plant));
                true
            },
        )?,
    );
    row(
        "plan: trace",
        timed(|| Ok(Plan::compile(&plant)), Plan::trace)?,
    );
    row(
        "plan: sky views",
        timed(
            || {
                let mut plan = Plan::compile(&plant);
                plan.trace();
                Ok(plan)
            },
            |plan| !plan.sky_views(None).is_empty(),
        )?,
    );

    Ok(())
}

/// `engine` with `step` applied.
fn applied(mut engine: Engine, step: &Value) -> Result<Engine, String> {
    let operation = serde_json::from_value(step.clone()).map_err(|error| error.to_string())?;

    engine
        .apply(&operation)
        .map_err(|refusal| format!("{refusal:?}"))?;

    Ok(engine)
}

/// `engine` after it answered `run`: what it keeps of it.
fn after(mut engine: Engine, run: &YearRun) -> Result<Engine, String> {
    engine.year(run).map_err(|refusal| format!("{refusal:?}"))?;

    Ok(engine)
}

/// `run` with string 67's DC cable `length` metres of 4 mm² copper.
fn cabled(run: &Value, length: f64) -> Value {
    let mut cabled = run.clone();
    let copper = json!({"dc": {"67": {"length": length, "crossSection": 4.0}}});

    if let Some(fields) = cabled.as_object_mut() {
        fields.insert("cables".to_owned(), copper);
    }

    cabled
}

/// The year's runs through the engine, as the browser calls them. Each "after" row times the run
/// that follows an engine's answer to the clear year and one edit (#998); the table kept rows
/// follow an answer to another weather, which keeps the table and no unit's year.
fn year_rows(clear: &Value, dull: &Value) -> Result<(), String> {
    let parse = |run: &Value| -> Result<YearRun, String> {
        serde_json::from_value(run.clone()).map_err(|error| error.to_string())
    };
    let (clear_run, dull_run) = (parse(clear)?, parse(dull)?);

    row(
        "year: nothing kept",
        timed(plant, |engine| ran(engine, &clear_run))?,
    );
    row(
        "year: table kept",
        timed(
            || after(plant()?, &dull_run),
            |engine| ran(engine, &clear_run),
        )?,
    );
    row(
        "year: table kept, overcast",
        timed(
            || after(plant()?, &clear_run),
            |engine| ran(engine, &dull_run),
        )?,
    );
    row(
        "year: table kept, no limits",
        timed(
            || after(unlimited()?, &dull_run),
            |engine| ran(engine, &clear_run),
        )?,
    );
    edit_rows(
        &clear_run,
        (&parse(&cabled(clear, 30.0))?, &parse(&cabled(clear, 60.0))?),
    )
}

/// Each "after" row: the clear year after an answer to it and one edit, and a longer DC cable's
/// year after a shorter one's.
fn edit_rows(clear: &YearRun, (short, long): (&YearRun, &YearRun)) -> Result<(), String> {
    let kept = || after(plant()?, clear);
    let moved = |id: u64, by: [f64; 2]| {
        let step = json!({"op": "move", "ids": [id], "offset": by});
        applied(kept()?, &step)
    };

    row(
        "year: after nothing changed",
        timed(kept, |engine| ran(engine, clear))?,
    );
    row(
        "year: after a module moved",
        timed(|| moved(49, [1.5, 0.0]), |engine| ran(engine, clear))?,
    );
    row(
        "year: after the pole moved",
        timed(|| moved(18, [0.4, 0.0]), |engine| ran(engine, clear))?,
    );
    row(
        "year: after a module unwired",
        timed(
            || applied(kept()?, &json!({"op": "unwire", "ids": [49]})),
            |engine| ran(engine, clear),
        )?,
    );
    row(
        "year: after a DC cable changed",
        timed(|| after(plant()?, short), |engine| ran(engine, long))?,
    );
    Ok(())
}

/// Each lit sample as an instant, on one compiled plan whose table is traced.
fn instant_row(clear: &YearRun) -> Result<(), String> {
    let compiled = || {
        let mut plan = Plan::compile(&plant()?.plant());
        plan.trace();
        Ok(plan)
    };

    row(
        "instants: each lit sample, untallied",
        timed(compiled, |plan| instants(plan, clear))?,
    );

    Ok(())
}

/// The irradiance maps of the plant's roof faces over the clear year (#997), which needs no
/// modules: what ADR 37's 2 s ceiling reads.
fn map_row(clear: &Value) -> Result<(), String> {
    let run: MapRun = serde_json::from_value(clear.clone()).map_err(|error| error.to_string())?;

    row(
        "maps: the roof faces",
        timed(plant, |engine| engine.maps(&run).is_ok())?,
    );

    Ok(())
}

/// Whether the benchmark was asked for `rows` alone: `-- instants` or `-- maps`.
fn only(rows: &str) -> bool {
    std::env::args().skip(1).any(|arg| arg == rows)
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

#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn main() -> Result<(), String> {
    let (clear, dull) = (year(|clear| clear), year(overcast));
    let parse = |run: &Value| -> Result<YearRun, String> {
        serde_json::from_value(run.clone()).map_err(|error| error.to_string())
    };
    let directory = written("");

    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    for (name, run) in [("year-clear.json", &clear), ("year-overcast.json", &dull)] {
        std::fs::write(written(name), run.to_string()).map_err(|error| error.to_string())?;
    }

    println!("The year's run on the profile's plant, natively: {SAMPLES} samples, in ms.");
    println!("{:<36}{:>12}{:>12}", "", "median", "worst");
    if only("instants") {
        return instant_row(&parse(&clear)?);
    }
    if only("maps") {
        return map_row(&clear);
    }
    plan_rows()?;
    year_rows(&clear, &dull)?;
    instant_row(&parse(&clear)?)?;
    map_row(&clear)?;

    Ok(())
}
