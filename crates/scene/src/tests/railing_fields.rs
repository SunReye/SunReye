//! A module field on a balcony's railing side (ADR 35): Fill face and Lay row hang one row of
//! modules vertical along it, each place an offset along the side.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z; its south wall, edge 8, runs east
//! along z = 8. A balcony 2 m along it takes its usual size: 3 m wide, 1.2 m out, its floor 2.8 m
//! up and its railing 1 m high, so its front side runs from x 2 to 5 at z 9.2, its left side
//! (west, azimuth 90) from the wall out at x 2 and its right side (east, azimuth −90) from the
//! front back at x 5. `hung` has module type 13 of 0.4 m by 0.8 m; `typed`'s is 1.134 m by
//! 1.757 m: too tall for a railing.

use serde_json::{Value, json};

use super::balconies::balcony;
use super::module_types::datasheet;
use super::openings::{apply, read, refused};
use super::optimizers::{attach, optimizer_type};
use super::placed;
use super::roof_chimneys::micro;
use super::strings::{set, string};
use super::wiring::{unwire, wire};
use crate::modules::Side;
use crate::{Code, Engine, Id, Landing, ReadyRoof};

const BALCONY: u64 = 14;

/// The Satteldach with module type 13 of 0.4 m by 0.8 m and a balcony 14.
fn hung() -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut small = datasheet("SMALL");

    small["width"] = json!(0.4);
    small["height"] = json!(0.8);
    small["kind"] = json!("module");
    apply(&mut engine, &json!({"op": "addType", "type": small})).unwrap();
    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    engine
}

fn fill(side: &str) -> Value {
    json!({"op": "fillFace", "face": BALCONY, "side": side, "orientation": "portrait"})
}

