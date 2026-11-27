use super::draw_rectangle::rectangle;
use super::r#move::{drawn, moved, points};
use super::{close, face, heights, placed};
use crate::{Answer, Code, Engine, Id, Operation, ReadyRoof, Refusal, Resize};

/// A resize as a host sends it.
pub(super) fn resize(call: &str) -> Operation {
    serde_json::from_str(&format!(r#"{{"op":"resize",{call}}}"#)).unwrap()
}

fn resized(engine: &mut Engine, call: &str) -> Result<Answer, Refusal> {
    engine.apply(&resize(call))
}

#[test]
fn an_edge_handle_rebuilds_a_ready_roof_wider_with_every_id_kept() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    // The east edge, 2 m outward.
    let answer = resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":9,"value":2.0"#,
    )
    .unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    // The points east go with it, the recipe is 12 m wide, and no id was taken.
    assert_eq!(
        engine.save().unwrap(),
        before
            .replace(
                r#"{"id":5,"x":10.0,"z":8.0}"#,
                r#"{"id":5,"x":12.0,"z":8.0}"#
            )
            .replace(
                r#"{"id":6,"x":10.0,"z":0.0}"#,
                r#"{"id":6,"x":12.0,"z":0.0}"#
            )
            .replace(r#""width":10.0"#, r#""width":12.0"#)
    );
    assert!(before.contains(r#""width":10.0"#) && before.contains(r#"{"id":5,"x":10.0,"z":8.0}"#));
}

#[test]
fn the_west_and_the_north_edge_take_the_recipes_corner_along() {
    let (mut engine, _) = placed(ReadyRoof::Flachdach);
    let before = engine.save().unwrap();

    resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":7,"value":1.0"#,
    )
    .unwrap();
    resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":10,"value":-0.5"#,
    )
    .unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":-1.0,"z":0.5},{"id":4,"x":-1.0,"z":8.0},"#,
            r#"{"id":5,"x":10.0,"z":8.0},{"id":6,"x":10.0,"z":0.5}]"#,
        )
    );
    assert_eq!(
        engine.save().unwrap().replace(&points(&engine), ""),
        before
            .replace(&points(&placed(ReadyRoof::Flachdach).0), "")
            .replace(
                r#""corner":[0.0,0.0],"width":10.0,"depth":8.0"#,
                r#""corner":[-1.0,0.5],"width":11.0,"depth":7.5"#
            )
    );
}

#[test]
fn a_deeper_satteldach_keeps_its_top_and_takes_the_pitch_that_reaches_it() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // The south edge, 2 m outward: each face now runs 5 m in to the ridge 4 m up.
    let answer = resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":8,"value":2.0"#,
    )
    .unwrap();

    close(heights(&answer.changed, 2).0, 3.0);
    close(heights(&answer.changed, 2).1, 7.0);

    for id in [11, 12] {
        close(face(&answer.changed, id).0, 0.8_f64.atan().to_degrees());
    }

    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""depth":10.0,"eaveHeight":3.0,"top":7.0"#)
    );
}

#[test]
fn a_rebuilt_roof_keeps_the_overhang_set_on_its_edge() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let set = serde_json::from_str(r#"{"op":"setOverhang","edge":8,"overhang":1.25}"#).unwrap();

    engine.apply(&set).unwrap();
    resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":9,"value":2.0"#,
    )
    .unwrap();

    assert!(engine.save().unwrap().contains(concat!(
        r#"[{"edge":7,"overhang":0.3},{"edge":8,"overhang":1.25},"#,
        r#"{"edge":9,"overhang":0.3},{"edge":10,"overhang":0.5}]"#
    )));
}

#[test]
fn a_moved_and_turned_ready_roof_is_rebuilt_where_it_stands() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let turn = r#"{"op":"rotate","ids":[1],"centre":[0.0,0.0],"angle":90.0}"#;

    engine.apply(&moved(&[1], [2.0, 1.0])).unwrap();
    engine.apply(&serde_json::from_str(turn).unwrap()).unwrap();
    // Its north-west corner is at (-1, 2) now, and its east edge faces south, along z = 12.
    resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":9,"value":2.0"#,
    )
    .unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":-1.0,"z":2.0},{"id":4,"x":-9.0,"z":2.0},"#,
            r#"{"id":5,"x":-9.0,"z":14.0},{"id":6,"x":-1.0,"z":14.0}]"#,
        )
    );
    assert!(engine.save().unwrap().contains(concat!(
        r#""recipe":{"generator":"readyRoof","roof":"satteldach","corner":[-1.0,2.0],"#,
        r#""width":12.0,"depth":8.0,"eaveHeight":3.0,"top":7.0,"turn":90.0}"#
    )));
}

