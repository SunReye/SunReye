//! Flow lines (ADR 34 *The grid object and flow lines*, #984): lines the engine derives between
//! objects power runs between, from the document alone, never stored. Each is keyed by the
//! element it runs from: a string, or an equipment object.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z from the origin, its eaves 3 m and
//! its ridge 7 m high. Its south wall, edge 8, runs east along z = 8.

use serde_json::{Value, json};

use super::openings::{apply, read};
use super::placed;
use crate::{Answer, Engine, ReadyRoof};

/// Metres a line runs above the ground: clear of it, so it is never drawn into it.
const LIFT: f64 = 0.02;

/// The lines of `answer` as values, by the element each runs from.
fn lines(answer: &Answer) -> Vec<Value> {
    answer.lines.iter().map(|line| json!(line)).collect()
}

fn points(line: &Value) -> Vec<[f64; 3]> {
    line["points"]
        .as_array()
        .unwrap()
        .iter()
        .map(|at| [0, 1, 2].map(|axis| at[axis].as_f64().unwrap()))
        .collect()
}

fn near(one: [f64; 3], other: [f64; 3]) -> bool {
    one.iter().zip(other).all(|(a, b)| (a - b).abs() < 1e-9)
}

/// Equipment of `kind` for `device` on the south wall `offset` metres along.
fn hung(kind: &str, device: u32, offset: f64) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": kind, "device": device},
        "place": {"part": 2, "edge": 8, "offset": offset},
    })
}

/// The grid object's middle, on the ground.
fn grid(engine: &Engine) -> [f64; 3] {
    let middle = &read(engine, 0)["middle"];

    [
        middle[0].as_f64().unwrap(),
        LIFT,
        middle[1].as_f64().unwrap(),
    ]
}

#[test]
fn an_inverter_on_a_wall_runs_ac_down_its_wall_and_along_the_ground_to_the_grid_object() {
    let (mut engine, placing) = placed(ReadyRoof::Satteldach);

    assert!(placing.lines.is_empty(), "nothing to connect yet");

    let answer = apply(&mut engine, &hung("inverter", 7, 2.0)).unwrap();
    let [line] = lines(&answer).try_into().unwrap();
    let points = points(&line);
    // Its housing, 0.5 m wide and 0.2 m deep, hangs 0.1 m out of the wall, its middle 1.5 m up.
    let bottom = [2.25, 1.15, 8.2];

    assert_eq!(
        (&line["from"], &line["to"], &line["current"]),
        (&json!(13), &json!(0), &json!("ac"))
    );
    assert!(near(points[0], bottom), "{line}");
    assert!(near(points[1], [2.25, LIFT, 8.2]), "{line}");
    assert!(near(*points.last().unwrap(), grid(&engine)), "{line}");
    // Along the ground between.
    assert!(points[1..].iter().all(|at| (at[1] - LIFT).abs() < 1e-9));
}

#[test]
fn lines_are_never_stored() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &hung("inverter", 7, 2.0)).unwrap();

    let saved = engine.save().unwrap();
    let mut loaded = Engine::default();
    let answer = loaded.load(&saved).unwrap();

    assert!(!saved.contains("lines"), "{saved}");
    assert_eq!(lines(&answer).len(), 1, "load carries every line");
    assert_eq!(loaded.save().unwrap(), saved);
    // Loaded again over itself, it carries every line still.
    assert_eq!(lines(&loaded.load(&saved).unwrap()).len(), 1);
}

/// The middle of module `id`'s panel.
fn panel(engine: &Engine, id: u64) -> [f64; 3] {
    let module = read(engine, id);
    let at = |name: &str, axis: usize| module[name][axis].as_f64().unwrap();

    [0, 1, 2].map(|axis| at("corner", axis) + f64::midpoint(at("across", axis), at("up", axis)))
}

/// `wiring::laid`'s modules 15 to 17 on the south face 11, which falls south at 45°, string 18,
/// and inverter 19 for device 7 on the south wall.
fn strung() -> Engine {
    let mut engine = super::wiring::laid();

    apply(&mut engine, &hung("inverter", 7, 2.0)).unwrap();

    engine
}