#[test]
fn fill_hangs_one_row_of_modules_along_the_front_side() {
    let mut engine = hung();
    let answer = apply(&mut engine, &fill("front")).unwrap();

    // The field first, then 7 modules: 7 × 0.4 and 6 gaps of 2 cm make 2.92 m of the 3.
    assert_eq!(answer.created, (15..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(
        read(&engine, 15),
        json!({
            "kind": "moduleField",
            "carrier": {"kind": "balconyRailing", "part": 2, "balcony": BALCONY, "side": "front"},
            "moduleType": 13, "orientation": "portrait", "needsNewPlace": false
        })
    );
    // Hung 2 cm outside the railing's outer face at z 9.2, from its floor up.
    assert_eq!(
        micro(&read(&engine, 16)),
        micro(&json!({
            "kind": "module", "field": 15, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [2.0, 2.8, 9.22], "across": [0.4, 0.0, 0.0], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    assert_eq!(micro(&read(&engine, 17))["at"], json!([0.42, 0.0]));
    super::reloads(&engine);
}

#[test]
fn the_left_and_right_sides_run_out_from_the_wall_and_back_seen_from_outside() {
    let mut engine = hung();

    apply(&mut engine, &fill("left")).unwrap();
    apply(&mut engine, &fill("right")).unwrap();

    // The left side stands at x 2 and faces west; across runs out from the wall: 1.2 m hold 2
    // modules, the first from the wall.
    assert_eq!(
        micro(&read(&engine, 15)),
        micro(&json!({
            "kind": "moduleField",
            "carrier": {"kind": "balconyRailing", "part": 2, "balcony": BALCONY, "side": "left"},
            "moduleType": 13, "orientation": "portrait", "needsNewPlace": false
        }))
    );
    assert_eq!(
        micro(&read(&engine, 16)),
        micro(&json!({
            "kind": "module", "field": 15, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [1.98, 2.8, 8.0], "across": [0.0, 0.0, 0.4], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    // The right side stands at x 5 and faces east; across runs back toward the wall from the
    // front, at z 9.2.
    assert_eq!(
        micro(&read(&engine, 19)),
        micro(&json!({
            "kind": "module", "field": 18, "at": [0.0, 0.0], "orientation": "portrait",
            "corner": [5.02, 2.8, 9.2], "across": [0.0, 0.0, -0.4], "up": [0.0, 0.8, 0.0],
            "needsNewPlace": false
        }))
    );
    super::reloads(&engine);
}

#[test]
fn a_module_on_a_railing_reads_back_a_vertical_plane_at_its_sides_outward_azimuth() {
    let mut engine = hung();

    for side in ["front", "left", "right"] {
        apply(&mut engine, &fill(side)).unwrap();
    }

    let plant = engine.plant();

    // Front 15..22 faces south, left 23.. west, right east; each vertical.
    let planes: Vec<(f64, f64)> = plant
        .modules
        .iter()
        .map(|module| (module.plane.tilt, module.plane.azimuth))
        .collect();

    assert_eq!(planes.len(), 7 + 2 + 2);
    assert!(planes[..7].iter().all(|&plane| plane == (90.0, 0.0)));
    assert!(planes[7..9].iter().all(|&plane| plane == (90.0, 90.0)));
    assert!(planes[9..].iter().all(|&plane| plane == (90.0, -90.0)));
}

fn row_on(side: &str, start: [f64; 2], end: [f64; 2]) -> Value {
    json!({
        "op": "layRow", "face": BALCONY, "side": side, "start": start, "end": end,
        "orientation": "portrait"
    })
}

fn across(engine: &Engine, id: u64) -> Value {
    micro(&read(engine, id)["at"])
}

#[test]
fn a_drag_lays_a_row_along_the_side_each_module_2_cm_past_the_last_from_its_floor() {
    let mut engine = hung();

    // Dragged along x at z 9.2, the front's across; the press centres the first module under it
    // at 0.3 m, its corner on the whole centimetre at 0.1, and the 0.9 m drag holds 3 pitches.
    let answer = apply(&mut engine, &row_on("front", [2.3, 9.2], [3.5, 9.5])).unwrap();

    assert_eq!(answer.created, (15..=18).map(Id).collect::<Vec<_>>());
    assert_eq!(
        (16..=18).map(|id| across(&engine, id)).collect::<Vec<_>>(),
        [0.1, 0.52, 0.94].map(|along| json!([along, 0.0]))
    );

    // The right side: across runs back from the front, so a press 0.3 m from it is across 0.3.
    let tapped = apply(&mut engine, &row_on("right", [5.0, 8.9], [5.0, 8.9])).unwrap();

    assert_eq!(tapped.created, [Id(19), Id(20)]);
    assert_eq!(across(&engine, 20), json!([0.1, 0.0]));
    super::reloads(&engine);
}

#[test]
fn a_module_taller_than_the_railing_past_the_sides_end_or_over_another_is_refused_naming_them() {
    let mut engine = hung();

    // Type 13 is 0.8 m tall: a second balcony's railing 0.5 m high is too low for it.
    apply(&mut engine, &balcony(8, 6.0, &json!({"railing": 0.5}))).unwrap();
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "fillFace", "face": 15, "side": "front", "orientation": "portrait"})
        ),
        refused(Code::NoRoom, &[15])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({
                "op": "layRow", "face": 15, "side": "front", "start": [7.0, 9.2], "end": [7.0, 9.2],
                "orientation": "portrait"
            })
        ),
        refused(Code::OffRailing, &[17, 15])
    );

    // Past the front's far end: 2.95 m along a side 3 m long.
    assert_eq!(
        apply(&mut engine, &row_on("front", [4.95, 9.2], [4.95, 9.2])),
        refused(Code::OffRailing, &[17, 14])
    );

    // Over another: 2 cm between two modules, never less.
    apply(&mut engine, &row_on("front", [2.3, 9.2], [2.3, 9.2])).unwrap();
    assert_eq!(
        apply(&mut engine, &row_on("front", [2.4, 9.2], [2.4, 9.2])),
        refused(Code::OverlappingModule, &[18, 17])
    );
    // Not on a balcony at all: a wall item that is none, or an id the scene lacks.
    assert_eq!(
        apply(
            &mut engine,
            &json!({
                "op": "layRow", "face": 2, "side": "front", "start": [0.0, 0.0], "end": [0.0, 0.0]
            })
        ),
        refused(Code::WrongKind, &[2])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({
                "op": "layRow", "face": 999, "side": "front", "start": [0.0, 0.0], "end": [0.0, 0.0]
            })
        ),
        refused(Code::UnknownId, &[999])
    );
}

#[test]
fn a_landing_is_where_a_tap_on_the_side_would_lay_its_module_and_edits_nothing() {
    let engine = hung();
    let before = engine.save().unwrap();
    let landed = |side, at: [f64; 2]| {
        let asked = Landing {
            face: Id(BALCONY),
            side: Some(side),
            at,
            orientation: None,
        };

        micro(&serde_json::to_value(engine.landing(&asked).unwrap()).unwrap())
    };

    assert_eq!(
        landed(Side::Front, [2.3, 9.2]),
        micro(&json!({
            "corner": [2.1, 2.8, 9.22], "across": [0.4, 0.0, 0.0], "up": [0.0, 0.8, 0.0]
        }))
    );
    // Past the side's end: where it would land, and why it would not.
    assert_eq!(
        landed(Side::Front, [4.95, 9.2])["refused"],
        json!({"code": "off_railing", "ids": [14]})
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn modules_move_along_their_side_and_never_leave_it() {
    let mut engine = hung();

    apply(&mut engine, &row_on("front", [2.3, 9.2], [2.3, 9.2])).unwrap();

    // 0.5 m along x and 0.7 m out: only the way along the side counts, and the module keeps its
    // floor.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [16], "offset": [0.5, 0.7]}),
    )
    .unwrap();
    assert_eq!(across(&engine, 16), json!([0.6, 0.0]));

    // Along a side that runs out from the wall, the way out counts instead.
    apply(&mut engine, &row_on("left", [2.0, 8.3], [2.0, 8.3])).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [18], "offset": [-0.9, 0.3]}),
    )
    .unwrap();
    assert_eq!(across(&engine, 18), json!([0.4, 0.0]));

    // Past an end it is refused, and nothing moves.
    let before = engine.save().unwrap();

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [16], "offset": [9.0, 0.0]})
        ),
        refused(Code::OffRailing, &[16, 14])
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn modules_on_a_railing_are_wired_unwired_and_run_their_line_straight_down() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();
    apply(&mut engine, &string("Brüstung")).unwrap();
    apply(
        &mut engine,
        &json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
            "place": {"part": 2, "edge": 8, "offset": 0.5}
        }),
    )
    .unwrap();

    // Wired by hand into string 23, its plane is the railing's: vertical, facing south.
    apply(&mut engine, &set(23, "device", &json!(7))).unwrap();

    let wired = apply(&mut engine, &wire(&[17, 16], &json!(23))).unwrap();

    assert_eq!(read(&engine, 23)["modules"], json!([17, 16]));
    let strings = json!(engine.strings());

    assert_eq!(
        (strings[0]["tilt"].as_f64(), strings[0]["azimuth"].as_f64()),
        (Some(90.0), Some(0.0))
    );

    // Its line runs from its first module's middle straight down to the ground.
    let [line] = wired
        .lines
        .iter()
        .map(|line| json!(line))
        .collect::<Vec<_>>()
        .try_into()
        .unwrap();
    let run: Vec<[f64; 3]> = line["points"]
        .as_array()
        .unwrap()
        .iter()
        .map(|at| [0, 1, 2].map(|axis| at[axis].as_f64().unwrap()))
        .collect();

    assert!(run.len() >= 2, "{run:?}");
    assert!((run[0][0] - 2.62).abs() < 1e-9 && (run[0][1] - 3.2).abs() < 1e-9);
    assert!((run[0][2] - 9.22).abs() < 1e-9);
    assert_eq!((run[1][0], run[1][2]), (run[0][0], run[0][2]));
    assert!((run[1][1] - 0.02).abs() < 1e-9);

    apply(&mut engine, &unwire(&[17, 16])).unwrap();
    assert_eq!(read(&engine, 23)["modules"], json!([]));
}

