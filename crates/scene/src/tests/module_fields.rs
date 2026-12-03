//! Module fields and their modules as the engine lists, picks, saves and loads them (ADR 34).

use serde_json::json;

use super::lay_row::{row, tap, typed};
use super::openings::{apply, read};
use crate::{Code, Element, Engine, Id, Kind, Ray, Refusal, Struck};

/// The Satteldach with module type 13 and a row of two on face 11: field 14, modules 15 and 16.
fn laid() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [3.5, 6.5])).unwrap();

    engine
}

fn of(id: u64, kind: Kind, field: Option<u64>) -> Element {
    Element {
        id: Id(id),
        kind,
        building: Id(1),
        part: Some(Id(2)),
        standing: None,
        opening: None,
        obstacle: None,
        name: None,
        field: field.map(Id),
        device: None,
        roof: None,
        turned_ridge: false,
    }
}

#[test]
fn elements_list_a_field_and_its_modules_each_of_its_faces_part_and_a_module_its_field() {
    let elements = laid().elements();

    assert_eq!(
        elements[14..],
        [
            of(14, Kind::ModuleField, None),
            of(15, Kind::Module, Some(14)),
            of(16, Kind::Module, Some(14)),
        ]
    );
}

#[test]
fn a_ray_strikes_a_module_before_its_face_and_names_its_field() {
    let engine = laid();
    // Straight down onto module 15, which covers x 1.43 to 2.564 about z 6.5.
    let ray = Ray {
        origin: [2.0, 20.0, 6.5],
        direction: [0.0, -1.0, 0.0],
    };
    let hit = engine.pick(&ray).unwrap().unwrap();

    assert_eq!(
        (hit.id, hit.kind, hit.part, hit.field),
        (Id(15), Struck::Module, Id(2), Some(Id(14)))
    );
    // Beside the row, the face.
    let beside = Ray {
        origin: [8.0, 20.0, 6.5],
        ..ray
    };

    assert_eq!(engine.pick(&beside).unwrap().unwrap().kind, Struck::Face);
}

#[test]
fn reading_a_module_reads_its_field_whole() {
    let engine = laid();
    let reading = engine.read(&[Id(16)]).unwrap();

    assert_eq!(
        reading.derived.keys().copied().collect::<Vec<_>>(),
        [Id(14), Id(15), Id(16)]
    );
}

