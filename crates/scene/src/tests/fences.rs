//! Fences (ADR 35 *Surroundings*): a line on the ground through points, with a height and a
//! finish, added at a ground spot or drawn as a chain, read with its points and lines, drawn,
//! struck, listed, saved, shaped by its points, edited and refused.

use serde_json::{Value, json};

use super::obstacles::saved;
use super::openings::{apply, read, refused};
use super::pick::down;
use super::{reloads, sorted};
use crate::{Code, Engine, Finish, Id, Kind, Struck};

/// Adds a fence with its middle at `ground`, with the values `given` names and its kind's usual
/// ones for the rest.
pub(super) fn fence(ground: [f64; 2], given: &Value) -> Value {
    let mut object = json!({"kind": "fence"});

    for (name, value) in given.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({"op": "add", "object": object, "place": {"ground": ground}})
}

/// An engine holding one fence from (0, 0) to (4, 0) to (4, 3): fence 1, points 2, 3 and 4,
/// lines 5 and 6.
fn bent() -> Engine {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &fence(
            [2.0, 1.5],
            &json!({"points": [[-2.0, -1.5], [2.0, -1.5], [2.0, 1.5]]}),
        ),
    )
    .unwrap();

    engine
}

#[test]
fn a_fence_added_at_a_ground_spot_is_a_straight_wooden_one_of_its_usual_size_with_its_middle_there()
{
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &fence([5.0, 5.0], &json!({}))).unwrap();
    let stored = json!({
        "points": [{"id": 2, "x": 2.5, "z": 5.0}, {"id": 3, "x": 7.5, "z": 5.0}],
        "lines": [4], "height": 1.2, "finish": "wood"
    });

    assert_eq!(answer.created, [Id(1), Id(2), Id(3), Id(4)]);
    assert_eq!(read(&engine, 1), json!({"kind": "fence", "fence": stored}));
    assert_eq!(
        saved(&engine),
        json!([{"kind": "fence", "id": 1, "fence": stored}])
    );
    reloads(&engine);
}

#[test]
fn a_fence_drawn_through_points_has_them_round_the_place_with_a_line_between_each_two() {
    let engine = bent();
    let reading = engine.read(&[Id(1)]).unwrap();

    assert_eq!(
        json!(reading.derived[&Id(3)]),
        json!({"kind": "point", "x": 4.0, "z": 0.0})
    );
    assert_eq!(
        json!(reading.derived[&Id(6)]),
        json!({"kind": "edge", "from": 3, "to": 4, "length": 3.0})
    );
    assert_eq!(saved(&engine)[0]["fence"]["lines"], json!([5, 6]));
}

#[test]
fn a_fence_takes_the_height_and_finish_given() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &fence([0.0, 0.0], &json!({"height": 2.0, "finish": "wall"})),
    )
    .unwrap();

    assert_eq!(saved(&engine)[0]["fence"]["height"], json!(2.0));
    assert_eq!(saved(&engine)[0]["fence"]["finish"], json!("wall"));
}

#[test]
fn a_fence_with_fewer_than_two_points_or_no_positive_height_is_refused() {
    let mut engine = Engine::default();

    for (given, code) in [
        (json!({"points": [[0.0, 0.0]]}), Code::TooFewPoints),
        (json!({"points": []}), Code::TooFewPoints),
        (json!({"height": 0.0}), Code::InvalidNumber),
        (json!({"height": -1.0}), Code::InvalidNumber),
    ] {
        assert_eq!(
            apply(&mut engine, &fence([0.0, 0.0], &given)),
            refused(code, &[]),
            "{given}"
        );
    }

    assert_eq!(saved(&engine), Value::Null);
}

#[test]
fn a_fence_is_drawn_up_to_its_height_in_its_finish_struck_and_listed_with_its_points_and_lines() {
    let mut engine = Engine::default();

    apply(&mut engine, &fence([0.0, 0.0], &json!({"finish": "metal"}))).unwrap();

    let mesh = &engine.read(&[Id(1)]).unwrap().meshes[&Id(1)];
    let corners = sorted(mesh);

    assert_eq!(corners.first().map(|at| at[1]), Some(0));
    assert_eq!(corners.last().map(|at| at[1]), Some(1200));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Leaf]
    );

    let hit = engine
        .pick(&crate::Ray {
            origin: [0.0, 0.6, 5.0],
            direction: [0.0, 0.0, -1.0],
        })
        .unwrap()
        .unwrap();

    assert_eq!(
        (hit.id, hit.kind, hit.building),
        (Id(1), Struck::Fence, Id(1))
    );
    assert_eq!(engine.pick(&down(9.0, 9.0)).unwrap(), None);
    assert_eq!(
        json!(engine.elements()),
        json!([
            {"id": 1, "kind": "fence", "building": 1},
            {"id": 2, "kind": "point", "building": 1},
            {"id": 3, "kind": "point", "building": 1},
            {"id": 4, "kind": "edge", "building": 1},
        ])
    );
    assert_eq!(engine.elements()[0].kind, Kind::Fence);
}

#[test]
fn a_fences_finishes_are_drawn_in_their_clay_tones() {
    let mut engine = Engine::default();

    for finish in ["wood", "metal", "wall"] {
        apply(&mut engine, &fence([0.0, 0.0], &json!({"finish": finish}))).unwrap();
    }

    let finishes: Vec<Finish> = [1, 5, 9]
        .iter()
        .map(|&id| engine.read(&[Id(id)]).unwrap().meshes[&Id(id)].finishes[0].finish)
        .collect();

    assert_eq!(finishes, [Finish::Trunk, Finish::Leaf, Finish::Frame]);
}

