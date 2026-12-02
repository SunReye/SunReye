//! The engine's benchmark (ADR 31): every operation, the smallest rectangle, a pick and the drags
//! of 60 previews on the large house, natively. It reports how long each took and judges nothing:
//! `bun run bench:scene`.

mod scenarios;

use std::hint::black_box;
use std::time::{Duration, Instant};

use scenarios::{
    AIM, AROUND, Drag, HOUSE, MAP_WIDTHS, MISS, SHADED, STEPS, checked, compiled, drags, map_roof,
    map_run, planted, racks, railing, scenarios, shaded,
};
use sunreye_scene::{Engine, Id, MapRun, Operation, Ray, Steps};

/// How often each row is measured, each time on the house loaded afresh.
const SAMPLES: usize = 200;

/// How often a rack field's rows are measured: the largest takes seconds a sample.
const RACK_SAMPLES: usize = 20;

/// How often the shading table's trace is measured: it takes minutes a sample.
const TRACE_SAMPLES: usize = 2;

/// How often a map is measured: it takes up to seconds a sample.
const MAP_SAMPLES: usize = 5;

/// The middle and the longest of `times`, in microseconds.
fn spread(mut times: Vec<Duration>) -> (f64, f64) {
    let micros = |time: Option<&Duration>| time.map_or(0.0, |time| time.as_secs_f64() * 1e6);

    times.sort_unstable();

    (micros(times.get(times.len() / 2)), micros(times.last()))
}

#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn row(name: &str, times: Vec<Duration>) {
    let (median, worst) = spread(times);

    println!("{name:<24}{median:>12.1}{worst:>12.1}");
}

/// The house, loaded, and how many elements it has.
fn house() -> Result<(Engine, usize), String> {
    let mut engine = Engine::default();
    let loaded = engine
        .load(HOUSE)
        .map_err(|refusal| format!("the house: {refusal:?}"))?;

    Ok((engine, loaded.created.len()))
}

/// How long `run` took on the house after `before`, once per sample.
fn sampled(
    label: &str,
    before: &[Operation],
    run: impl Fn(&mut Engine) -> bool,
) -> Result<Vec<Duration>, String> {
    sampled_times(SAMPLES, label, before, run)
}

/// As [`sampled`], `samples` times.
fn sampled_times(
    samples: usize,
    label: &str,
    before: &[Operation],
    run: impl Fn(&mut Engine) -> bool,
) -> Result<Vec<Duration>, String> {
    let mut times = Vec::with_capacity(samples);

    for _ in 0..samples {
        let (mut engine, _) = house()?;

        for operation in before {
            engine
                .apply(operation)
                .map_err(|refusal| format!("before {label}: {refusal:?}"))?;
        }

        let start = Instant::now();
        let taken = run(&mut engine);

        times.push(start.elapsed());

        if !taken {
            return Err(format!("{label} was refused"));
        }
    }

    Ok(times)
}

/// Each preview's time over every sampled `drag`, and each whole drag's previews together.
fn dragged(drag: &Drag, samples: usize) -> Result<(Vec<Duration>, Vec<Duration>), String> {
    let label = drag.name;
    let Some((begin, steps)) = drag.steps.split_first() else {
        return Err(format!("{label}: no steps"));
    };
    let (mut previews, mut drags) = (Vec::new(), Vec::with_capacity(samples));

    for _ in 0..samples {
        let (mut engine, _) = house()?;
        let mut whole = Duration::ZERO;

        for operation in &drag.before {
            engine
                .apply(operation)
                .map_err(|refusal| format!("before {label}: {refusal:?}"))?;
        }

        engine
            .begin(begin)
            .map_err(|refusal| format!("{label}: begin: {refusal:?}"))?;

        for step in steps {
            let start = Instant::now();
            let answer = black_box(engine.preview(black_box(step)));
            let time = start.elapsed();

            answer.map_err(|refusal| format!("{label}: a preview: {refusal:?}"))?;
            previews.push(time);
            whole += time;
        }

        drags.push(whole);
    }

    Ok((previews, drags))
}

/// What the engine hands over besides edits: its checks, the plant it compiles its scene into and
/// the plan `pv` compiles that into.
fn plant_rows() -> Result<(), String> {
    row(
        "check",
        sampled("check", &[], |engine| black_box(checked(engine)) > 0)?,
    );
    row(
        "plant",
        sampled("plant", &[], |engine| {
            !black_box(planted(engine)).modules.is_empty()
        })?,
    );

    let held = planted(&house()?.0);
    let mut times = Vec::with_capacity(SAMPLES);

    for _ in 0..SAMPLES {
        let start = Instant::now();

        black_box(compiled(black_box(&held)));
        times.push(start.elapsed());
    }

    row("plan: compile", times);

    Ok(())
}

/// The rack fields at rising sizes (#987): each added, and sized a column wider over a drag.
#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn rack_rows() -> Result<(), String> {
    println!("Rack fields, columns × rows: {RACK_SAMPLES} samples a row.");

    for racked in racks().map_err(|error| format!("the racks: {error}"))? {
        let [columns, rows] = racked.size;
        let label = format!("rack {columns}×{rows}");
        let add = sampled_times(RACK_SAMPLES, &label, &racked.before, |engine| {
            black_box(engine.apply(black_box(&racked.add))).is_ok()
        })?;
        let (previews, whole) = dragged(&racked.drag, RACK_SAMPLES)?;

        row(&format!("{label}: add"), add);
        row(&format!("{label}: one preview"), previews);
        row(&format!("{label}: {STEPS} previews"), whole);
    }

    Ok(())
}

