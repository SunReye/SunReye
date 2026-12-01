//! Equipment objects on the ground (ADR 34, 35, #981): one of each kind for a device standing on
//! the ground at its kind's usual size, its middle at a place and turned, added, read, picked,
//! listed, moved, turned, saved and refused.
//!
//! The Satteldach of `placed` is 10 m along x and 8 m along z from the origin, its eaves 3 m and
//! its ridge 7 m high.

use serde_json::{Value, json};

use super::equipment::inverter;
use super::obstacles::saved;
use super::openings::{apply, read, refused};
use super::pick::down;
use super::set::set;
use super::{placed, reloads};
use crate::{Code, Engine, Finish, Id, ReadyRoof};

/// An inverter for `device` with its middle at `place`: a ground spot or the free ground
/// nearest a point.
pub(super) fn grounded(device: u32, place: &Value) -> Value {
    json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "inverter", "device": device},
        "place": place,
    })
}

#[test]
fn an_inverter_stands_on_the_ground_at_a_ground_spot_in_its_usual_size() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();
    let derived = read(&engine, 1);

    assert_eq!(answer.created, [Id(1)]);
    assert!(answer.changed.meshes.contains_key(&Id(1)));
    assert_eq!(
        derived,
        json!({
            "kind": "groundEquipment",
            "equipment": "inverter",
            "device": 7,
            "middle": [5.0, 5.0],
            "rotation": 0.0,
            "width": 0.5,
            "height": 0.7,
            "depth": 0.2,
            "along": [1.0, 0.0],
            // 1 m above its top, over its middle.
            "label": [5.0, 1.7, 5.0],
            "needsNewPlace": false,
        })
    );
    assert_eq!(
        saved(&engine),
        json!([{"kind": "equipment", "id": 1, "equipment": "inverter", "device": 7,
            "middle": [5.0, 5.0], "rotation": 0.0}])
    );
    reloads(&engine);
}

#[test]
fn one_object_per_device_and_kind_holds_across_wall_and_ground() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &inverter(7, 1)).unwrap();
    let hung = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &grounded(7, &json!({"ground": [-5.0, -5.0]}))),
        refused(Code::DevicePlaced, &[13])
    );
    assert_eq!(engine.save().unwrap(), hung);

    apply(&mut engine, &grounded(8, &json!({"ground": [-5.0, -5.0]}))).unwrap();

    assert_eq!(
        apply(&mut engine, &inverter(8, 1)),
        refused(Code::DevicePlaced, &[14])
    );

    // A document holding both for one device is refused, naming the later.
    let both = engine
        .save()
        .unwrap()
        .replace(r#""device":8"#, r#""device":7"#);

    assert_eq!(
        Engine::default().load(&both).map(|_| ()),
        Err(crate::Refusal {
            code: Code::DevicePlaced,
            ids: vec![Id(14)]
        })
    );
}

#[test]
fn a_ray_strikes_one_on_the_ground_and_the_elements_list_it_with_its_device() {
    let mut engine = Engine::default();

    apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();
    let hit = engine.pick(&down(5.0, 5.0)).unwrap().unwrap();

    assert_eq!((json!(hit.kind), hit.id), (json!("inverter"), Id(1)));
    assert_eq!(
        json!(engine.elements()),
        json!([{"id": 1, "kind": "inverter", "building": 1, "device": 7}])
    );
}

#[test]
fn delete_removes_one_on_the_ground_and_one_step_undoes_it() {
    let mut engine = Engine::default();

    apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();
    let stood = engine.save().unwrap();
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert_eq!(answer.deleted, [Id(1)]);
    assert_eq!(engine.elements(), []);
    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), stood);
}

#[test]
fn duplicate_leaves_one_on_the_ground_out_alone_and_beside_another_ground_item() {
    let mut engine = Engine::default();

    apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "add", "object": {"kind": "carPlace"}, "place": {"ground": [-5.0, 5.0]}}),
    )
    .unwrap();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(engine.save().unwrap(), before);

    // Beside another, it is left out of the copy: the car place alone is duplicated.
    let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": [2, 1]})).unwrap();
    let stored = saved(&engine);
    let kinds: Vec<&str> = stored
        .as_array()
        .unwrap()
        .iter()
        .map(|on| on["kind"].as_str().unwrap())
        .collect();

    assert_eq!(answer.created.len(), 1);
    assert_eq!(kinds, ["equipment", "carPlace", "carPlace"]);
}

#[test]
fn move_and_rotate_carry_and_turn_one_on_the_ground_each_one_step() {
    let mut engine = Engine::default();

    apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [1.0, -2.0]}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [6.0, 3.0], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(saved(&engine)[0]["middle"], json!([6.0, 3.0]));
    assert_eq!(saved(&engine)[0]["rotation"], json!(90.0));
    assert_eq!(read(&engine, 1)["along"], json!([0.0, 1.0]));
    reloads(&engine);
    engine.undo().unwrap();
    assert_eq!(saved(&engine)[0]["rotation"], json!(0.0));
}