#[test]
fn a_document_with_modules_is_saved_with_its_types_and_loads_back_the_same() {
    let engine = laid();
    let saved = engine.save().unwrap();

    assert!(saved.contains(concat!(
        r#""fields":[{"id":14,"carrier":{"kind":"roofFace","part":2,"face":11},"#,
        r#""moduleType":13,"orientation":"portrait","modules":[{"id":15,"at":[1.73,1.95],"#,
        r#""orientation":"portrait"},{"id":16,"at":[2.884,1.95],"orientation":"portrait"}]}]"#
    )));
    assert!(saved.contains(r#""version":1,"#));
    super::reloads(&engine);
}

#[test]
fn a_document_whose_field_is_of_no_type_holds_no_module_or_names_an_id_to_come_is_not_read() {
    let saved = laid().save().unwrap();
    let refusal = |from: &str, to: &str| {
        assert!(saved.contains(from), "{saved} lacks {from}");

        Engine::default()
            .load(&saved.replacen(from, to, 1))
            .unwrap_err()
    };

    assert_eq!(
        refusal(r#""moduleType":13"#, r#""moduleType":12"#),
        Refusal {
            code: Code::UnknownId,
            ids: vec![Id(14)]
        }
    );
    assert_eq!(
        refusal(r#""face":11},"#, r#""face":99},"#),
        Refusal {
            code: Code::IdBeyondCounter,
            ids: vec![Id(14)]
        }
    );
    assert_eq!(
        refusal(r#""id":16,"#, r#""id":15,"#).code,
        Code::DuplicateId
    );

    let mut emptied: serde_json::Value = serde_json::from_str(&saved).unwrap();

    emptied["scene"]["buildings"][0]["fields"][0]["modules"] = json!([]);

    assert_eq!(
        Engine::default().load(&emptied.to_string()).unwrap_err(),
        Refusal {
            code: Code::MalformedDocument,
            ids: vec![Id(14)]
        }
    );
}

#[test]
fn a_field_whose_face_is_gone_is_kept_and_needs_a_new_place() {
    let mut engine = laid();
    let mut saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    // Face 11 dropped from the document; face 12 the field's carrier then, by hand.
    saved["scene"]["buildings"][0]["fields"][0]["carrier"]["face"] = json!(13);
    engine.load(&saved.to_string()).unwrap();

    assert_eq!(read(&engine, 14)["needsNewPlace"], true);
    assert_eq!(
        read(&engine, 15),
        json!({
            "kind": "module", "field": 14, "at": [1.73, 1.95], "orientation": "portrait",
            "needsNewPlace": true
        })
    );
    super::reloads(&engine);
}

#[test]
fn a_module_overlapping_an_earlier_one_in_a_document_needs_a_new_place() {
    let mut engine = laid();
    let saved = engine.save().unwrap().replace("2.884", "2.5");

    engine.load(&saved).unwrap();

    assert_eq!(read(&engine, 15)["needsNewPlace"], false);
    assert_eq!(read(&engine, 16)["needsNewPlace"], true);

    // A tap on the other face's free roof lays as before.
    apply(&mut engine, &tap(12, [5.0, 1.5])).unwrap();
}

#[test]
fn a_building_made_again_by_its_recipe_keeps_its_fields_on_their_faces() {
    let mut engine = laid();

    // Walls 1 m higher: the faces keep their ids, the modules their places on them.
    apply(
        &mut engine,
        &json!({"op": "resize", "id": 1, "handle": "eaveHeight", "part": 2, "value": 4}),
    )
    .unwrap();

    assert_eq!(read(&engine, 15)["at"], json!([1.73, 1.95]));
    assert_eq!(read(&engine, 15)["needsNewPlace"], false);
    super::reloads(&engine);
}

#[test]
fn a_copied_building_takes_its_fields_along_with_new_ids_on_its_own_faces() {
    let mut engine = laid();
    let answer = apply(&mut engine, &json!({"op": "duplicate", "ids": [1]})).unwrap();
    let copies: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| answer.created.contains(&element.id))
        .collect();
    let field = copies
        .iter()
        .find(|element| element.kind == Kind::ModuleField)
        .unwrap();
    let modules = copies.iter().filter(|element| element.kind == Kind::Module);

    assert_eq!(modules.count(), 2);
    assert_ne!(field.part, Some(Id(2)));
    assert_eq!(
        read(&engine, field.id.0)["carrier"]["part"],
        json!(field.part)
    );
    super::reloads(&engine);
}

#[test]
fn the_edits_of_other_objects_refuse_a_module_its_field_and_its_type() {
    for id in [13, 14, 15] {
        let mut engine = laid();
        let saved = engine.save().unwrap();
        // A module and a field move, and a module turns, as modules do (ADR 31).
        let moves = (id == 13).then(|| json!({"op": "move", "ids": [id], "offset": [1.0, 0.0]}));
        let turns = (id != 15)
            .then(|| json!({"op": "rotate", "ids": [id], "centre": [0.0, 0.0], "angle": 90.0}));

        for call in [
            json!({"op": "resize", "id": id, "handle": "width", "value": 2.0}),
            json!({"op": "duplicate", "ids": [id]}),
            json!({"op": "set", "ids": [id], "property": "setback", "value": 0.5}),
        ]
        .into_iter()
        .chain(moves)
        .chain(turns)
        {
            assert!(apply(&mut engine, &call).is_err(), "{call}");
        }

        assert!(engine.rectangle(&[Id(id)]).is_err());
        assert_eq!(engine.save().unwrap(), saved);
    }
}