#[test]
fn an_edge_pulled_onto_or_past_the_one_across_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();

    for value in ["-10.0", "-11.0"] {
        assert_eq!(
            resized(
                &mut engine,
                &format!(r#""id":1,"handle":"edge","edge":9,"value":{value}"#)
            ),
            Err(Refusal {
                code: Code::CollapsingFace,
                ids: vec![Id(9)]
            })
        );
    }

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_value_that_is_no_number_is_refused() {
    let mut engine = drawn();
    let pulls = [
        Resize::Edge {
            id: Id(1),
            edge: Id(10),
            value: f64::NAN,
        },
        Resize::Edge {
            id: Id(1),
            edge: Id(10),
            value: f64::INFINITY,
        },
        Resize::Corner {
            id: Id(1),
            corner: Id(6),
            value: [1.0, f64::INFINITY],
        },
    ];

    for pull in pulls {
        assert_eq!(
            engine.apply(&Operation::Resize(pull)),
            Err(Refusal {
                code: Code::InvalidNumber,
                ids: vec![]
            })
        );
    }
}

#[test]
fn a_corner_handle_rebuilds_a_ready_roof_with_the_corner_across_kept() {
    let (mut engine, _) = placed(ReadyRoof::Walmdach);

    // The north-west corner, 1 m west and 2 m north.
    resized(
        &mut engine,
        r#""id":1,"handle":"corner","corner":3,"value":[-1.0,-2.0]"#,
    )
    .unwrap();
    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":-1.0,"z":-2.0},{"id":4,"x":-1.0,"z":8.0},"#,
            r#"{"id":5,"x":10.0,"z":8.0},{"id":6,"x":10.0,"z":-2.0}]"#,
        )
    );

    // The south-east one, 1 m west and 2 m south.
    resized(
        &mut engine,
        r#""id":1,"handle":"corner","corner":5,"value":[-1.0,2.0]"#,
    )
    .unwrap();
    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":-1.0,"z":-2.0},{"id":4,"x":-1.0,"z":10.0},"#,
            r#"{"id":5,"x":9.0,"z":10.0},{"id":6,"x":9.0,"z":-2.0}]"#,
        )
    );
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""corner":[-1.0,-2.0],"width":10.0,"depth":12.0"#)
    );
}

#[test]
fn a_building_without_a_recipe_stretches_from_the_side_across() {
    let mut engine = drawn();
    let before = engine.save().unwrap();
    // The east edge 1 m outward, then the west one 2 m.
    let answer = resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":10,"value":1.0"#,
    )
    .unwrap();

    resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":8,"value":2.0"#,
    )
    .unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":5.0,"z":-3.0},{"id":4,"x":-2.0,"z":-3.0},"#,
            r#"{"id":5,"x":-2.0,"z":0.0},{"id":6,"x":5.0,"z":0.0}]"#,
        )
    );
    assert_eq!(
        engine.save().unwrap().replace(&points(&engine), ""),
        before.replace(&points(&drawn()), "")
    );
}

#[test]
fn a_stretched_roof_keeps_its_pitches() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let set = serde_json::from_str(r#"{"op":"setPitch","face":11,"pitch":30.0}"#).unwrap();

    // A typed pitch drops the recipe.
    engine.apply(&set).unwrap();

    let before = engine.save().unwrap();
    let answer = resized(
        &mut engine,
        r#""id":1,"handle":"edge","edge":8,"value":2.0"#,
    )
    .unwrap();

    assert_eq!(face(&answer.changed, 11).0, 30.0);
    assert_eq!(face(&answer.changed, 12).0, 45.0);
    assert_eq!(
        engine.save().unwrap(),
        before
            .replace(
                r#"{"id":4,"x":0.0,"z":8.0}"#,
                r#"{"id":4,"x":0.0,"z":10.0}"#
            )
            .replace(
                r#"{"id":5,"x":10.0,"z":8.0}"#,
                r#"{"id":5,"x":10.0,"z":10.0}"#
            )
    );
}