/// Filling a railing side with a row (#993): the annex's empty balcony's front.
fn railing_rows() -> Result<(), String> {
    let fill = railing().map_err(|error| format!("the railing: {error}"))?;

    row(
        "railing: fill",
        sampled("railing: fill", &[], |engine| {
            black_box(engine.apply(black_box(&fill))).is_ok()
        })?,
    );

    Ok(())
}

/// The shading table (ADR 17) traced for the rack field of the most modules (#991), wired whole:
/// its rows shade each other, and every module is traced at every node of the sky.
#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn shading_rows() -> Result<(), String> {
    let (mut engine, _) = house()?;

    for operation in shaded().map_err(|error| format!("the shaded rack: {error}"))? {
        engine
            .apply(&operation)
            .map_err(|refusal| format!("the shaded rack: {refusal:?}"))?;
    }

    let plant = planted(&engine);
    let mut times = Vec::with_capacity(TRACE_SAMPLES);

    for _ in 0..TRACE_SAMPLES {
        // A fresh plan each sample: a plan keeps its table, so a second trace would be skipped.
        let mut plan = sunreye_pv::Plan::compile(&plant);
        let start = Instant::now();
        let taken = black_box(&mut plan).trace();

        times.push(start.elapsed());

        if !taken {
            return Err("the shading table was not traced".to_owned());
        }
    }

    let [columns, rows] = SHADED;

    println!("The shading table, a rack field {columns}×{rows}: {TRACE_SAMPLES} samples.");
    row("shading table: trace", times);

    Ok(())
}

/// The irradiance maps (#997) over the proof's hourly year: the large house's faces, then roofs
/// of rising width, each row with its samples on faces.
#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn map_rows() -> Result<(), String> {
    let run = map_run(8760);
    let measured = |engine: &Engine| -> Result<(Vec<Duration>, usize), String> {
        let mut times = Vec::with_capacity(MAP_SAMPLES);
        let mut samples = 0;

        for _ in 0..MAP_SAMPLES {
            let start = Instant::now();
            let maps = black_box(engine.maps(black_box(&run)))
                .map_err(|refusal| format!("the maps: {refusal:?}"))?;

            times.push(start.elapsed());
            samples = maps
                .faces
                .iter()
                .map(|map| map.values.iter().filter(|value| !value.is_nan()).count())
                .sum();
        }

        Ok((times, samples))
    };

    println!("Irradiance maps, the proof's hourly year: {MAP_SAMPLES} samples a row.");

    let (house, _) = house()?;
    let (times, samples) = measured(&house)?;

    row(&format!("maps: house, {samples}"), times);

    for width in MAP_WIDTHS {
        let mut engine = Engine::default();

        for operation in map_roof(width).map_err(|error| format!("the roof: {error}"))? {
            engine
                .apply(&operation)
                .map_err(|refusal| format!("the roof {width}: {refusal:?}"))?;
        }

        let (times, samples) = measured(&engine)?;

        row(&format!("maps: {width} m, {samples}"), times);
    }

    Ok(())
}

#[expect(
    clippy::print_stdout,
    reason = "the report is the benchmark's whole output"
)]
fn main() -> Result<(), String> {
    let (_, elements) = house()?;

    // `-- maps` and `-- trace` run those rows alone: the rest takes minutes.
    if std::env::args().any(|arg| arg == "maps") {
        return map_rows();
    }
    if std::env::args().any(|arg| arg == "trace") {
        return shading_rows();
    }

    println!("The large house: {elements} elements. {SAMPLES} samples a row, microseconds.");
    println!("One frame is 16667.");
    println!("{:<24}{:>12}{:>12}", "", "median", "worst");

    for scenario in scenarios().map_err(|error| format!("the scenarios: {error}"))? {
        let label = scenario.label;
        let times = sampled(label, &scenario.before, |engine| {
            black_box(engine.apply(black_box(&scenario.operation))).is_ok()
        })?;

        row(label, times);
    }

    let around = [Id(AROUND)];

    row(
        "rectangle",
        sampled("rectangle", &[], |engine| {
            black_box(engine.rectangle(black_box(&around))).is_ok()
        })?,
    );
    row(
        "pick",
        sampled("pick", &[], |engine| {
            black_box(engine.pick(black_box(&AIM))).is_ok_and(|hit| hit.is_some())
        })?,
    );
    row(
        "pick: a miss",
        sampled("pick: a miss", &[], |engine| {
            black_box(engine.pick(black_box(&MISS))).is_ok_and(|hit| hit.is_none())
        })?,
    );

    plant_rows()?;

    row(
        "lines",
        sampled("lines", &[], |engine| black_box(engine.lines()).len() == 6)?,
    );

    for drag in drags().map_err(|error| format!("the drags: {error}"))? {
        let (previews, whole) = dragged(&drag, SAMPLES)?;

        row(&format!("{}: one preview", drag.name), previews);
        row(&format!("{}: {STEPS} previews", drag.name), whole);
    }

    railing_rows()?;
    rack_rows()?;
    shading_rows()?;
    map_rows()
}
