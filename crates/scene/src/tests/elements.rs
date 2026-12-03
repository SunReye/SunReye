//! The scene's elements as one list (#932): what the editor looks among for the box, a part's
//! building and what a building or part is drawn with, so that it keeps no list of its own.

use super::draw_line::draw;
use super::r#move::moved;
use super::place_dormer::dormer as on_face;
use super::placed;
use super::standing::dormer;
use crate::{Element, Engine, Id, Kind, Operation, ReadyDormer, ReadyRoof, Standing};

/// Element `id` of building 1, of `part` where it has one.
const fn of(id: u64, kind: Kind, part: Option<u64>) -> Element {
    Element {
        id: Id(id),
        kind,
        building: Id(1),
        part: match part {
            Some(part) => Some(Id(part)),
            None => None,
        },
        standing: None,
        opening: None,
        obstacle: None,
        name: None,
        field: None,
        device: None,
        roof: None,
        turned_ridge: false,
    }
}

fn part(id: u64, standing: Standing) -> Element {
    Element {
        standing: Some(standing),
        ..of(id, Kind::Part, None)
    }
}

#[test]
fn every_element_is_listed_with_its_kind_building_and_part_and_each_part_with_its_standing() {
    // The Satteldach, part 2, and the dormer on its south face 11, part 21.
    let point = |id| of(id, Kind::Point, Some(if id < 13 { 2 } else { 21 }));
    let face = |id| of(id, Kind::Face, Some(if id < 13 { 2 } else { 21 }));

    assert_eq!(
        dormer().elements(),
        [
            // The grid object, its own building.
            vec![Element {
                building: Id(0),
                ..of(0, Kind::Grid, None)
            }],
            vec![
                Element {
                    roof: Some(ReadyRoof::Satteldach),
                    ..of(1, Kind::Building, None)
                },
                part(2, Standing::Ground)
            ],
            (3..=6).map(point).collect(),
            (7..=10).map(|id| of(id, Kind::Edge, Some(2))).collect(),
            vec![face(11), face(12)],
            (13..=16).map(point).collect(),
            (17..=20).map(|id| of(id, Kind::Edge, Some(21))).collect(),
            vec![part(21, Standing::Face(Id(11))), face(22)],
        ]
        .concat()
    );
}

#[test]
fn a_drawings_points_and_lines_are_of_its_building_and_no_part() {
    let mut engine = Engine::default();

    draw(&mut engine, &[[0.0, 0.0], [4.0, 0.0]]).unwrap();

    // Its building's id comes after its points' and its line's.
    let drawing = |id, kind| Element {
        building: Id(4),
        ..of(id, kind, None)
    };

    assert_eq!(
        engine.elements(),
        [
            drawing(1, Kind::Point),
            drawing(2, Kind::Point),
            drawing(3, Kind::Edge),
            drawing(4, Kind::Building),
        ]
    );
}

#[test]
fn during_a_drag_the_list_is_the_scene_as_last_previewed_and_leaves_nothing_out() {
    let mut engine = placed(ReadyRoof::Satteldach).0;
    let before = engine.elements();

    engine
        .begin(&Operation::PlaceDormer(on_face(
            ReadyDormer::Schleppgaube,
            None,
        )))
        .unwrap();

    let during = engine.elements();
    let dormer = during
        .iter()
        .find(|element| element.kind == Kind::Part && element.id != Id(2));

    assert_eq!(
        dormer.and_then(|part| part.standing),
        Some(Standing::Face(Id(11)))
    );
    // The dormer is a part more, which no recipe makes: the building loses its roof's name.
    assert!(
        before
            .iter()
            .all(|element| during.iter().any(|now| now.id == element.id))
    );

    let mut engine = super::standing::dormer();
    let before = engine.elements();

    engine.begin(&moved(&[21], [1.0, 0.0])).unwrap();

    // A part moved is no roof its recipe makes: the building loses its roof's name, and no more.
    let unnamed = |elements: Vec<Element>| {
        elements
            .into_iter()
            .map(|element| Element {
                roof: None,
                ..element
            })
            .collect::<Vec<_>>()
    };

    assert_eq!(unnamed(engine.elements()), unnamed(before));
}

/// What building 1's element says of its roof, as the wire has it.
fn roofing(engine: &Engine) -> (Option<serde_json::Value>, Option<serde_json::Value>) {
    let elements = engine.elements();
    let building = elements
        .iter()
        .find(|element| element.kind == Kind::Building && element.id == Id(1))
        .unwrap();
    let wire = serde_json::to_value(building).unwrap();

    (wire.get("roof").cloned(), wire.get("turnedRidge").cloned())
}

#[test]
fn a_buildings_element_names_its_ready_roof_and_whether_its_ridge_is_turned() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);

    assert_eq!(roofing(&engine), (Some("walmdach".into()), None));

    engine
        .apply(&super::openings::operation(
            &serde_json::json!({"op": "reshape", "building": 1, "turnRidge": true}),
        ))
        .unwrap();

    assert_eq!(
        roofing(&engine),
        (Some("walmdach".into()), Some(true.into()))
    );
}

#[test]
fn a_building_no_ready_roof_made_names_no_roof() {
    let mut engine = Engine::default();

    engine
        .apply(&super::openings::operation(&serde_json::json!(
            {"op": "placeTemplate", "template": "lHouse", "corner": [0, 0]}
        )))
        .unwrap();
    assert_eq!(roofing(&engine), (None, None));

    let mut drawn = Engine::default();

    drawn
        .apply(&super::openings::operation(&serde_json::json!(
            {"op": "drawRectangle", "corners": [[0, 0], [4, 3]], "eaveHeight": 3}
        )))
        .unwrap();
    assert_eq!(roofing(&drawn), (None, None));
}