/// The drawn rectangle with its south-east corner 2 m further east: north-east (4, -3),
/// north-west (0, -3), south-west (0, 0), south-east (6, 0).
fn slanted() -> Engine {
    let mut engine = drawn();

    engine.apply(&moved(&[6], [2.0, 0.0])).unwrap();

    engine
}

/// Where the scene's points are, in their order.
fn places(engine: &Engine) -> Vec<[f64; 2]> {
    let saved: serde_json::Value = serde_json::from_str(&points(engine)).unwrap();
    let points = saved.as_array().unwrap().iter();

    points
        .map(|point| [point["x"].as_f64().unwrap(), point["z"].as_f64().unwrap()])
        .collect()
}

fn near(places: &[[f64; 2]], to: &[[f64; 2]]) {
    assert_eq!(places.len(), to.len());

    for (place, to) in places.iter().zip(to) {
        close(place[0], to[0]);
        close(place[1], to[1]);
    }
}

#[test]
fn a_slanted_edge_stretches_the_building_square_to_itself() {
    let mut engine = slanted();
    // The east edge runs 2 m west on 3 m north: square to it, 3 m east go with 2 m south.
    let far = 13.0_f64.sqrt();

    resized(
        &mut engine,
        &format!(r#""id":1,"handle":"edge","edge":10,"value":{far}"#),
    )
    .unwrap();

    // The south-west corner, farthest behind the edge, stays; the north-west one, a third of
    // the way to it, goes a third as far.
    near(
        &places(&engine),
        &[
            [7.0, -5.0],
            [1.0, -3.0 - 2.0 / 3.0],
            [0.0, 0.0],
            [9.0, -2.0],
        ],
    );
}

#[test]
fn a_corner_handle_puts_a_slanted_corner_where_it_is_dragged() {
    let mut engine = slanted();

    resized(
        &mut engine,
        r#""id":1,"handle":"corner","corner":6,"value":[1.0,0.5]"#,
    )
    .unwrap();

    // First the south edge goes 7/6 m south, then the east one square to itself, the
    // south-west corner staying.
    near(
        &places(&engine),
        &[
            [4.0 + 61.0 / 54.0, -3.0 - 61.0 / 81.0],
            [25.0 / 54.0, -3.0 - 25.0 / 81.0],
            [0.0, 7.0 / 6.0],
            [7.0, 0.5],
        ],
    );
}

#[test]
fn a_square_corner_without_a_recipe_goes_exactly_where_it_is_dragged() {
    let mut engine = drawn();

    resized(
        &mut engine,
        r#""id":1,"handle":"corner","corner":6,"value":[1.0,0.5]"#,
    )
    .unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":5.0,"z":-3.0},{"id":4,"x":0.0,"z":-3.0},"#,
            r#"{"id":5,"x":0.0,"z":0.5},{"id":6,"x":5.0,"z":0.5}]"#,
        )
    );
}

#[test]
fn a_stretch_that_leaves_no_area_or_starts_from_an_edge_without_length_is_refused() {
    let refusal = |ids: &[u64]| {
        Err(Refusal {
            code: Code::CollapsingFace,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };
    let mut engine = drawn();

    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"edge","edge":10,"value":-4.0"#
        ),
        refusal(&[10])
    );
    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"corner","corner":6,"value":[1.0,-3.5]"#
        ),
        refusal(&[6])
    );

    // The south-east corner on the north-east one: the east edge has no direction. No edit
    // leaves an edge so, but a document may hold one.
    let collapsed = engine.save().unwrap().replacen(
        r#"{"id":6,"x":4.0,"z":0.0}"#,
        r#"{"id":6,"x":4.0,"z":-3.0}"#,
        1,
    );

    engine.load(&collapsed).unwrap();

    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"edge","edge":10,"value":1.0"#
        ),
        refusal(&[10])
    );
    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"corner","corner":6,"value":[1.0,0.0]"#
        ),
        refusal(&[10])
    );
}

