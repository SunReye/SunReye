//! Where roof chimneys go (ADRs 30, 31, 35): copied beside themselves, struck, listed, loaded,
//! and kept on their face through its edits, or flagged where it no longer holds them.

use serde_json::json;

use super::openings::{apply, read, refused};
use super::placed;
use super::roof_chimneys::{chimney, chimneyed, micro};
use crate::{Code, Engine, Id, Ray, ReadyRoof};

fn duplicated(ids: &[u64]) -> serde_json::Value {
    json!({"op": "duplicate", "ids": ids})
}

fn centre(engine: &Engine, id: u64) -> serde_json::Value {
    micro(&read(engine, id))["centre"].clone()
}

#[test]
fn duplicate_copies_a_chimney_to_its_right_else_nearest_its_faces_middle_else_nowhere() {
    let mut engine = chimneyed();

    // 20 cm to its right: 80 cm on, its size with it.
    let answer = apply(&mut engine, &duplicated(&[13])).unwrap();

    assert_eq!(answer.created, [Id(14)]);
    assert_eq!(centre(&engine, 14), json!([5.8, 6.0]));
    assert_eq!(micro(&read(&engine, 14))["width"], json!(0.6));

    // At the east verge there is no room to its right: it goes nearest the middle, x 5 and
    // z 6.25, 20 cm below the first.
    apply(&mut engine, &chimney(11, [10.0, 7.0], &json!({}))).unwrap();
    apply(&mut engine, &duplicated(&[15])).unwrap();
    assert_eq!(centre(&engine, 16), json!([5.0, 6.85]));

    // A face it fills takes none.
    let (mut full, _) = placed(ReadyRoof::Satteldach);
    let wide = json!({"width": 10.5, "depth": 4.0});

    apply(&mut full, &chimney(11, [5.0, 6.25], &wide)).unwrap();
    assert_eq!(
        apply(&mut full, &duplicated(&[13])),
        refused(Code::NoRoom, &[11])
    );

    // A chimney is copied alone, not with a building.
    assert_eq!(
        apply(&mut engine, &duplicated(&[13, 1])),
        refused(Code::WrongKind, &[1])
    );
}

#[test]
fn a_ray_strikes_a_chimney_before_the_roof_under_it_and_it_is_listed_as_one() {
    let engine = chimneyed();
    let down = Ray {
        origin: [5.0, 20.0, 6.0],
        direction: [0.0, -1.0, 0.0],
    };
    let hit = engine.pick(&down).unwrap().unwrap();

    assert_eq!(
        micro(&json!(hit)),
        json!({"id": 13, "kind": "roofItem", "building": 1, "part": 2, "at": [5.0, 6.3, 6.0]})
    );

    let listed = json!(engine.elements());

    assert!(listed.as_array().unwrap().contains(&json!({
        "id": 13, "kind": "roofChimney", "building": 1, "part": 2
    })));
}

#[test]
fn a_document_with_a_chimney_without_a_size_or_with_a_field_it_has_not_is_refused() {
    let engine = chimneyed();
    let saved = engine.save().unwrap();
    let mut loaded = Engine::default();
    let flat = saved.replace(r#""depth":0.6"#, r#""depth":0.0"#);
    let unknown = saved.replace(r#""depth":0.6"#, r#""depth":0.6,"colour":"red""#);

    assert_eq!(
        loaded.load(&flat).map(|_| ()),
        Err(crate::Refusal {
            code: Code::InvalidNumber,
            ids: vec![Id(13)]
        })
    );
    assert!(loaded.load(&unknown).is_err());
}

#[test]
fn a_chimney_follows_its_faces_pitch_and_needs_a_new_place_where_its_face_goes() {
    let mut engine = chimneyed();

    // At 30° the roof over the south wall at z 8 stays 3 m high and rises tan 30° a metre north:
    // its foot goes with it.
    apply(
        &mut engine,
        &json!({"op": "setPitch", "face": 11, "pitch": 30.0}),
    )
    .unwrap();

    let values = micro(&read(&engine, 13));
    let rise = 30_f64.to_radians().tan();
    let foot = |z: f64| ((3.0 + (8.0 - z) * rise) * 1e6).round() / 1e6;

    assert_eq!(values["footing"][0][1], json!(foot(6.3)));
    assert_eq!(values["needsNewPlace"], json!(false));

    // Its face deleted, it is kept and flagged, naming the face it lost.
    let answer = apply(&mut engine, &json!({"op": "delete", "ids": [11]})).unwrap();

    assert_eq!(
        answer.changed.derived[&Id(13)],
        engine.read(&[Id(13)]).unwrap().derived[&Id(13)]
    );
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 13)["face"], json!(11));
    assert!(!engine.read(&[Id(13)]).unwrap().meshes.contains_key(&Id(13)));
    super::reloads(&engine);
}

