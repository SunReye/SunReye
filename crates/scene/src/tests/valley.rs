//! Faces whose planes meet where the wall line turns inward: an L-shaped house, loaded.

use super::{close, corners, face, heights, sorted};
use crate::{Code, Engine, Id, Reading, Refusal};

/// An L-shaped house, eaves at 3 m, every face at 45°: faces 15 west, 16 south, 17 south of
/// the yard (its base edge 11) and 18 west of it (base edge 12); the east and north ends are
/// gables. No overhang.
pub(super) fn house() -> String {
    let points = [[0, 0], [0, 12], [12, 12], [12, 6], [6, 6], [6, 0]];
    let points: Vec<String> = (2..)
        .zip(points)
        .map(|(id, [x, z])| format!(r#"{{"id":{id},"x":{x}.0,"z":{z}.0}}"#))
        .collect();
    let edges: Vec<String> = (0..6)
        .map(|at| {
            format!(
                r#"{{"id":{},"from":{},"to":{}}}"#,
                8 + at,
                2 + at,
                2 + (at + 1) % 6
            )
        })
        .collect();
    let wall_line: Vec<String> = (8..14)
        .map(|edge| format!(r#"{{"edge":{edge},"overhang":0.0}}"#))
        .collect();
    let faces: Vec<String> = [(15, 8), (16, 9), (17, 11), (18, 12)]
        .iter()
        .map(|(id, base)| format!(r#"{{"id":{id},"pitch":45.0,"baseEdge":{base}}}"#))
        .collect();

    format!(
        concat!(
            r#"{{"version":1,"nextId":19,"scene":{{"buildings":[{{"id":1,"points":[{}],"#,
            r#""edges":[{}],"parts":[{{"id":14,"wallLine":[{}],"eaveHeight":3.0,"faces":[{}]}}]}}]}}}}"#
        ),
        points.join(","),
        edges.join(","),
        wall_line.join(","),
        faces.join(",")
    )
}

fn loaded() -> Reading {
    Engine::default().load(&house()).unwrap().changed
}

#[test]
fn faces_over_a_corner_turned_inward_meet_in_a_valley() {
    let reading = loaded();

    // The valley runs from the inner corner at the eave height up to where the ridges meet,
    // and neither face goes on under the other past it.
    for id in [17, 18] {
        let corners = sorted(&reading.meshes[&Id(id)]);

        assert!(corners.contains(&[6000, 3000, 6000]));
        assert!(corners.contains(&[3000, 6000, 9000]));
        assert!(corners.iter().all(|corner| corner[1] >= 3000));
    }

    close(heights(&reading, 14).1, 6.0);
}

#[test]
fn a_valleyed_roof_covers_its_outline_once() {
    let reading = loaded();
    let root = std::f64::consts::SQRT_2;

    close(face(&reading, 15).1, 31.5 * root);
    close(face(&reading, 16).1, 31.5 * root);
    close(face(&reading, 17).1, 22.5 * root);
    close(face(&reading, 18).1, 22.5 * root);
}

#[test]
fn every_corner_of_a_face_lies_on_its_plane() {
    let reading = loaded();

    // West face: 3 m at x = 0, a metre up per metre east.
    for corner in corners(&reading.meshes[&Id(15)]) {
        assert_eq!(corner[1], 3000 + corner[0]);
    }

    // South of the yard: 3 m at z = 6, a metre up per metre south.
    for corner in corners(&reading.meshes[&Id(17)]) {
        assert_eq!(corner[1], 3000 + corner[2] - 6000);
    }
}

#[test]
fn a_gable_wall_of_a_valleyed_roof_closes_up_to_its_ridge() {
    let reading = loaded();

    // The north end: its ridge at x = 3.
    assert_eq!(
        corners(&reading.meshes[&Id(13)]),
        [
            [6000, 0, 0],
            [0, 0, 0],
            [0, 3000, 0],
            [3000, 6000, 0],
            [6000, 3000, 0]
        ]
    );
}

#[test]
fn a_face_based_on_an_edge_that_is_not_of_its_wall_line_is_refused() {
    let saved = house().replacen(r#""baseEdge":12"#, r#""baseEdge":2"#, 1);

    assert_eq!(
        Engine::default().load(&saved),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(2)]
        })
    );
}

#[test]
fn a_level_face_over_a_wall_line_that_turns_inward_covers_it_once_facing_up() {
    let faces = r#""faces":[{"id":15,"pitch":0.0,"height":3.0}]"#;
    let start = house().find(r#""faces""#).unwrap();
    let saved = format!("{}{faces}}}]}}]}}}}", &house()[..start]);
    let reading = Engine::default().load(&saved).unwrap().changed;
    let mesh = &reading.meshes[&Id(15)];

    close(face(&reading, 15).1, 108.0);
    assert_eq!(mesh.indices.len(), 12);
    assert!(
        super::draw_rectangle::normals(mesh)
            .iter()
            .all(|&[x, y, z]| x == 0.0 && y > 0.0 && z == 0.0)
    );
}