#[test]
fn the_pitch_handle_makes_the_edit_a_typed_pitch_makes() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let (mut typed, _) = placed(ReadyRoof::Satteldach);
    let set = serde_json::from_str(r#"{"op":"setPitch","face":11,"pitch":30.0}"#).unwrap();

    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"pitch","face":11,"value":30.0"#
        ),
        typed.apply(&set)
    );
    assert_eq!(engine.save().unwrap(), typed.save().unwrap());
    assert!(!engine.save().unwrap().contains("recipe"));
}

#[test]
fn a_resize_of_what_is_no_building_or_by_a_handle_that_is_not_its_own_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let refusal = |code, id| {
        Err(Refusal {
            code,
            ids: vec![Id(id)],
        })
    };

    engine.apply(&rectangle()).unwrap();

    let before = engine.save().unwrap();

    for (call, refused) in [
        (
            r#""id":99,"handle":"edge","edge":9,"value":1.0"#,
            refusal(Code::UnknownId, 99),
        ),
        (
            r#""id":2,"handle":"edge","edge":9,"value":1.0"#,
            refusal(Code::WrongKind, 2),
        ),
        (
            r#""id":1,"handle":"edge","edge":99,"value":1.0"#,
            refusal(Code::UnknownId, 99),
        ),
        (
            r#""id":1,"handle":"edge","edge":3,"value":1.0"#,
            refusal(Code::WrongKind, 3),
        ),
        // The other building's edge, corner and face.
        (
            r#""id":1,"handle":"edge","edge":19,"value":1.0"#,
            refusal(Code::WrongKind, 19),
        ),
        (
            r#""id":1,"handle":"corner","corner":15,"value":[1.0,1.0]"#,
            refusal(Code::WrongKind, 15),
        ),
        (
            r#""id":1,"handle":"corner","corner":99,"value":[1.0,1.0]"#,
            refusal(Code::UnknownId, 99),
        ),
        (
            r#""id":1,"handle":"pitch","face":23,"value":30.0"#,
            refusal(Code::WrongKind, 23),
        ),
        (
            r#""id":1,"handle":"pitch","face":99,"value":30.0"#,
            refusal(Code::UnknownId, 99),
        ),
    ] {
        assert_eq!(resized(&mut engine, call), refused, "{call}");
    }

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_handle_takes_only_its_own_kind_of_value() {
    for call in [
        r#""id":1,"handle":"corner","corner":3,"value":2.0"#,
        r#""id":1,"handle":"edge","edge":9,"value":[1.0,0.0]"#,
        r#""id":1,"handle":"pitch","face":11,"value":[1.0,0.0]"#,
        r#""id":1,"handle":"edge","edge":9,"corner":3,"value":1.0"#,
        r#""id":1,"handle":"ridge","edge":9,"value":1.0"#,
        r#""id":1,"handle":"corner","corner":3,"value":[1.0,null]"#,
    ] {
        let read = serde_json::from_str::<Operation>(&format!(r#"{{"op":"resize",{call}}}"#));

        assert!(read.is_err(), "{call}");
    }
}

#[test]
fn a_dragged_resize_is_its_last_preview_as_one_step() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let pull = |value: &str| {
        resize(&format!(
            r#""id":1,"handle":"edge","edge":7,"value":{value}"#
        ))
    };

    engine.begin(&pull("0.5")).unwrap();
    engine.preview(&pull("1.0")).unwrap();
    assert_eq!(
        engine.preview(&pull("-20.0")).unwrap_err().code,
        Code::CollapsingFace
    );
    engine.preview(&pull("3.0")).unwrap();
    engine.commit().unwrap();

    let (mut once, _) = placed(ReadyRoof::Satteldach);

    once.apply(&pull("3.0")).unwrap();
    assert_eq!(engine.save().unwrap(), once.save().unwrap());

    engine.undo().unwrap();
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_cancelled_resize_leaves_the_document_as_it_was() {
    let mut engine = slanted();
    let before = engine.save().unwrap();
    let corner = r#""id":1,"handle":"corner","corner":6,"value":[1.0,0.5]"#;

    engine.begin(&resize(corner)).unwrap();
    engine.cancel().unwrap();

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_rebuild_makes_what_the_recipe_has_and_the_building_lacks_and_drops_what_it_has_not() {
    let (engine, _) = placed(ReadyRoof::Satteldach);
    let north = r#",{"id":12,"pitch":45.0,"baseEdge":10}"#;
    let pull = r#""id":1,"handle":"edge","edge":9,"value":2.0"#;

    // A Satteldach stored without its north face.
    let mut lacking = Engine::default();

    lacking
        .load(&engine.save().unwrap().replace(north, ""))
        .unwrap();

    let answer = resized(&mut lacking, pull).unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![Id(13)], &vec![]));
    assert!(
        lacking.save().unwrap().contains(
            r#"{"id":11,"pitch":45.0,"baseEdge":8},{"id":13,"pitch":45.0,"baseEdge":10}"#
        )
    );
    assert!(lacking.save().unwrap().contains(r#""nextId":14"#));

    // Two faces stored under a Pultdach's recipe.
    let mut spare = Engine::default();

    spare
        .load(&engine.save().unwrap().replace("satteldach", "pultdach"))
        .unwrap();

    let answer = resized(&mut spare, pull).unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![Id(12)]));
    close(face(&answer.changed, 11).0, 0.5_f64.atan().to_degrees());
}

/// The recipe's corner, width and depth as saved.
fn recipe(engine: &Engine) -> String {
    let saved = engine.save().unwrap();
    let (_, recipe) = saved.split_once(r#""corner":"#).unwrap();

    recipe.split_once(r#","eaveHeight""#).unwrap().0.to_owned()
}

#[test]
fn a_ready_roof_of_several_parts_is_sized_by_the_sides_of_its_whole_rectangle() {
    // The south part 2 with its edges 7 to 10 (west, south, east, north), the north part 12
    // with its edges 17 to 20.
    let (mut engine, _) = placed(ReadyRoof::VersetztesPultdach);
    let pulled = |engine: &mut Engine, edge: u64, value: f64| {
        resized(
            engine,
            &format!(r#""id":1,"handle":"edge","edge":{edge},"value":{value:?}"#),
        )
    };

    // The north part's west edge widens both parts, and takes the corner along.
    let answer = pulled(&mut engine, 17, 1.0).unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    assert_eq!(recipe(&engine), r#"[-1.0,0.0],"width":11.0,"depth":8.0"#);
    // The south part's south edge deepens the roof: the step stays over its middle.
    pulled(&mut engine, 8, 2.0).unwrap();
    assert_eq!(recipe(&engine), r#"[-1.0,0.0],"width":11.0,"depth":10.0"#);
    // The north part's north edge.
    pulled(&mut engine, 20, 1.0).unwrap();
    assert_eq!(recipe(&engine), r#"[-1.0,-1.0],"width":11.0,"depth":11.0"#);

    let reading = engine.read(&[Id(1)]).unwrap();

    close(heights(&reading, 2).1, 7.0);
    assert_eq!(
        super::sorted(&reading.meshes[&Id(10)]),
        [
            [-1000, 0, 4500],
            [-1000, 7000, 4500],
            [10000, 0, 4500],
            [10000, 7000, 4500]
        ]
    );

    // The south-west corner, where two sides of the rectangle meet.
    resized(
        &mut engine,
        r#""id":1,"handle":"corner","corner":4,"value":[-1.0,1.0]"#,
    )
    .unwrap();
    assert_eq!(recipe(&engine), r#"[-2.0,-1.0],"width":12.0,"depth":12.0"#);
}

#[test]
fn an_edge_inside_a_ready_roof_is_no_handle_of_its_size() {
    let (mut engine, _) = placed(ReadyRoof::VersetztesPultdach);
    let before = engine.save().unwrap();

    // The step: the south part's north edge 10, and the north part's south edge 18.
    for edge in [10, 18] {
        assert_eq!(
            resized(
                &mut engine,
                &format!(r#""id":1,"handle":"edge","edge":{edge},"value":1.0"#)
            ),
            Err(Refusal {
                code: Code::WrongKind,
                ids: vec![Id(edge)]
            })
        );
    }

    // The south part's north-west corner 3 lies on the step.
    assert_eq!(
        resized(
            &mut engine,
            r#""id":1,"handle":"corner","corner":3,"value":[1.0,1.0]"#
        ),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(10)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}
