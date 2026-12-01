use super::draw_rectangle::{beside, rectangle};
use crate::{Code, Engine, Id, Refusal};

/// A drawn rectangle's document, with `from` swapped for `to`.
fn document(from: &str, to: &str) -> String {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    let saved = engine.save().unwrap();

    assert!(saved.contains(from), "{saved} lacks {from}");

    saved.replacen(from, to, 1)
}

fn refusal(document: &str) -> Refusal {
    Engine::default().load(document).unwrap_err()
}

#[test]
fn a_saved_document_loads_back_to_the_same_document() {
    let saved = document("", "");
    let mut engine = Engine::default();

    engine.load(&saved).unwrap();

    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn a_document_keeps_numbers_no_float_holds_exactly() {
    let saved = document(r#""x":4.0"#, r#""x":4.1"#).replace("2.5", "0.30000000000000004");
    let mut engine = Engine::default();

    engine.load(&saved).unwrap();

    assert_eq!(engine.save().unwrap(), saved);
}

#[test]
fn loading_answers_with_the_whole_scene_in_place_of_the_one_before() {
    let saved = document("", "");
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();
    engine.apply(&beside(10.0)).unwrap();

    let answer = engine.load(&saved).unwrap();

    assert_eq!(answer.deleted, (0..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(answer.created, (0..=11).map(Id).collect::<Vec<_>>());
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [0, 7, 8, 9, 10, 11].map(Id)
    );
    // The grid object, the part, its face, its four points and its four edges.
    assert_eq!(answer.changed.derived.len(), 11);
}

#[test]
fn the_id_counter_is_loaded_with_the_scene() {
    let mut engine = Engine::default();

    engine
        .load(&document(r#""nextId":12"#, r#""nextId":40"#))
        .unwrap();

    assert_eq!(
        engine.apply(&beside(10.0)).unwrap().created,
        (40..=50).map(Id).collect::<Vec<_>>()
    );
}

#[test]
fn an_unknown_format_version_is_refused() {
    let newer = document(r#""version":1"#, r#""version":2"#);

    assert_eq!(
        refusal(&newer),
        Refusal {
            code: Code::UnknownFormatVersion,
            ids: vec![]
        }
    );
    // The version decides before any field does: a newer format may well have new fields.
    assert_eq!(
        refusal(&newer.replacen(r#""nextId":12"#, r#""nextId":12,"units":"feet""#, 1)).code,
        Code::UnknownFormatVersion
    );
}

#[test]
fn an_unknown_field_is_refused_wherever_it_stands() {
    for (from, to) in [
        (r#""nextId":12"#, r#""nextId":12,"author":"x""#),
        (r#""buildings":["#, r#""name":"x","buildings":["#),
        (r#""x":4.0"#, r#""x":4.0,"y":1.0"#),
        (r#""from":3"#, r#""from":3,"kind":"eave""#),
        (r#""eaveHeight":2.5"#, r#""eaveHeight":2.5,"rotation":0.0"#),
        (r#""pitch":0.0"#, r#""pitch":0.0,"colour":"red""#),
    ] {
        assert_eq!(
            refusal(&document(from, to)),
            Refusal {
                code: Code::UnknownField,
                ids: vec![]
            },
            "{to}"
        );
    }
}

#[test]
fn a_document_that_is_not_this_format_is_refused() {
    for malformed in [
        String::new(),
        "{".into(),
        "[]".into(),
        r#"{"nextId":1,"scene":{"buildings":[]}}"#.into(),
        r#"{"version":"1","nextId":1,"scene":{"buildings":[]}}"#.into(),
        document(r#""nextId":12,"#, ""),
        document(r#""x":4.0"#, r#""x":"4""#),
        document(r#""x":4.0"#, r#""x":1e999"#),
    ] {
        assert_eq!(
            refusal(&malformed),
            Refusal {
                code: Code::MalformedDocument,
                ids: vec![]
            },
            "{malformed}"
        );
    }
}

#[test]
fn an_id_named_twice_is_refused() {
    assert_eq!(
        refusal(&document(r#"{"id":4,"x""#, r#"{"id":3,"x""#)).code,
        Code::DuplicateId
    );
    assert_eq!(
        refusal(&document(r#"{"id":11,"pitch""#, r#"{"id":1,"pitch""#)),
        Refusal {
            code: Code::DuplicateId,
            ids: vec![Id(1)]
        }
    );
}

#[test]
fn an_id_the_counter_has_not_reached_is_refused() {
    assert_eq!(
        refusal(&document(r#""nextId":12"#, r#""nextId":11"#)),
        Refusal {
            code: Code::IdBeyondCounter,
            ids: vec![Id(11)]
        }
    );
}

#[test]
fn a_reference_to_no_element_is_refused() {
    assert_eq!(
        refusal(&document(r#""from":3,"to":4"#, r#""from":3,"to":2"#)),
        Refusal {
            code: Code::UnknownId,
            ids: vec![Id(2)]
        }
    );
    assert_eq!(
        refusal(&document(
            r#""wallLine":[{"edge":7,"#,
            r#""wallLine":[{"edge":5,"#
        )),
        Refusal {
            code: Code::UnknownId,
            ids: vec![Id(5)]
        }
    );
}

#[test]
fn a_refused_load_leaves_the_scene_as_it_was() {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    let before = engine.save().unwrap();

    engine.load(r#"{"version":7}"#).unwrap_err();
    engine
        .load(&document(r#""from":3,"to":4"#, r#""from":3,"to":2"#))
        .unwrap_err();

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_level_face_pitched_by_a_negative_zero_is_refused() {
    // The engine writes a level face's pitch as 0.0 and reads no other.
    let saved = document(r#""pitch":0.0"#, r#""pitch":-0.0"#);

    assert_eq!(
        refusal(&saved),
        Refusal {
            code: Code::InvalidNumber,
            ids: vec![Id(11)]
        }
    );
}
