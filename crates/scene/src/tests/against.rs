//! A ready roof against another building (ADR 30, *Against a building*, #1036): wall on wall, it
//! is refused with a code of its own that asks where it belongs, and placed again either as a
//! building of its own or as a part of the building it stands against.

use serde_json::{Value, json};

use crate::{Answer, Code, Derived, Engine, Id, Operation, Refusal};

/// An operation as a host sends it.
fn operation(call: &Value) -> Operation {
    serde_json::from_value(call.clone()).unwrap()
}

fn apply(engine: &mut Engine, call: &Value) -> Result<Answer, Refusal> {
    engine.apply(&operation(call))
}

/// A Satteldach 10 m by 8 m from the origin, turned `turn` degrees: building 1, its north-west,
/// south-west, south-east and north-east corners points 3 to 6.
fn house(turn: f64) -> Engine {
    let mut engine = Engine::default();
    let call = json!({
        "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8,
        "eaveHeight": 3, "pitch": 35, "turn": turn
    });

    apply(&mut engine, &call).unwrap();

    engine
}

/// The plan place of point `id`.
fn place(engine: &Engine, id: u64) -> [f64; 2] {
    let reading = engine.read(&[Id(id)]).unwrap();
    let Derived::Point { x, z } = reading.derived[&Id(id)] else {
        panic!("{id} is no point");
    };

    [x, z]
}

/// A Flachdach 4 m wide whose west wall is the house's east wall, from its north-east corner to
/// its south-east one, turned as the house is: what the editor sends for a rectangle drawn on
/// that wall.
fn garage(engine: &Engine, turn: f64) -> Value {
    let [north, south] = [place(engine, 6), place(engine, 5)];

    json!({
        "op": "placeRoof", "roof": "flachdach", "corner": north, "width": 4,
        "depth": (south[0] - north[0]).hypot(south[1] - north[1]), "eaveHeight": 2.5,
        "turn": turn
    })
}

fn buildings(engine: &Engine) -> Vec<Value> {
    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"].as_array().unwrap().clone()
}

#[test]
fn a_ready_roof_wall_on_wall_with_another_building_asks_where_it_belongs() {
    for turn in [0.0, 30.0, 217.0] {
        let mut engine = house(turn);
        let before = engine.save().unwrap();
        let call = garage(&engine, turn);

        assert_eq!(
            apply(&mut engine, &call),
            Err(Refusal {
                code: Code::AgainstBuilding,
                ids: vec![Id(1)]
            }),
            "turned {turn}°"
        );
        assert_eq!(engine.save().unwrap(), before);
    }
}

#[test]
fn against_the_building_it_names_it_stands_as_a_building_of_its_own_keeping_its_arguments() {
    let mut engine = house(30.0);
    let mut call = garage(&engine, 30.0);

    call["against"] = json!({"building": 1, "join": false});
    apply(&mut engine, &call).unwrap();

    let saved = buildings(&engine);

    assert_eq!(saved.len(), 2);
    assert_eq!(saved[1]["recipe"]["roof"], "flachdach");
    assert!(saved[1]["recipe"].get("against").is_none(), "{}", saved[1]);
    assert!(saved[0]["recipe"].is_object());
}

#[test]
fn joined_it_is_a_part_of_that_building_standing_against_it_without_an_overhang() {
    let mut engine = house(30.0);
    let mut call = garage(&engine, 30.0);

    call["against"] = json!({"building": 1, "join": true});

    let answer = apply(&mut engine, &call).unwrap();
    let saved = buildings(&engine);
    let parts = saved[0]["parts"].as_array().unwrap();

    assert_eq!(saved.len(), 1);
    assert_eq!(parts.len(), 2);
    // A part more is no roof the house's arguments make.
    assert!(saved[0].get("recipe").is_none(), "{}", saved[0]);
    // Its west side lies on the house's east wall: a step, no overhang.
    assert_eq!(parts[1]["wallLine"][0]["overhang"], 0.0);
    assert_eq!(parts[1]["wallLine"][1]["overhang"], 0.3);
    assert!(
        answer
            .created
            .contains(&Id(parts[1]["id"].as_u64().unwrap()))
    );

    engine.undo().unwrap();

    assert_eq!(buildings(&engine)[0]["parts"].as_array().unwrap().len(), 1);
}

