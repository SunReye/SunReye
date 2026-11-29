//! Ground surfaces (ADR 35 *Surroundings*): rectangles on the plot with a finish, added at a
//! ground spot, read, drawn, struck, listed, saved, edited and refused.

use serde_json::{Value, json};

use super::obstacles::saved;
use super::openings::{apply, read, refused};
use super::pick::down;
use super::{reloads, sorted};
use crate::{Code, Engine, Finish, Id, Kind, Struck};

/// Adds a ground surface with its middle at `ground`, with the values `given` names and its
/// kind's usual ones for the rest.
pub(super) fn surface(ground: [f64; 2], given: &Value) -> Value {
    let mut object = json!({"kind": "groundSurface"});

    for (name, value) in given.as_object().into_iter().flatten() {
        object[name] = value.clone();
    }

    json!({"op": "add", "object": object, "place": {"ground": ground}})
}

#[test]
fn a_ground_surface_added_at_a_ground_spot_is_a_lawn_of_its_usual_size_with_its_middle_there() {
    let mut engine = Engine::default();
    let answer = apply(&mut engine, &surface([5.0, 5.0], &json!({}))).unwrap();
    let surface = json!({
        "corner": [2.5, 2.5], "width": 5.0, "depth": 5.0, "rotation": 0.0, "finish": "lawn"
    });
    let derived = json!({"kind": "groundSurface", "surface": surface, "along": [1.0, 0.0]});

    assert_eq!(answer.created, [Id(1)]);
    assert_eq!(json!(answer.changed.derived[&Id(1)]), derived);
    assert_eq!(read(&engine, 1), derived);
    assert_eq!(
        saved(&engine),
        json!([{"kind": "groundSurface", "id": 1, "surface": surface}])
    );
    reloads(&engine);
}

#[test]
fn a_ground_surface_takes_the_size_and_finish_given() {
    let mut engine = Engine::default();
    let given = json!({"width": 2.0, "depth": 8.0, "finish": "driveway"});

    apply(&mut engine, &surface([0.0, 0.0], &given)).unwrap();

    assert_eq!(
        saved(&engine)[0]["surface"],
        json!({"corner": [-1.0, -4.0], "width": 2.0, "depth": 8.0, "rotation": 0.0,
            "finish": "driveway"})
    );
}

#[test]
fn a_ground_surface_without_a_positive_width_and_depth_is_refused() {
    let mut engine = Engine::default();

    for given in [json!({"width": 0.0}), json!({"depth": -1.0})] {
        assert_eq!(
            apply(&mut engine, &surface([0.0, 0.0], &given)),
            refused(Code::InvalidNumber, &[]),
            "{given}"
        );
    }

    assert_eq!(saved(&engine), Value::Null);
}

#[test]
fn a_ground_surface_is_drawn_flat_just_over_the_floor_in_its_finish() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &surface([0.0, 0.0], &json!({"finish": "gravel"})),
    )
    .unwrap();

    let mesh = &engine.read(&[Id(1)]).unwrap().meshes[&Id(1)];
    let corners = sorted(mesh);

    assert_eq!(mesh.indices.len(), 6);
    assert_eq!(corners.first(), Some(&[-2500, 10, -2500]));
    assert_eq!(corners.last(), Some(&[2500, 10, 2500]));
    assert_eq!(
        mesh.finishes
            .iter()
            .map(|run| run.finish)
            .collect::<Vec<_>>(),
        [Finish::Gravel]
    );
}

