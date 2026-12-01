//! Templates (ADR 35): a starting scene's buildings, each made by a generator whose recipe it
//! keeps.

use serde_json::{Value, json};

use super::r#move::moved;
use super::resize::resize;
use super::{close, corners, face, heights, reloads};
use crate::{Answer, Code, Engine, Id, Operation, Refusal};

fn template(name: &str, corner: [f64; 2], turn: f64) -> Operation {
    serde_json::from_value(
        json!({"op": "placeTemplate", "template": name, "corner": corner, "turn": turn}),
    )
    .unwrap()
}

/// An engine with the template `name` placed, its corner at the origin.
fn placed(name: &str) -> (Engine, Answer) {
    let mut engine = Engine::default();
    let answer = engine.apply(&template(name, [0.0, 0.0], 0.0)).unwrap();

    (engine, answer)
}

/// The saved buildings.
fn buildings(engine: &Engine) -> Vec<Value> {
    let saved: Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"].as_array().unwrap().clone()
}

/// The one building's recipe, without its top: the engine works that out from a pitch.
fn recipe(engine: &Engine) -> Value {
    let buildings = buildings(engine);
    let mut recipe = buildings[0]["recipe"].clone();

    assert_eq!(buildings.len(), 1);
    recipe.as_object_mut().unwrap().remove("top");

    recipe
}

#[test]
fn a_detached_house_is_a_satteldach_ten_by_eight_metres_that_keeps_its_recipe() {
    let (engine, answer) = placed("detachedHouse");

    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "readyRoof", "roof": "satteldach", "corner": [0.0, 0.0],
            "width": 10.0, "depth": 8.0, "eaveHeight": 3.0, "turn": 0.0,
        })
    );
    // Its main eave is the south one: face 11 rises from the south edge, 8, at 35°. Its
    // openings come after the grid object and its own twelve elements.
    assert_eq!(answer.created[..13], (0..13).map(Id).collect::<Vec<_>>());
    close(face(&answer.changed, 11).0, 35.0);
    close(face(&answer.changed, 12).0, 35.0);
    close(heights(&answer.changed, 2).0, 3.0);
    reloads(&engine);
}

#[test]
fn a_bungalow_is_a_flachdach_twelve_by_ten_metres() {
    let (engine, answer) = placed("bungalow");

    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "readyRoof", "roof": "flachdach", "corner": [0.0, 0.0],
            "width": 12.0, "depth": 10.0, "eaveHeight": 3.0, "turn": 0.0,
        })
    );
    close(face(&answer.changed, 11).0, 0.0);
    assert_eq!(heights(&answer.changed, 2), (3.0, 3.0));
}

#[test]
fn a_house_with_a_hip_roof_is_a_walmdach_eleven_by_nine_metres() {
    let (engine, answer) = placed("hipRoofHouse");

    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "readyRoof", "roof": "walmdach", "corner": [0.0, 0.0],
            "width": 11.0, "depth": 9.0, "eaveHeight": 5.5, "turn": 0.0,
        })
    );

    for id in 11..15 {
        close(face(&answer.changed, id).0, 25.0);
    }
}

#[test]
fn a_terrace_end_is_a_satteldach_six_metres_wide_and_ten_deep_two_storeys_high() {
    let (engine, answer) = placed("terraceEnd");

    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "readyRoof", "roof": "satteldach", "corner": [0.0, 0.0],
            "width": 6.0, "depth": 10.0, "eaveHeight": 6.0, "turn": 0.0,
        })
    );
    close(face(&answer.changed, 11).0, 40.0);
    close(face(&answer.changed, 12).0, 40.0);
}

/// tan 35°.
const SLOPE: f64 = 0.700_207_538_209_709_7;