#[test]
fn a_chimney_a_shrunk_face_leaves_off_it_needs_a_new_place_until_the_face_grows_again() {
    let mut engine = chimneyed();

    apply(&mut engine, &chimney(11, [9.5, 6.0], &json!({}))).unwrap();
    // The east wall pulled in 2 m: the verge comes to x 8.3.
    let pulled =
        |value: f64| json!({"op": "resize", "id": 1, "handle": "edge", "edge": 9, "value": value});

    apply(&mut engine, &pulled(-2.0)).unwrap();
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(true));
    assert_eq!(read(&engine, 13)["needsNewPlace"], json!(false));
    apply(&mut engine, &pulled(2.0)).unwrap();
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(false));
}

#[test]
fn a_chimney_stands_on_a_fixed_non_convex_face_but_not_across_its_notch() {
    // A level L 4 m high over the flat roof: its notch is the north-east, x over 4, z under 4.
    let ell =
        "[[0.0,4.0,8.0],[10.0,4.0,8.0],[10.0,4.0,4.0],[4.0,4.0,4.0],[4.0,4.0,0.0],[0.0,4.0,0.0]]";
    let mut engine = Engine::default();

    engine.load(&super::fixed_face::document(ell)).unwrap();

    let square = json!({"width": 1.0, "depth": 1.0});
    let answer = apply(&mut engine, &chimney(12, [2.0, 6.0], &square)).unwrap();
    let id = answer.created[0].0;

    // Its foot lies on the fixed face, its top 1 m over it.
    assert_eq!(micro(&read(&engine, id))["top"], json!(5.0));
    assert_eq!(
        apply(&mut engine, &chimney(12, [6.0, 2.0], &square)),
        refused(Code::OffFace, &[12])
    );

    // Turned a quarter about the notch's corner, its four corners all lie on the L, its edges on
    // the L's two edges there; its middle lies across the notch.
    let saved = engine.save().unwrap().replace(
        r#""centre":[2.0,6.0],"object":{"kind":"roofChimney","width":1.0,"depth":1.0,"height":1.0}"#,
        r#""centre":[4.0,4.0],"object":{"kind":"roofChimney","width":1.0,"depth":1.0,"height":1.0,"turn":45.0}"#,
    );
    let mut turned = Engine::default();

    turned.load(&saved).unwrap();
    assert_eq!(read(&turned, id)["needsNewPlace"], json!(true));
}

#[test]
fn a_chimney_dragged_from_off_its_face_goes_where_it_is_moved() {
    let mut engine = chimneyed();

    // The east wall pulled in leaves it 30 cm past the verge.
    apply(&mut engine, &chimney(11, [9.5, 6.0], &json!({}))).unwrap();
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "edge", "edge": 9, "value": -1.0}),
    )
    .unwrap();
    assert_eq!(read(&engine, 14)["needsNewPlace"], json!(true));

    let moved = |x: f64| json!({"op": "move", "ids": [14], "offset": [x, 0.0]});

    engine
        .begin(&super::openings::operation(&moved(0.0)))
        .unwrap();

    let answer = engine
        .preview(&super::openings::operation(&moved(0.5)))
        .unwrap();

    assert_eq!(
        micro(&json!(answer.changed.derived[&Id(14)]))["centre"],
        json!([10.0, 6.0])
    );
}