#[test]
fn auto_stringing_takes_a_railing_side_as_it_takes_a_face() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();

    let strung = apply(
        &mut engine,
        &json!({"op": "autoString", "face": BALCONY, "side": "front"}),
    )
    .unwrap();
    let [made] = strung.created[..] else {
        panic!("one string: {:?}", strung.created)
    };

    assert_eq!(
        read(&engine, made.0)["modules"],
        json!([16, 17, 18, 19, 20, 21, 22])
    );
}

fn resized(handle: &str, value: f64) -> Value {
    json!({"op": "resize", "id": BALCONY, "handle": handle, "value": value})
}

fn ids(of: &[u64]) -> Vec<Id> {
    of.iter().copied().map(Id).collect()
}

#[test]
fn a_balcony_moved_carries_its_field() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [BALCONY], "offset": [1.0, 0.0], "up": -0.5}),
    )
    .unwrap();

    assert_eq!(micro(&read(&engine, 16)["corner"]), json!([3.0, 2.3, 9.22]));
    assert_eq!(engine.unplaced().unwrap(), []);
}

#[test]
fn a_balcony_made_narrower_shallower_or_lower_flags_the_modules_that_no_longer_fit() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();
    apply(&mut engine, &fill("left")).unwrap();

    // 2 m wide: the front's modules from 1.68 m on reach past its end.
    apply(&mut engine, &resized("width", 2.0)).unwrap();
    assert_eq!(engine.unplaced().unwrap(), ids(&[20, 21, 22]));
    engine.undo().unwrap();
    assert_eq!(engine.unplaced().unwrap(), []);

    // 0.6 m out: the left's second module reaches to 0.82 m.
    apply(&mut engine, &resized("depth", 0.6)).unwrap();
    assert_eq!(engine.unplaced().unwrap(), ids(&[25]));
    engine.undo().unwrap();

    // A railing 0.7 m high is lower than every module, 0.8 m; a railing of 0 holds none.
    apply(&mut engine, &resized("railing", 0.7)).unwrap();
    assert_eq!(
        engine.unplaced().unwrap(),
        ids(&[16, 17, 18, 19, 20, 21, 22, 24, 25])
    );
    assert_eq!(read(&engine, 16)["needsNewPlace"], json!(true));
    engine.undo().unwrap();
    apply(&mut engine, &resized("railing", 0.0)).unwrap();
    assert_eq!(
        engine.unplaced().unwrap(),
        ids(&[16, 17, 18, 19, 20, 21, 22, 24, 25])
    );
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
    super::reloads(&engine);
}