#[test]
fn a_later_ground_surface_lies_over_an_earlier_one_where_they_overlap() {
    let mut engine = Engine::default();

    apply(&mut engine, &surface([0.0, 0.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &surface([2.0, 0.0], &json!({"finish": "path"})),
    )
    .unwrap();

    let hit = engine.pick(&down(1.0, 0.0)).unwrap().unwrap();

    assert_eq!(
        (hit.id, hit.kind, hit.building, hit.part),
        (Id(2), Struck::GroundSurface, Id(2), Id(2))
    );
    assert_eq!(engine.pick(&down(-2.0, 0.0)).unwrap().unwrap().id, Id(1));
}

#[test]
fn a_ground_surface_is_listed_naming_itself() {
    let mut engine = Engine::default();

    apply(&mut engine, &surface([0.0, 0.0], &json!({}))).unwrap();

    assert_eq!(
        json!(engine.elements()),
        json!([{"id": 1, "kind": "groundSurface", "building": 1}])
    );
    assert_eq!(engine.elements()[0].kind, Kind::GroundSurface);
}

#[test]
fn a_ground_surface_is_moved_turned_about_a_centre_and_sized_from_its_corner() {
    let mut engine = Engine::default();

    apply(&mut engine, &surface([0.0, 0.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [1.0, 2.0]}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "rotate", "ids": [1], "centre": [1.0, 2.0], "angle": 90.0}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "width", "id": 1, "value": 3.0}),
    )
    .unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "handle": "depth", "id": 1, "value": 4.0}),
    )
    .unwrap();

    // Its corner from the north-west of its middle to the north-east, its width now along +z.
    assert_eq!(
        saved(&engine)[0]["surface"],
        json!({"corner": [3.5, -0.5], "width": 3.0, "depth": 4.0, "rotation": 90.0,
            "finish": "lawn"})
    );
    assert_eq!(read(&engine, 1)["along"], json!([0.0, 1.0]));
}

#[test]
fn a_ground_surface_has_no_height_and_takes_no_size_that_is_no_positive_number() {
    let mut engine = Engine::default();

    apply(&mut engine, &surface([0.0, 0.0], &json!({}))).unwrap();

    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "resize", "handle": "height", "id": 1, "value": 3.0})
        ),
        refused(Code::WrongKind, &[1])
    );
    assert_eq!(
        apply(
            &mut engine,
            &json!({"op": "resize", "handle": "width", "id": 1, "value": 0.0})
        ),
        refused(Code::InvalidNumber, &[1])
    );
}

#[test]
fn a_ground_surface_is_duplicated_east_of_itself_and_deleted() {
    let mut engine = Engine::default();

    apply(
        &mut engine,
        &surface([0.0, 0.0], &json!({"finish": "paving"})),
    )
    .unwrap();

    let copied = apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})).unwrap();

    assert_eq!(copied.created, [Id(2)]);
    assert_eq!(
        saved(&engine)[1],
        json!({"kind": "groundSurface", "id": 2, "surface": {"corner": [3.5, -2.5],
            "width": 5.0, "depth": 5.0, "rotation": 0.0, "finish": "paving"}})
    );

    let deleted = apply(&mut engine, &json!({"op": "delete", "ids": [1]})).unwrap();

    assert_eq!(deleted.deleted, [Id(1)]);
    assert_eq!(saved(&engine).as_array().map(Vec::len), Some(1));
}

#[test]
fn a_document_with_a_ground_surface_that_could_not_have_been_added_is_refused() {
    let mut engine = Engine::default();
    let document = |surface: &Value| {
        json!({
            "version": 1, "nextId": 2,
            "scene": {"buildings": [], "ground": [
                {"kind": "groundSurface", "id": 1, "surface": surface}
            ]},
        })
        .to_string()
    };
    let flat = json!({"corner": [0.0, 0.0], "width": 0.0, "depth": 1.0, "rotation": 0.0,
        "finish": "lawn"});
    let unknown = json!({"corner": [0.0, 0.0], "width": 1.0, "depth": 1.0, "rotation": 0.0,
        "finish": "lawn", "height": 1.0});

    assert_eq!(
        engine.load(&document(&flat)),
        refused(Code::InvalidNumber, &[1])
    );
    assert_eq!(
        engine
            .load(&document(&unknown))
            .map(|_| ())
            .unwrap_err()
            .code,
        Code::UnknownField
    );
}

#[test]
fn a_ground_surfaces_finish_is_set_and_no_finish_is_refused() {
    let mut engine = Engine::default();

    apply(&mut engine, &surface([0.0, 0.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "set", "ids": [1], "property": "finish", "value": "gravel"}),
    )
    .unwrap();

    assert_eq!(saved(&engine)[0]["surface"]["finish"], json!("gravel"));
    assert!(
        serde_json::from_value::<crate::Operation>(
            json!({"op": "set", "ids": [1], "property": "finish"})
        )
        .is_err()
    );
}
