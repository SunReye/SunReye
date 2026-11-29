//! `set` (ADR 31): what no handle sizes, a building's name above all, set through the wire's
//! JSON so that "no value clears" is the host's own call.

use super::placed;
use crate::{Answer, Code, Engine, Id, Kind, Operation, ReadyRoof, Refusal};

/// `set` as a host sends it: `value` is the JSON after `"value":`, none to clear.
pub(super) fn set(
    engine: &mut Engine,
    ids: &[u64],
    property: &str,
    value: Option<&str>,
) -> Result<Answer, Refusal> {
    let ids: Vec<String> = ids.iter().map(u64::to_string).collect();
    let value = value.map_or_else(String::new, |value| format!(r#","value":{value}"#));
    let json = format!(
        r#"{{"op":"set","ids":[{}],"property":"{property}"{value}}}"#,
        ids.join(",")
    );
    engine.apply(&sent(&json))
}

pub(super) fn sent(json: &str) -> Operation {
    serde_json::from_str(json).unwrap()
}

/// The name `elements` lists for building `id`.
fn name(engine: &Engine, id: u64) -> Option<String> {
    let building = engine
        .elements()
        .into_iter()
        .find(|element| element.id == Id(id))?;

    assert_eq!(building.kind, Kind::Building);

    building.name
}

#[test]
fn a_building_takes_a_name_and_gives_it_back_cleared() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    set(&mut engine, &[1], "name", Some(r#""Garage""#)).unwrap();

    assert_eq!(name(&engine, 1).as_deref(), Some("Garage"));
    assert!(engine.save().unwrap().contains(r#""name":"Garage""#));

    set(&mut engine, &[1], "name", None).unwrap();

    assert_eq!(name(&engine, 1), None);
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_name_changes_no_mesh_and_keeps_the_recipe() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = set(&mut engine, &[1], "name", Some(r#""Anbau""#)).unwrap();

    assert_eq!(answer, Answer::default());
    assert!(engine.save().unwrap().contains(r#""recipe""#));
}

#[test]
fn a_blank_name_or_one_past_80_characters_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let eighty = "ä".repeat(80);

    for refused in [r#""""#, r#""  ""#, &format!(r#""{eighty}x""#)] {
        assert_eq!(
            set(&mut engine, &[1], "name", Some(refused)),
            Err(Refusal {
                code: Code::InvalidName,
                ids: vec![Id(1)],
            })
        );
    }

    assert_eq!(engine.save().unwrap(), before);
    // Characters are counted, not bytes.
    set(&mut engine, &[1], "name", Some(&format!(r#""{eighty}""#))).unwrap();
}

#[test]
fn a_property_its_kind_has_not_is_refused_naming_the_ids() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        set(&mut engine, &[1, 2, 11], "name", Some(r#""Haus""#)),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(2), Id(11)],
        })
    );
    assert_eq!(
        set(&mut engine, &[1, 99], "name", Some(r#""Haus""#)),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(99)],
        })
    );
    assert_eq!(name(&engine, 1), None);
}

#[test]
fn several_ids_are_set_in_one_undo_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let mut other = super::roof(ReadyRoof::Pultdach);

    other.corner = [20.0, 0.0];
    let created = engine.apply(&Operation::PlaceRoof(other)).unwrap().created;
    let second = created.iter().min().unwrap().0;

    set(&mut engine, &[1, second], "name", Some(r#""Garage""#)).unwrap();

    assert_eq!(name(&engine, second).as_deref(), Some("Garage"));

    engine.undo().unwrap();

    assert_eq!((name(&engine, 1), name(&engine, second)), (None, None));
}

#[test]
fn a_named_building_saves_and_loads_the_same() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[1], "name", Some(r#""Garage""#)).unwrap();
    super::reloads(&engine);
}

#[test]
fn a_document_with_a_blank_name_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let saved = engine.save().unwrap();
    let blank = saved.replacen(r#""id":1,"#, r#""id":1,"name":" ","#, 1);

    assert_eq!(
        Engine::default().load(&blank),
        Err(Refusal {
            code: Code::InvalidName,
            ids: vec![Id(1)],
        })
    );
    engine.load(&saved).unwrap();
}

#[test]
fn a_part_s_roof_and_wall_colours_tint_its_faces_and_walls() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let roof = set(&mut engine, &[2], "roofColour", Some(r##""#a5452c""##)).unwrap();
    let tints = |answer: &Answer| -> Vec<(u64, Option<String>)> {
        let meshes = answer.changed.meshes.iter();

        meshes.map(|(id, mesh)| (id.0, mesh.tint.clone())).collect()
    };
    let red = Some("#a5452c".to_owned());

    assert_eq!(tints(&roof), [(11, red.clone()), (12, red.clone())]);

    let wall = set(&mut engine, &[2], "wallColour", Some(r##""#EDE3C8""##)).unwrap();
    let cream = Some("#EDE3C8".to_owned());

    assert_eq!(tints(&wall), [7, 8, 9, 10].map(|id| (id, cream.clone())));
    assert!(matches!(
        &engine.read(&[Id(2)]).unwrap().derived[&Id(2)],
        crate::Derived::Part { roof_colour, wall_colour, .. }
            if *roof_colour == red && *wall_colour == cream
    ));
    super::reloads(&engine);
}

#[test]
fn a_colour_cleared_draws_the_clay_again_and_saves_as_before() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    set(&mut engine, &[2], "roofColour", Some(r##""#383e42""##)).unwrap();

    let cleared = set(&mut engine, &[2], "roofColour", None).unwrap();

    assert!(
        cleared
            .changed
            .meshes
            .values()
            .all(|mesh| mesh.tint.is_none())
    );
    assert_eq!(cleared.changed.meshes.len(), 2);
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_colour_in_another_format_than_rrggbb_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for refused in [
        r#""red""#,
        r##""#abc""##,
        r##""#gggggg""##,
        r#""a5452c ""#,
        r##""#a5452c00""##,
    ] {
        assert_eq!(
            set(&mut engine, &[2], "wallColour", Some(refused)),
            Err(Refusal {
                code: Code::InvalidColour,
                ids: vec![Id(2)],
            })
        );
    }

    assert_eq!(
        set(&mut engine, &[1, 11], "roofColour", Some(r##""#a5452c""##)),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(1), Id(11)],
        })
    );
}

#[test]
fn a_document_with_a_colour_in_another_format_is_refused() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let saved = engine.save().unwrap();
    let red = saved.replacen(r#""id":2,"#, r#""id":2,"roofColour":"red","#, 1);

    assert_eq!(
        Engine::default().load(&red),
        Err(Refusal {
            code: Code::InvalidColour,
            ids: vec![Id(2)],
        })
    );
}

#[test]
fn a_building_made_again_from_its_recipe_keeps_its_name_and_colours() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[1], "name", Some(r#""Haus""#)).unwrap();
    set(&mut engine, &[2], "wallColour", Some(r##""#ede3c8""##)).unwrap();
    engine
        .apply(&sent(
            r#"{"op":"resize","id":1,"handle":"edge","edge":9,"value":2.0}"#,
        ))
        .unwrap();

    let saved = engine.save().unwrap();

    assert!(saved.contains(r#""recipe""#), "the recipe made it again");
    assert_eq!(name(&engine, 1).as_deref(), Some("Haus"));
    assert!(saved.contains(r##""wallColour":"#ede3c8""##));
}

#[test]
fn a_copied_building_keeps_its_name_and_colours() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    set(&mut engine, &[1], "name", Some(r#""Haus""#)).unwrap();
    set(&mut engine, &[2], "roofColour", Some(r##""#383e42""##)).unwrap();

    let copied = engine
        .apply(&sent(r#"{"op":"duplicate","ids":[1]}"#))
        .unwrap();
    let copy = copied.created.iter().min().unwrap().0;
    let tinted = copied
        .changed
        .meshes
        .values()
        .filter(|mesh| mesh.tint.is_some());

    assert_eq!(name(&engine, copy).as_deref(), Some("Haus"));
    assert_eq!(tinted.count(), 2);
}