#[test]
fn an_l_house_is_one_building_of_a_gabled_house_and_a_lower_wing_south_of_its_east_half() {
    let (engine, answer) = placed("lHouse");
    let house = &buildings(&engine)[0];

    // The grid object, its own 23 elements, then its openings.
    assert_eq!(answer.created[..24], (0..24).map(Id).collect::<Vec<_>>());
    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "lHouse", "corner": [0.0, 0.0], "width": 12.0, "depth": 12.0,
            "eaveHeight": 5.5, "turn": 0.0,
        })
    );
    // The house over the north two thirds, part 2; the wing south of its east half, part 13.
    assert_eq!(
        house["points"],
        json!([
            {"id": 3, "x": 0.0, "z": 0.0}, {"id": 4, "x": 0.0, "z": 8.0},
            {"id": 5, "x": 12.0, "z": 8.0}, {"id": 6, "x": 12.0, "z": 0.0},
            {"id": 14, "x": 6.0, "z": 8.0}, {"id": 15, "x": 6.0, "z": 12.0},
            {"id": 16, "x": 12.0, "z": 12.0}, {"id": 17, "x": 12.0, "z": 8.0},
        ])
    );
    // The house's eaves south and north; the wing's west and east, and no overhang where it
    // stands on the house's wall.
    assert_eq!(
        house["parts"][0]["wallLine"],
        json!([
            {"edge": 7, "overhang": 0.3}, {"edge": 8, "overhang": 0.5},
            {"edge": 9, "overhang": 0.3}, {"edge": 10, "overhang": 0.5},
        ])
    );
    assert_eq!(
        house["parts"][1]["wallLine"],
        json!([
            {"edge": 18, "overhang": 0.5}, {"edge": 19, "overhang": 0.3},
            {"edge": 20, "overhang": 0.5}, {"edge": 21, "overhang": 0.0},
        ])
    );

    // The house's ridge lies 4 m in from its eaves at 35°: it rises 4 tan 35°. The wing's
    // lies 3 m in from its own, a quarter of that rise under the house's eaves.
    close(heights(&answer.changed, 2).0, 5.5);
    close(heights(&answer.changed, 2).1, 5.5 + 4.0 * SLOPE);
    close(heights(&answer.changed, 13).1, 5.5 - SLOPE);
    close(heights(&answer.changed, 13).0, 5.5 - SLOPE - 3.0 * SLOPE);

    for id in [11, 12, 22, 23] {
        close(face(&answer.changed, id).0, 35.0);
    }

    reloads(&engine);
}

#[test]
fn an_l_houses_wing_ends_under_the_houses_overhang() {
    let (_, answer) = placed("lHouse");
    // The house's south face, 11, reaches 0.5 m past its wall all along it; the wing's roof
    // starts at that wall and lies under the overhang's edge there.
    let south = corners(&answer.changed.meshes[&Id(11)]);
    let edge: Vec<[i64; 3]> = south.into_iter().filter(|at| at[2] == 8500).collect();
    let wing = [22, 23].map(|id| corners(&answer.changed.meshes[&Id(id)]));

    assert_eq!(edge.iter().map(|at| at[0]).min(), Some(-300));
    assert_eq!(edge.iter().map(|at| at[0]).max(), Some(12300));
    assert!(wing.iter().flatten().all(|at| at[2] >= 8000));
    assert!(
        wing.iter()
            .flatten()
            .all(|at| edge.iter().all(|over| at[1] < over[1]))
    );
}

fn sized(engine: &mut Engine, call: &str) -> Result<Answer, Refusal> {
    engine.apply(&resize(call))
}

#[test]
fn an_l_house_is_made_again_from_its_recipe_when_a_side_of_its_rectangle_is_pulled() {
    let (mut engine, _) = placed("lHouse");

    // The wing's south edge 3 m out, then the house's west edge 2 m out: 14 m by 15 m.
    let deeper = sized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":19,"value":3.0"#,
    )
    .unwrap();
    let wider = sized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":7,"value":2.0"#,
    )
    .unwrap();

    assert_eq!((&deeper.created, &deeper.deleted), (&vec![], &vec![]));
    assert_eq!((&wider.created, &wider.deleted), (&vec![], &vec![]));
    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "lHouse", "corner": [-2.0, 0.0], "width": 14.0, "depth": 15.0,
            "eaveHeight": 5.5, "turn": 0.0,
        })
    );
    // The house over the north two thirds, the wing south of its east half.
    assert_eq!(
        buildings(&engine)[0]["points"],
        json!([
            {"id": 3, "x": -2.0, "z": 0.0}, {"id": 4, "x": -2.0, "z": 10.0},
            {"id": 5, "x": 12.0, "z": 10.0}, {"id": 6, "x": 12.0, "z": 0.0},
            {"id": 14, "x": 5.0, "z": 10.0}, {"id": 15, "x": 5.0, "z": 15.0},
            {"id": 16, "x": 12.0, "z": 15.0}, {"id": 17, "x": 12.0, "z": 10.0},
        ])
    );
    reloads(&engine);
}