/// The plan positions of the saved fence's points.
fn places(engine: &Engine) -> Value {
    let points = saved(engine)[0]["fence"]["points"].clone();
    let places = points.as_array().into_iter().flatten();

    json!(
        places
            .map(|point| [point["x"].clone(), point["z"].clone()])
            .collect::<Vec<_>>()
    )
}

#[test]
fn a_fences_point_is_moved_alone_and_with_others() {
    let mut engine = bent();

    apply(
        &mut engine,
        &json!({"op": "movePoint", "point": 3, "to": [5.0, -1.0]}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [2, 4], "offset": [0.0, 1.0]}),
    )
    .unwrap();

    assert_eq!(
        places(&engine),
        json!([[0.0, 1.0], [5.0, -1.0], [4.0, 4.0]])
    );
}

#[test]
fn a_point_inserted_on_a_fences_line_splits_it_the_start_piece_keeping_its_id() {
    let mut engine = bent();
    let answer = apply(
        &mut engine,
        &json!({"op": "insertPoint", "edge": 5, "offset": 1.0}),
    )
    .unwrap();

    assert_eq!(answer.created, [Id(7), Id(8)]);
    assert_eq!(
        places(&engine),
        json!([[0.0, 0.0], [1.0, 0.0], [4.0, 0.0], [4.0, 3.0]])
    );
    assert_eq!(saved(&engine)[0]["fence"]["lines"], json!([5, 8, 6]));
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "insertPoint", "edge": 5, "offset": 9.0})
        ),
        refused(Code::InvalidNumber, &[])
    );
}

#[test]
fn a_fences_point_deleted_joins_its_lines_and_two_points_stay() {
    let mut engine = bent();

    // The middle point: its two lines become the first.
    apply(&mut engine, &json!({"op": "deletePoint", "point": 3})).unwrap();

    assert_eq!(places(&engine), json!([[0.0, 0.0], [4.0, 3.0]]));
    assert_eq!(saved(&engine)[0]["fence"]["lines"], json!([5]));
    assert_eq!(
        apply(&mut engine, &json!({"op": "deletePoint", "point": 4})),
        refused(Code::TooFewPoints, &[1])
    );
}

#[test]
fn a_fence_is_drawn_on_as_a_chain_each_click_one_step() {
    let mut engine = bent();
    let answer = apply(
        &mut engine,
        &json!({"op": "extendFence", "fence": 1, "to": [0.0, 3.0]}),
    )
    .unwrap();

    assert_eq!(answer.created, [Id(7), Id(8)]);
    assert_eq!(
        places(&engine),
        json!([[0.0, 0.0], [4.0, 0.0], [4.0, 3.0], [0.0, 3.0]])
    );
    assert_eq!(saved(&engine)[0]["fence"]["lines"], json!([5, 6, 8]));
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "extendFence", "fence": 1, "to": [0.0, 3.0]})
        ),
        refused(Code::InvalidNumber, &[1])
    );

    engine.undo().unwrap();

    assert_eq!(places(&engine).as_array().map(Vec::len), Some(3));
}

#[test]
fn a_fence_is_moved_turned_sized_by_its_height_copied_with_fresh_ids_and_its_finish_set() {
    let mut engine = bent();

    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [0.0, 0.0], "angle": 90.0}),
    )
    .unwrap();

    assert_eq!(
        places(&engine),
        json!([[0.0, 0.0], [0.0, 4.0], [-3.0, 4.0]])
    );

    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "height", "id": 1, "value": 2.0}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [1], "property": "finish", "value": "metal"}),
    )
    .unwrap();

    let copied = apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})).unwrap();

    assert_eq!(
        copied.created,
        [Id(7), Id(8), Id(9), Id(10), Id(11), Id(12)]
    );
    assert_eq!(
        saved(&engine)[1]["fence"],
        json!({"points": [{"id": 8, "x": 4.0, "z": 0.0}, {"id": 9, "x": 4.0, "z": 4.0},
            {"id": 10, "x": 1.0, "z": 4.0}], "lines": [11, 12], "height": 2.0,
            "finish": "metal"})
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "set", "ids": [1], "property": "finish", "value": "lawn"})
        ),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "resize", "handle": "width", "id": 1, "value": 2.0})
        ),
        refused(Code::WrongKind, &[1])
    );
}

#[test]
fn a_document_with_a_fence_that_could_not_have_been_added_is_refused() {
    let mut engine = Engine::default();
    let document = |fence: &Value| {
        json!({
            "version": 1, "nextId": 9,
            "scene": {"buildings": [], "ground": [{"kind": "fence", "id": 1, "fence": fence}]},
        })
        .to_string()
    };
    let lone = json!({"points": [{"id": 2, "x": 0.0, "z": 0.0}], "lines": [],
        "height": 1.0, "finish": "wood"});
    let flat = json!({"points": [{"id": 2, "x": 0.0, "z": 0.0}, {"id": 3, "x": 1.0, "z": 0.0}],
        "lines": [4], "height": 0.0, "finish": "wood"});

    assert_eq!(
        engine.load(&document(&lone)),
        refused(Code::TooFewPoints, &[1])
    );
    assert_eq!(
        engine.load(&document(&flat)),
        refused(Code::InvalidNumber, &[1])
    );
}