#[test]
fn a_string_runs_dc_from_its_first_module_down_its_face_over_the_eave_to_its_inverter() {
    let mut engine = strung();
    let none = apply(&mut engine, &super::strings::set(18, "device", &json!(7))).unwrap();

    assert!(
        lines(&none).is_empty(),
        "a string without placed modules has no line: {:?}",
        lines(&none)
    );

    let wired = apply(&mut engine, &super::wiring::wire(&[16, 15], &json!(18))).unwrap();
    let [line] = lines(&wired).try_into().unwrap();
    let run = points(&line);
    let [x, _, _] = panel(&engine, 16);

    assert_eq!(
        (&line["from"], &line["to"], &line["current"]),
        (&json!(18), &json!(19), &json!("dc"))
    );
    assert!(near(run[0], panel(&engine, 16)), "{line}");
    // Due south down the fall line to the eave, over the wall, then down to the ground.
    assert!(run[..4].iter().all(|at| (at[0] - x).abs() < 1e-9), "{line}");
    assert!(run[1][2] >= 8.0 && run[1][1] < 3.0 + 1e-9, "{line}");
    assert!(run[2][2] > run[1][2] && (run[2][1] - run[1][1]).abs() < 1e-9);
    assert!((run[3][1] - LIFT).abs() < 1e-9, "{line}");
    assert!(near(*run.last().unwrap(), [2.25, 1.15, 8.2]), "{line}");

    // Its first module unwired, the line runs from the next.
    let unwired = apply(&mut engine, &super::wiring::unwire(&[16])).unwrap();
    let [line] = lines(&unwired).try_into().unwrap();

    assert!(near(points(&line)[0], panel(&engine, 15)), "{line}");
}

#[test]
fn a_battery_runs_dc_to_its_own_devices_inverter_and_any_other_ac_to_the_grid_object() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &hung("inverter", 7, 2.0)).unwrap();

    let hybrid = apply(&mut engine, &hung("battery", 7, 3.0)).unwrap();
    let other = apply(&mut engine, &hung("battery", 8, 4.0)).unwrap();
    let meter = apply(&mut engine, &hung("meter", 9, 5.0)).unwrap();
    let wallbox = apply(&mut engine, &hung("wallbox", 10, 6.0)).unwrap();
    let ends = |answer: &Answer| {
        lines(answer)
            .iter()
            .map(|line| {
                (
                    line["from"].clone(),
                    line["to"].clone(),
                    line["current"].clone(),
                )
            })
            .collect::<Vec<_>>()
    };

    assert_eq!(ends(&hybrid), [(json!(14), json!(13), json!("dc"))]);
    assert_eq!(ends(&other), [(json!(15), json!(0), json!("ac"))]);
    assert_eq!(ends(&meter), [(json!(16), json!(0), json!("ac"))]);
    assert_eq!(ends(&wallbox), [(json!(17), json!(0), json!("ac"))]);
    assert_eq!(engine.lines().len(), 5);
}

#[test]
fn deleting_an_end_or_unsetting_a_device_removes_its_lines_in_the_same_answer() {
    let mut engine = strung();

    apply(&mut engine, &super::strings::set(18, "device", &json!(7))).unwrap();
    apply(&mut engine, &super::wiring::wire(&[15], &json!(18))).unwrap();
    assert_eq!(engine.lines().len(), 2);

    let unset = apply(
        &mut engine,
        &super::strings::set(18, "device", &Value::Null),
    )
    .unwrap();
    let [gone] = lines(&unset).try_into().unwrap();

    assert_eq!((&gone["from"], &gone["points"]), (&json!(18), &json!([])));

    apply(&mut engine, &super::strings::set(18, "device", &json!(7))).unwrap();

    let deleted = apply(&mut engine, &json!({"op": "delete", "ids": [19]})).unwrap();
    let gone: Vec<(Value, Value)> = lines(&deleted)
        .iter()
        .map(|line| (line["from"].clone(), line["points"].clone()))
        .collect();

    assert_eq!(gone, [(json!(18), json!([])), (json!(19), json!([]))]);
    assert_eq!(engine.lines(), []);

    let undone = engine.undo().unwrap();

    assert_eq!(lines(&undone).len(), 2);
    assert_eq!(lines(&engine.redo().unwrap()).len(), 2);
}