#[test]
fn an_edge_of_an_l_house_inside_its_rectangle_is_no_handle_of_its_size() {
    // The house's south edge, the wing's west edge and the edge it stands on the house with.
    for edge in [8, 18, 21] {
        let (mut engine, _) = placed("lHouse");
        let call = format!(r#""id":1,"handle":"edge","edge":{edge},"value":1.0"#);

        assert_eq!(
            sized(&mut engine, &call),
            Err(Refusal {
                code: Code::WrongKind,
                ids: vec![Id(edge)]
            })
        );
    }
}

#[test]
fn the_eaves_of_an_l_houses_wing_lift_the_whole_house() {
    let (mut engine, placed) = placed("lHouse");
    let wing = heights(&placed.changed, 13).0;
    let call = format!(
        r#""id":1,"handle":"eaveHeight","part":13,"value":{}"#,
        wing + 0.5
    );
    let answer = sized(&mut engine, &call).unwrap();

    close(heights(&answer.changed, 13).0, wing + 0.5);
    close(heights(&answer.changed, 2).0, 6.0);
    assert_eq!(recipe(&engine)["eaveHeight"], json!(6.0));

    for id in [11, 12, 22, 23] {
        close(face(&engine.read(&[Id(id)]).unwrap(), id).0, 35.0);
    }
}

#[test]
fn an_l_house_too_wide_for_its_wings_eaves_to_stand_above_the_ground_is_refused() {
    let (mut engine, _) = placed("lHouse");
    let before = engine.save().unwrap();

    // At 35° a wing 14 m wide rises 4.9 m to its ridge, which lies 4.8 m up.
    assert_eq!(
        sized(
            &mut engine,
            r#""id":1,"handle":"edge","edge":7,"value":16.0"#
        ),
        Err(Refusal {
            code: Code::InvalidNumber,
            ids: vec![]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_template_is_placed_turned_about_its_corner_and_keeps_its_recipe_when_moved() {
    let mut engine = Engine::default();

    engine.apply(&template("lHouse", [2.0, 1.0], 90.0)).unwrap();
    engine.apply(&moved(&[1], [1.0, 1.0])).unwrap();

    // A quarter turn clockwise seen from above lays its width south and its depth west.
    assert_eq!(
        recipe(&engine),
        json!({
            "generator": "lHouse", "corner": [3.0, 2.0], "width": 12.0, "depth": 12.0,
            "eaveHeight": 5.5, "turn": 90.0,
        })
    );
    assert_eq!(
        buildings(&engine)[0]["points"][2],
        json!({"id": 5, "x": -5.0, "z": 14.0})
    );
}

#[test]
fn a_template_placed_onto_another_building_is_refused_naming_it() {
    for name in ["detachedHouse", "lHouse"] {
        let (mut engine, _) = placed("bungalow");
        let before = engine.save().unwrap();

        assert_eq!(
            engine.apply(&template(name, [11.0, 9.0], 0.0)),
            Err(Refusal {
                code: Code::TouchingBuilding,
                ids: vec![Id(1)]
            })
        );
        assert_eq!(engine.save().unwrap(), before);
    }
}

#[test]
fn a_template_is_one_step_that_undo_takes_back() {
    let (mut engine, placed) = placed("lHouse");
    let undone = engine.undo().unwrap();

    assert_eq!(undone.deleted, placed.created);
    assert_eq!(
        engine.save().unwrap(),
        Engine::default()
            .save()
            .unwrap()
            .replace(r#""nextId":1"#, r#""nextId":33"#)
    );
}