#[test]
fn one_may_not_stand_inside_a_building_s_wall_line_refused_with_its_id() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 4.0]}))),
        refused(Code::InsideBuilding, &[1])
    );
    // Against the west wall, its 50 cm width from x = -0.5 to 0: it stands.
    apply(&mut engine, &grounded(7, &json!({"ground": [-0.25, 4.0]}))).unwrap();
    let before = engine.save().unwrap();

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13], "offset": [0.3, 0.0]}),
        ),
        refused(Code::InsideBuilding, &[13])
    );
    // Turned three quarters about a point 1 m north of it, it lands 1 m inside the house.
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "rotate", "ids": [13], "centre": [-0.25, 3.0], "angle": 270.0}),
        ),
        refused(Code::InsideBuilding, &[13])
    );
    assert_eq!(engine.save().unwrap(), before);
}

/// A building moved onto one, or a document holding one inside a building, is not refused: the
/// object, the grid object too, needs a new place, derived on read, and Save goes on (#982).
#[test]
fn one_a_building_is_moved_onto_needs_a_new_place_and_saves() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    // Against the west wall, and the grid object moved, so stored, 1 m west of it.
    apply(&mut engine, &grounded(7, &json!({"ground": [-0.25, 4.0]}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [0], "offset": [0.0, 0.0]}),
    )
    .unwrap();
    let grid = read(&engine, 0)["middle"].clone();
    let to = [
        -1.5 - grid[0].as_f64().unwrap(),
        6.0 - grid[1].as_f64().unwrap(),
    ];
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [0], "offset": to}),
    )
    .unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    assert_eq!(read(&engine, 0)["needsNewPlace"], json!(false));

    // The house moved 2 m west stands over both.
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [-2.0, 0.0]}),
    )
    .unwrap();

    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 0)["needsNewPlace"], json!(true));
    assert_eq!(engine.unplaced().unwrap(), []);

    let mut loaded = Engine::default();
    let answer = loaded.load(&engine.save().unwrap()).unwrap();

    assert_eq!(read(&loaded, 13)["needsNewPlace"], json!(true));
    assert_eq!(
        serde_json::to_value(&answer.changed.derived[&Id(13)]).unwrap()["needsNewPlace"],
        json!(true)
    );
}

#[test]
fn added_from_a_list_it_stands_on_the_free_ground_nearest_the_point_clear_of_the_house() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &grounded(7, &json!({"near": [5.0, 4.0]}))).unwrap();
    let stood = read(&engine, 13);
    let [x, z] = [0, 1].map(|at| stood["middle"][at].as_f64().unwrap());

    // Out of the house's wall line, and its overhang, to one side.
    assert!(
        !(-0.6..=10.6).contains(&x) || !(-0.6..=8.6).contains(&z),
        "{stood}"
    );
}

#[test]
fn one_on_the_ground_is_never_resized_and_shades_nothing() {
    let mut engine = Engine::default();

    apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 5.0]}))).unwrap();

    assert_eq!(
        engine.apply(&super::resize::resize(
            r#""id":1,"handle":"width","value":0.8"#
        )),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(engine.shading().unwrap().faces.len(), 0);
}

#[test]
fn each_kind_stands_on_the_ground_at_its_usual_size_drawn_as_on_a_wall() {
    // Width, height, depth, and whether its front has glass (ADR 35).
    let kinds = [
        ("inverter", [0.5, 0.7, 0.2], false),
        ("battery", [0.6, 1.0, 0.25], false),
        ("meter", [0.3, 0.45, 0.15], true),
        ("wallbox", [0.3, 0.4, 0.15], true),
    ];

    for (kind, [width, height, depth], glass) in kinds {
        let mut engine = Engine::default();
        let add = json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": kind, "device": 7},
            "place": {"ground": [0.0, 0.0]},
        });
        let answer = apply(&mut engine, &add).unwrap();
        let mesh = &answer.changed.meshes[&Id(1)];
        let tallest = mesh
            .positions
            .iter()
            .skip(1)
            .step_by(3)
            .fold(0.0, |most, y| y.max(most));

        assert_eq!(
            [
                &read(&engine, 1)["width"],
                &read(&engine, 1)["height"],
                &read(&engine, 1)["depth"]
            ],
            [&json!(width), &json!(height), &json!(depth)],
            "{kind}"
        );
        assert!(
            (f64::from(tallest) - height).abs() < 1e-6,
            "{kind}: {tallest}"
        );
        assert_eq!(
            mesh.finishes.iter().any(|run| run.finish == Finish::Glass),
            glass,
            "{kind}"
        );
    }
}

#[test]
fn a_hybrid_s_inverter_on_a_wall_and_its_battery_on_the_ground_both_stand() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let battery = json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "battery", "device": 7},
        "place": {"ground": [-5.0, -5.0]},
    });

    apply(&mut engine, &inverter(7, 1)).unwrap();
    apply(&mut engine, &battery).unwrap();

    assert_eq!(read(&engine, 14)["kind"], json!("groundEquipment"));
    reloads(&engine);
}

#[test]
fn under_an_open_part_s_roof_it_is_inside_its_building_too() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[2], "open", Some("true")).unwrap();

    assert_eq!(
        apply(&mut engine, &grounded(7, &json!({"ground": [5.0, 4.0]}))),
        refused(Code::InsideBuilding, &[1])
    );
}