#[test]
fn against_names_only_the_building_it_stands_against() {
    let mut engine = house(0.0);
    let mut call = garage(&engine, 0.0);

    call["against"] = json!({"building": 7, "join": false});

    assert_eq!(
        apply(&mut engine, &call),
        Err(Refusal {
            code: Code::AgainstBuilding,
            ids: vec![Id(1)]
        })
    );
}

#[test]
fn ground_shared_or_a_corner_alone_is_touching_whatever_it_is_against() {
    let mut engine = house(0.0);
    let into = json!({"building": 1, "join": true});
    let across = json!({
        "op": "placeRoof", "roof": "flachdach", "corner": [8, 2], "width": 4, "depth": 4,
        "eaveHeight": 2.5, "against": into
    });
    let corner = json!({
        "op": "placeRoof", "roof": "flachdach", "corner": [10, 8], "width": 4, "depth": 4,
        "eaveHeight": 2.5, "against": into
    });
    let touching = Err(Refusal {
        code: Code::TouchingBuilding,
        ids: vec![Id(1)],
    });

    assert_eq!(apply(&mut engine, &across), touching);
    assert_eq!(apply(&mut engine, &corner), touching);
}

#[test]
fn a_document_whose_ready_roof_keeps_an_against_is_refused() {
    let mut engine = house(0.0);
    let mut call = garage(&engine, 0.0);

    call["against"] = json!({"building": 1, "join": false});
    apply(&mut engine, &call).unwrap();

    let saved = engine.save().unwrap();
    let broken = saved.replacen(
        r#""roof":"flachdach","#,
        r#""roof":"flachdach","against":{"building":1,"join":false},"#,
        1,
    );

    assert_ne!(broken, saved);
    assert_eq!(
        Engine::default().load(&broken),
        Err(Refusal {
            code: Code::MalformedDocument,
            ids: vec![Id(13)]
        })
    );
}

#[test]
fn standing_on_its_own_against_it_it_reshapes_and_moves_off_but_not_back() {
    let mut engine = house(0.0);
    let mut call = garage(&engine, 0.0);

    call["against"] = json!({"building": 1, "join": false});
    apply(&mut engine, &call).unwrap();

    // Already against the house: an edit that leaves it there is no new touch.
    apply(
        &mut engine,
        &json!({"op": "reshape", "building": 13, "roof": "pultdach"}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [13], "offset": [1.0, 0.0]}),
    )
    .unwrap();

    // Moved back against it, it touches again: a Move keeps the touching rules.
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "move", "ids": [13], "offset": [-1.0, 0.0]}),
        )
        .map(|_| ())
        .map_err(|refusal| refusal.code),
        Err(Code::TouchingBuilding)
    );
}

#[test]
fn either_answer_saves_and_loads() {
    for join in [false, true] {
        let mut engine = house(30.0);
        let mut call = garage(&engine, 30.0);

        call["against"] = json!({"building": 1, "join": join});
        apply(&mut engine, &call).unwrap();

        let saved = engine.save().unwrap();
        let mut loaded = Engine::default();

        loaded.load(&saved).unwrap();

        assert_eq!(loaded.save().unwrap(), saved, "join {join}");
    }
}

#[test]
fn standing_against_it_a_move_or_a_resize_into_it_is_refused() {
    let mut engine = house(0.0);
    let mut call = garage(&engine, 0.0);

    call["against"] = json!({"building": 1, "join": false});
    apply(&mut engine, &call).unwrap();

    let into = json!({"op": "move", "ids": [13], "offset": [-1.0, 0.0]});

    assert_eq!(
        apply(&mut engine, &into)
            .map(|_| ())
            .map_err(|refusal| refusal.code),
        Err(Code::TouchingBuilding)
    );
}
