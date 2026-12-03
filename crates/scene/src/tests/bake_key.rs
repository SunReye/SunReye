//! The occlusion bake's key (ADR 35, *Occlusion bake*): one hash over the engine's meshes and the
//! shown neighbours, never the document's text.

use serde_json::json;

use super::car_places::car_place;
use super::draw_rectangle::rectangle;
use super::lay_row::{tap, typed};
use super::openings::apply;
use super::placed;
use crate::{Engine, Neighbour, ReadyRoof, Shown};

/// The key of the rectangle of `draw_rectangle`, pinned: the WASM build must give the same.
const RECTANGLE_KEY: &str = "ab1ba1ce81e6167de58ec0b0881995be9fee2b1da6940963d12ae5cf01ade71d";

/// The key of that rectangle with `neighbour("DEHE0001", Shown::Shown)` around it, pinned alike.
const NEIGHBOURED_KEY: &str = "f898b518b967eef6ae9f5f0701c53824656b4d5ef2a5afb6c0da550811f2a09e";

fn drawn() -> Engine {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    engine
}

fn key(engine: &Engine) -> String {
    engine.bake_key().unwrap()
}

/// A wall 9 m tall along z 11, 10 m long.
fn neighbour(id: &str, shown: Shown) -> Neighbour {
    Neighbour {
        id: id.into(),
        faces: vec![vec![
            [0.0, 0.0, 11.0],
            [10.0, 0.0, 11.0],
            [10.0, 9.0, 11.0],
            [0.0, 9.0, 11.0],
        ]],
        shown,
    }
}

#[test]
fn the_key_is_a_pinned_sha_256_of_the_meshes() {
    assert_eq!(key(&drawn()), RECTANGLE_KEY);
}

#[test]
fn the_same_meshes_give_the_same_key_however_the_document_reads() {
    let document = drawn().save().unwrap();
    let spaced = document.replace(',', ",\n  ");
    let (mut first, mut second) = (Engine::default(), Engine::default());

    first.load(&document).unwrap();
    second.load(&spaced).unwrap();

    assert_ne!(document, spaced);
    assert_eq!(key(&first), key(&second));
    assert_eq!(key(&first), key(&drawn()));
}

#[test]
fn an_edit_that_changes_a_mesh_changes_the_key() {
    let mut engine = drawn();
    let before = key(&engine);

    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 3.0}),
    )
    .unwrap();

    assert_ne!(key(&engine), before);
}

#[test]
fn an_edit_undone_gives_the_key_back() {
    let mut engine = drawn();
    let before = key(&engine);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [1], "offset": [1.0, 0.0]}),
    )
    .unwrap();
    assert_ne!(key(&engine), before);

    engine.undo().unwrap();
    assert_eq!(key(&engine), before);
}

#[test]
fn a_key_is_refused_during_a_drag() {
    let mut engine = drawn();

    engine
        .begin(&crate::Operation::DrawRectangle(crate::DrawRectangle {
            corners: [[9.0, -3.0], [6.0, 0.0]],
            eave_height: 2.5,
        }))
        .unwrap();

    assert!(engine.bake_key().is_err());
}

/// The typed Satteldach with a module at each of `places` on face 11, in that order.
fn laid(places: &[[f64; 2]]) -> Engine {
    let mut engine = typed();

    for &place in places {
        apply(&mut engine, &tap(11, place)).unwrap();
    }

    engine
}

#[test]
fn a_module_placed_or_moved_changes_the_key() {
    let mut engine = typed();
    let bare = key(&engine);

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    let placed = key(&engine);

    assert_ne!(placed, bare);

    apply(
        &mut engine,
        &json!({"op": "move", "ids": [15], "offset": [1.0, 0.0]}),
    )
    .unwrap();

    assert_ne!(key(&engine), placed);
    assert_ne!(key(&engine), bare);
}

#[test]
fn a_module_wired_into_a_string_keeps_the_key() {
    let mut engine = laid(&[[5.0, 6.5]]);
    let before = key(&engine);

    apply(&mut engine, &json!({"op": "addString", "name": "String 1"})).unwrap();
    apply(&mut engine, &json!({"op": "wire", "ids": [15], "into": 16})).unwrap();

    assert_eq!(key(&engine), before);
}

#[test]
fn the_order_modules_were_laid_in_makes_no_difference() {
    let (west, east) = ([2.0, 6.5], [6.0, 6.5]);

    assert_eq!(key(&laid(&[west, east])), key(&laid(&[east, west])));
}

#[test]
fn car_places_are_outside_the_key() {
    let (bare, mut engine) = (
        key(&placed(ReadyRoof::Satteldach).0),
        placed(ReadyRoof::Satteldach).0,
    );

    apply(&mut engine, &car_place([3.0, 12.0], &json!({}))).unwrap();

    assert_eq!(key(&engine), bare);
}

#[test]
fn a_shown_neighbour_is_in_the_key() {
    let mut engine = drawn();
    let bare = key(&engine);

    engine.surround(vec![neighbour("DEHE0001", Shown::Shown)]);

    assert_ne!(key(&engine), bare);
}

#[test]
fn the_key_with_a_shown_neighbour_is_pinned() {
    let mut engine = drawn();

    engine.surround(vec![neighbour("DEHE0001", Shown::Shown)]);

    assert_eq!(key(&engine), NEIGHBOURED_KEY);
}

#[test]
fn a_neighbour_hidden_or_deleted_changes_the_key() {
    let around = |shown: Shown| {
        let mut engine = drawn();

        engine.surround(vec![neighbour("DEHE0001", shown)]);

        key(&engine)
    };
    let shown = around(Shown::Shown);

    assert_ne!(around(Shown::Hidden), shown);
    assert_ne!(around(Shown::Deleted), shown);
}

#[test]
fn a_neighbour_changed_changes_the_key() {
    let mut engine = drawn();
    let mut taller = neighbour("DEHE0001", Shown::Shown);

    engine.surround(vec![neighbour("DEHE0001", Shown::Shown)]);

    let before = key(&engine);

    taller.faces[0][2][1] = 10.0;
    engine.surround(vec![taller]);

    assert_ne!(key(&engine), before);
}

#[test]
fn the_order_neighbours_are_handed_in_makes_no_difference() {
    let mut other = neighbour("DEHE0002", Shown::Shown);
    let mut engine = drawn();

    other.faces[0][2][1] = 12.0;
    engine.surround(vec![neighbour("DEHE0001", Shown::Shown), other.clone()]);

    let first = key(&engine);

    engine.surround(vec![other, neighbour("DEHE0001", Shown::Shown)]);

    assert_eq!(key(&engine), first);
}

#[test]
fn two_neighbours_are_not_one_run_together() {
    // Faces and neighbours must not blur: one neighbour of two faces is not two of one each.
    let face = neighbour("A", Shown::Shown).faces.remove(0);
    let (mut one, mut two) = (drawn(), drawn());

    one.surround(vec![Neighbour {
        id: "A".into(),
        faces: vec![face.clone(), face.clone()],
        shown: Shown::Shown,
    }]);
    two.surround(vec![
        Neighbour {
            id: "A".into(),
            faces: vec![face.clone()],
            shown: Shown::Shown,
        },
        Neighbour {
            id: "B".into(),
            faces: vec![face],
            shown: Shown::Shown,
        },
    ]);

    assert_ne!(key(&one), key(&two));
}