#[test]
fn a_drags_previews_move_the_lines_of_what_is_dragged_and_a_cancel_takes_them_back() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &hung("inverter", 7, 2.0)).unwrap();

    let before = engine.lines();
    let moved = |along: f64| json!({"op": "move", "ids": [13], "offset": [along, 0.0], "up": 0.0});
    let begun = engine
        .begin(&super::openings::operation(&moved(0.5)))
        .unwrap();
    let [line] = lines(&begun).try_into().unwrap();

    assert!(near(points(&line)[0], [2.75, 1.15, 8.2]), "{line}");

    let shown = engine
        .preview(&super::openings::operation(&moved(1.0)))
        .unwrap();
    let [line] = lines(&shown).try_into().unwrap();

    assert!(near(points(&line)[0], [3.25, 1.15, 8.2]), "{line}");

    let cancelled = engine.cancel().unwrap();

    assert_eq!(cancelled.lines, before);
    assert_eq!(engine.lines(), before);
}

/// Whether a run along the ground of `line` touches the outline `outline`: a ground run is
/// between two points at the line's height above the ground.
pub(super) fn through(line: &Value, outline: &[[f64; 2]]) -> bool {
    let sides: Vec<[[f64; 2]; 2]> = outline
        .iter()
        .zip(outline.iter().cycle().skip(1))
        .map(|(&from, &to)| [from, to])
        .collect();
    let run = points(line);

    run.windows(2).any(|pair| {
        let [from, to] = [pair[0], pair[1]].map(|[x, _, z]| [x, z]);
        let grounded = pair.iter().all(|at| (at[1] - LIFT).abs() < 1e-9);

        grounded
            && sides
                .iter()
                .any(|&side| crate::flat::crosses([from, to], side))
    })
}

#[test]
fn a_line_runs_round_a_building_on_the_ground_never_through_its_outline() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let [x, _, z] = grid(&engine);
    // Beyond the house from the grid object.
    let across = [10.0 - x, 8.0 - z];
    let answer = apply(
        &mut engine,
        &super::ground_equipment::grounded(7, &json!({"ground": across})),
    )
    .unwrap();
    let [line] = lines(&answer).try_into().unwrap();
    let house = [[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]];

    assert!(!through(&line, &house), "{line}");
    assert!(points(&line).len() > 2, "it turns round a corner: {line}");
    assert!(
        near(points(&line)[0], [across[0], LIFT, across[1]]),
        "{line}"
    );
}

#[test]
fn a_line_names_what_it_runs_from_and_its_device_for_the_host_to_map_live_power() {
    let mut engine = strung();

    apply(&mut engine, &super::strings::set(18, "device", &json!(7))).unwrap();
    apply(&mut engine, &super::wiring::wire(&[15], &json!(18))).unwrap();
    apply(&mut engine, &hung("battery", 7, 4.0)).unwrap();
    apply(&mut engine, &hung("wallbox", 9, 6.0)).unwrap();

    let sources: Vec<(Value, Value, Option<Value>)> = engine
        .lines()
        .iter()
        .map(|line| {
            let line = json!(line);

            (
                line["from"].clone(),
                line["kind"].clone(),
                line.get("device").cloned(),
            )
        })
        .collect();

    assert_eq!(
        sources,
        [
            (json!(18), json!("string"), Some(json!(7))),
            (json!(19), json!("inverter"), Some(json!(7))),
            (json!(20), json!("battery"), Some(json!(7))),
            (json!(21), json!("wallbox"), Some(json!(9))),
        ]
    );
}