#[test]
fn a_balcony_deleted_leaves_its_field_needing_a_new_place_and_a_copy_leaves_it_out() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();

    let copy = apply(&mut engine, &json!({"op": "duplicate", "ids": [BALCONY]})).unwrap();

    assert_eq!(copy.created, [Id(23)]);
    assert_eq!(
        engine
            .elements()
            .iter()
            .filter(|element| element.kind == crate::Kind::ModuleField)
            .count(),
        1
    );

    apply(&mut engine, &json!({"op": "delete", "ids": [BALCONY]})).unwrap();
    assert_eq!(
        engine.unplaced().unwrap(),
        ids(&[16, 17, 18, 19, 20, 21, 22])
    );
    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
    super::reloads(&engine);

    // The field and its modules are deleted as any: by the field's id.
    apply(&mut engine, &json!({"op": "delete", "ids": [15]})).unwrap();
    assert_eq!(engine.unplaced().unwrap(), []);
}

fn struck(engine: &Engine, origin: [f64; 3], direction: [f64; 3]) -> crate::Hit {
    engine
        .pick(&crate::Ray { origin, direction })
        .unwrap()
        .unwrap()
}

#[test]
fn a_ray_strikes_a_module_hung_on_a_railing_naming_its_field_and_a_balcony_naming_its_side() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();

    // The module's middle, from the south, outside the railing.
    let module = struck(&engine, [2.2, 3.2, 20.0], [0.0, 0.0, -1.0]);

    assert_eq!(
        (module.id, module.kind, module.field, module.side),
        (Id(16), crate::Struck::Module, Some(Id(15)), None)
    );

    // Where no module hangs, the balcony: its front from the south, its left from the west, its
    // right from the east; its slab from below names none.
    let balcony = |origin, direction| {
        let hit = struck(&engine, origin, direction);

        (hit.id, hit.kind, hit.side)
    };
    let (kind, id) = (crate::Struck::Balcony, Id(BALCONY));

    assert_eq!(
        balcony([2.2, 3.7, 20.0], [0.0, 0.0, -1.0]),
        (id, kind, Some(Side::Front))
    );
    assert_eq!(
        balcony([-5.0, 3.3, 8.6], [1.0, 0.0, 0.0]),
        (id, kind, Some(Side::Left))
    );
    assert_eq!(
        balcony([15.0, 3.3, 8.6], [-1.0, 0.0, 0.0]),
        (id, kind, Some(Side::Right))
    );
    assert_eq!(balcony([3.5, -5.0, 8.6], [0.0, 1.0, 0.0]), (id, kind, None));
}

#[test]
fn a_wall_deleted_leaves_the_field_on_its_balcony_needing_a_new_place() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();
    apply(&mut engine, &json!({"op": "delete", "ids": [8]})).unwrap();

    assert_eq!(read(&engine, 15)["needsNewPlace"], json!(true));
    assert_eq!(
        engine.unplaced().unwrap(),
        ids(&[16, 17, 18, 19, 20, 21, 22])
    );
    super::reloads(&engine);
}

#[test]
fn elements_list_the_field_and_its_modules_with_the_part_their_balcony_stands_on() {
    let mut engine = hung();

    apply(&mut engine, &fill("left")).unwrap();

    let listed: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| matches!(element.kind, crate::Kind::ModuleField | crate::Kind::Module))
        .map(|element| (element.id, element.kind, element.part, element.field))
        .collect();

    assert_eq!(
        listed,
        [
            (Id(15), crate::Kind::ModuleField, Some(Id(2)), None),
            (Id(16), crate::Kind::Module, Some(Id(2)), Some(Id(15))),
            (Id(17), crate::Kind::Module, Some(Id(2)), Some(Id(15))),
        ]
    );
}

#[test]
fn an_optimizer_attaches_to_modules_on_a_railing_as_to_modules_on_a_roof_face() {
    let mut engine = hung();

    apply(&mut engine, &fill("front")).unwrap();
    apply(&mut engine, &optimizer_type("T", 2)).unwrap();

    // The type is 23; its devices 24 and on, the modules in the order given.
    let answer = apply(&mut engine, &attach(&[17, 16], 23)).unwrap();

    assert_eq!(answer.created, [Id(24)]);
    assert_eq!(read(&engine, 24)["modules"], json!([17, 16]));
    assert_eq!(engine.kept(), engine.fresh());
    super::reloads(&engine);
}
