use super::delete_point::deleted as point_deleted;
use super::draw_rectangle::beside;
use super::r#move::drawn;
use super::{heights, placed, reloads};
use crate::{Answer, Code, Delete, Engine, Id, Mesh, Operation, ReadyRoof, Refusal};

pub(super) fn deleted(ids: &[u64]) -> Operation {
    Operation::Delete(Delete {
        ids: ids.iter().copied().map(Id).collect(),
    })
}

fn apply(engine: &mut Engine, ids: &[u64]) -> Result<Answer, Refusal> {
    engine.apply(&deleted(ids))
}

const EMPTY: &str = r#"{"version":1,"nextId":12,"scene":{"buildings":[]}}"#;

#[test]
fn a_deleted_building_goes_with_all_it_is_made_of() {
    let mut engine = drawn();

    engine.apply(&beside(10.0)).unwrap();

    let answer = apply(&mut engine, &[1]).unwrap();

    assert_eq!(answer.deleted, (1..=11).map(Id).collect::<Vec<_>>());
    // Only the grid object, which stands by the first building that is left.
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [Id(0)]
    );
    // The other building is as it was.
    assert_eq!(engine.read(&[Id(12)]), {
        let mut both = drawn();

        both.apply(&beside(10.0)).unwrap();
        both.read(&[Id(12)])
    });
    reloads(&engine);
}

#[test]
fn a_deleted_part_takes_its_wall_line_along_and_the_last_one_its_building() {
    let mut engine = drawn();
    let answer = apply(&mut engine, &[2]).unwrap();

    assert_eq!(answer.deleted, (0..=11).map(Id).collect::<Vec<_>>());
    assert_eq!(engine.save().unwrap(), EMPTY);
}

/// A house 4 m square with a garage 2 m wide against its east wall, edge 10, each under a
/// flat face: parts 15 and 16, faces 17 and 18.
pub(super) fn garaged() -> Engine {
    let mut engine = Engine::default();
    let side = |edge: u64| format!(r#"{{"edge":{edge},"overhang":0.0}}"#);
    let part = |id: u64, edges: [u64; 4], face: u64| {
        format!(
            r#"{{"id":{id},"wallLine":[{}],"eaveHeight":3.0,"faces":[{{"id":{face},"pitch":0.0,"height":3.0}}]}}"#,
            edges.map(side).join(",")
        )
    };
    let points = [[0, 0], [0, 4], [4, 4], [4, 0], [6, 4], [6, 0]];
    let points: Vec<String> = (2..)
        .zip(points)
        .map(|(id, [x, z])| format!(r#"{{"id":{id},"x":{x}.0,"z":{z}.0}}"#))
        .collect();
    // The house's west, south, east and north; the garage's south, east and north.
    let edges = [[2, 3], [3, 4], [4, 5], [5, 2], [4, 6], [6, 7], [7, 5]];
    let edges: Vec<String> = (8..)
        .zip(edges)
        .map(|(id, [from, to])| format!(r#"{{"id":{id},"from":{from},"to":{to}}}"#))
        .collect();

    engine
        .load(&format!(
            r#"{{"version":1,"nextId":19,"scene":{{"buildings":[{{"id":1,"points":[{}],"edges":[{}],"parts":[{},{}]}}]}}}}"#,
            points.join(","),
            edges.join(","),
            part(15, [8, 9, 10, 11], 17),
            part(16, [12, 13, 14, 10], 18)
        ))
        .unwrap();

    engine
}

#[test]
fn a_deleted_part_leaves_the_edges_another_part_stands_on() {
    let mut engine = garaged();
    let answer = apply(&mut engine, &[16]).unwrap();

    // The garage, its face, its three own edges and its two own points.
    assert_eq!(answer.deleted, [6, 7, 12, 13, 14, 16, 18].map(Id));
    assert_eq!(engine.read(&[Id(15)]), garaged().read(&[Id(15)]));
    reloads(&engine);
}

#[test]
fn a_deleted_face_leaves_its_part_to_the_other_faces() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &[11]).unwrap();

    assert_eq!(answer.deleted, [Id(11)]);
    // The north face goes on rising to the south wall.
    assert_eq!(heights(&answer.changed, 2), (3.0, 11.0));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""faces":[{"id":12,"pitch":45.0,"baseEdge":10}]"#)
    );
    assert!(!engine.save().unwrap().contains(r#""recipe""#));
    reloads(&engine);
}

#[test]
fn a_deleted_edge_opens_its_wall_line_and_the_part_goes_leaving_lines() {
    let mut engine = drawn();
    let answer = apply(&mut engine, &[9]).unwrap();

    // No part is left: the grid object goes too.
    assert_eq!(answer.deleted, [0, 2, 9, 11].map(Id));
    // The walls under the edges that stay are no longer there to draw.
    assert_eq!(
        answer.changed.meshes,
        [7, 8, 10].map(|id| (Id(id), Mesh::default())).into()
    );
    assert!(engine.save().unwrap().contains(concat!(
        r#""edges":[{"id":7,"from":3,"to":4},{"id":8,"from":4,"to":5},"#,
        r#"{"id":10,"from":6,"to":3}],"parts":[]"#
    )));
    reloads(&engine);

    // The last lines take their points and the building along.
    assert_eq!(
        apply(&mut engine, &[7, 8, 10]).unwrap().deleted,
        [1, 3, 4, 5, 6, 7, 8, 10].map(Id)
    );
    assert_eq!(engine.save().unwrap(), EMPTY);
}

#[test]
fn a_deleted_point_joins_its_edges_as_delete_point_does() {
    let (mut engine, mut other) = (drawn(), drawn());

    apply(&mut engine, &[5]).unwrap();
    other.apply(&point_deleted(5)).unwrap();

    assert_eq!(engine.save().unwrap(), other.save().unwrap());
}

#[test]
fn elements_deleted_together_with_what_they_are_of_go_once() {
    let mut engine = drawn();

    assert_eq!(
        apply(&mut engine, &[5, 11, 1, 9]).unwrap().deleted,
        (0..=11).map(Id).collect::<Vec<_>>()
    );
    assert_eq!(engine.save().unwrap(), EMPTY);
}

#[test]
fn a_delete_of_no_element_or_one_that_leaves_no_face_is_refused() {
    let mut engine = drawn();
    let before = engine.save().unwrap();
    let refused = |code, id| {
        Err(Refusal {
            code,
            ids: vec![Id(id)],
        })
    };

    assert_eq!(apply(&mut engine, &[1, 99]), refused(Code::UnknownId, 99));
    // Two corners of a rectangle: two edges bound nothing.
    assert_eq!(
        apply(&mut engine, &[5, 6]),
        refused(Code::CollapsingFace, 11)
    );
    assert_eq!(engine.save().unwrap(), before);
}
