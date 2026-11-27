//! Arms joined in one part (ADR 30, *Where planes meet*): T-shaped houses, crosses, stems
//! with their own ridge height, under unequal pitches and overhangs. Loaded, not traced.

use super::{close, corners, face, heights};
use crate::{Engine, Id, Reading};

type Flat = [f64; 2];

/// A part over `walls`, eaves at 3 m: building 1, points from 2, then the edges in the wall
/// line's order, the part, and a face for each of `faces`, a side's place and a pitch.
pub(super) fn part(walls: &[Flat], overhangs: &[f64], faces: &[(usize, f64)]) -> String {
    let count = walls.len();
    let points: Vec<String> = (2..)
        .zip(walls)
        .map(|(id, [x, z])| format!(r#"{{"id":{id},"x":{x:?},"z":{z:?}}}"#))
        .collect();
    let edges: Vec<String> = (0..count)
        .map(|at| {
            format!(
                r#"{{"id":{},"from":{},"to":{}}}"#,
                2 + count + at,
                2 + at,
                2 + (at + 1) % count
            )
        })
        .collect();
    let wall_line: Vec<String> = (0..count)
        .map(|at| {
            let overhang = overhangs.get(at).copied().unwrap_or_default();

            format!(r#"{{"edge":{},"overhang":{overhang:?}}}"#, 2 + count + at)
        })
        .collect();
    let first = 3 + 2 * count;
    let faces: Vec<String> = (first..)
        .zip(faces)
        .map(|(id, (side, pitch))| {
            format!(
                r#"{{"id":{id},"pitch":{pitch:?},"baseEdge":{}}}"#,
                2 + count + side
            )
        })
        .collect();

    format!(
        concat!(
            r#"{{"version":1,"nextId":{},"scene":{{"buildings":[{{"id":1,"points":[{}],"#,
            r#""edges":[{}],"parts":[{{"id":{},"wallLine":[{}],"eaveHeight":3.0,"faces":[{}]}}]}}]}}}}"#
        ),
        first + faces.len(),
        points.join(","),
        edges.join(","),
        first - 1,
        wall_line.join(","),
        faces.join(",")
    )
}

fn loaded(document: &str) -> Reading {
    Engine::default().load(document).unwrap().changed
}

/// A T-shaped house: a bar 12 m by 6 m along x and a stem 4 m wide running 6 m south from its
/// middle. Edges 10 to 17: the west gable, the bar's south eave west of the stem, the stem's
/// west eave, its gable, its east eave, the bar's south eave east of the stem, the east gable
/// and the north eave. Faces 19 north, 20 south (based on the west piece), 21 and 22 the
/// stem's west and east.
const T: [Flat; 8] = [
    [0.0, 0.0],
    [0.0, 6.0],
    [4.0, 6.0],
    [4.0, 12.0],
    [8.0, 12.0],
    [8.0, 6.0],
    [12.0, 6.0],
    [12.0, 0.0],
];

fn t_house(overhangs: &[f64], pitches: [f64; 4]) -> Reading {
    let [north, south, west, east] = pitches;

    loaded(&part(
        &T,
        overhangs,
        &[(7, north), (1, south), (2, west), (4, east)],
    ))
}

/// Every wall's top lies at or above the eaves, 3 m: the roof is nowhere under them.
fn never_under_its_eaves(reading: &Reading, edges: std::ops::Range<u64>) {
    for edge in edges {
        let wall = corners(&reading.meshes[&Id(edge)]);

        assert!(
            wall.iter()
                .all(|corner| corner[1] == 0 || corner[1] >= 3000),
            "{edge}: {wall:?}"
        );
    }
}

/// A face's area seen from above.
fn level(reading: &Reading, id: u64) -> f64 {
    let (pitch, area) = face(reading, id);

    area * pitch.to_radians().cos()
}

#[test]
fn a_stems_roof_stops_at_the_bars_and_is_nowhere_under_the_eaves() {
    let reading = t_house(&[], [45.0; 4]);

    never_under_its_eaves(&reading, 10..18);
    // The bar's east gable closes up to its ridge at 6 m, as if no stem were there.
    assert_eq!(
        corners(&reading.meshes[&Id(16)]),
        [
            [12000, 0, 6000],
            [12000, 0, 0],
            [12000, 3000, 0],
            [12000, 6000, 3000],
            [12000, 3000, 6000]
        ]
    );
    close(heights(&reading, 18).1, 6.0);
}

#[test]
fn a_t_shaped_roof_covers_its_outline_once() {
    let reading = t_house(&[], [45.0; 4]);

    // The stem's ridge, 5 m up, runs into the bar's south face 2 m in from its eave.
    close(level(&reading, 19), 36.0);
    close(level(&reading, 20), 32.0);
    close(level(&reading, 21), 14.0);
    close(level(&reading, 22), 14.0);

    for id in [21, 22] {
        assert!(super::sorted(&reading.meshes[&Id(id)]).contains(&[6000, 5000, 4000]));
    }
}

/// The level areas of faces `from` on.
fn covered(reading: &Reading, faces: std::ops::Range<u64>) -> f64 {
    faces.map(|id| level(reading, id)).sum()
}

#[test]
fn a_t_shaped_roof_of_unequal_pitches_and_overhangs_covers_its_outline_once() {
    // Eaves reach 0.5 m, the three gables' verges 0.3 m.
    let overhangs = [0.3, 0.5, 0.5, 0.3, 0.5, 0.5, 0.3, 0.5];
    let reading = t_house(&overhangs, [45.0, 40.0, 50.0, 30.0]);

    never_under_its_eaves(&reading, 10..18);
    // The bar 12.6 m by 7 m, the stem 5 m by 5.8 m beyond it.
    close(covered(&reading, 19..23), 88.2 + 29.0);
    // The bar's ridge, where its faces of 45° and 40° meet.
    let rise = 6.0 / (1.0 + 1.0 / 40.0_f64.to_radians().tan());

    close(heights(&reading, 18).1, 3.0 + rise);
}

#[test]
fn a_valley_under_overhangs_runs_on_from_the_walls_corner_to_the_roofs_edge() {
    let overhangs = [0.3, 0.5, 0.5, 0.3, 0.5, 0.5, 0.3, 0.5];
    let reading = t_house(&overhangs, [45.0; 4]);

    // East of the stem the bar's south face and the stem's east face meet from where the
    // stem's ridge ends, over the walls' corner, down to the roof's inner corner.
    for id in [20, 22] {
        let corners = super::sorted(&reading.meshes[&Id(id)]);

        assert!(corners.contains(&[6000, 5000, 4000]), "{corners:?}");
        assert!(corners.contains(&[8000, 3000, 6000]), "{corners:?}");
        assert!(corners.contains(&[8500, 2500, 6500]), "{corners:?}");
    }

    // And west of it, the same between the bar's south face and the stem's west face.
    for id in [20, 21] {
        let corners = super::sorted(&reading.meshes[&Id(id)]);

        assert!(corners.contains(&[4000, 3000, 6000]), "{corners:?}");
        assert!(corners.contains(&[3500, 2500, 6500]), "{corners:?}");
    }
}

#[test]
fn a_stem_wider_than_its_bar_carries_its_higher_ridge_through() {
    // A bar 12 m by 4 m, a stem 6 m wide from x = 3: its ridge lies 6 m up, the bar's 5 m.
    let walls = [
        [0.0, 0.0],
        [0.0, 4.0],
        [3.0, 4.0],
        [3.0, 10.0],
        [9.0, 10.0],
        [9.0, 4.0],
        [12.0, 4.0],
        [12.0, 0.0],
    ];
    // The bar's south eave is two faces, one each side of the stem, on one plane.
    let faces = [(7, 45.0), (1, 45.0), (2, 45.0), (4, 45.0), (5, 45.0)];
    let reading = loaded(&part(&walls, &[], &faces));

    never_under_its_eaves(&reading, 10..18);
    close(heights(&reading, 18).1, 6.0);
    close(covered(&reading, 19..24), 48.0 + 36.0);
    // The bar's gables still close at its own ridge.
    assert!(corners(&reading.meshes[&Id(16)]).contains(&[12000, 5000, 2000]));
}

#[test]
fn a_cross_of_two_stems_covers_its_outline_once() {
    // A bar 12 m by 6 m with a stem 4 m wide to the north and one to the south.
    let walls = [
        [0.0, 0.0],
        [0.0, 6.0],
        [4.0, 6.0],
        [4.0, 10.0],
        [8.0, 10.0],
        [8.0, 6.0],
        [12.0, 6.0],
        [12.0, 0.0],
        [8.0, 0.0],
        [8.0, -4.0],
        [4.0, -4.0],
        [4.0, 0.0],
    ];
    // South eave, south stem's west and east, north eave (its east piece), north stem's
    // east and west.
    let faces = [1, 2, 4, 7, 8, 10].map(|side| (side, 45.0));
    let reading = loaded(&part(&walls, &[], &faces));

    never_under_its_eaves(&reading, 14..26);
    close(heights(&reading, 26).1, 6.0);
    close(covered(&reading, 27..33), 72.0 + 16.0 + 16.0);
    // Each stem's ridge, 5 m up, ends 2 m inside the bar.
    assert!(super::sorted(&reading.meshes[&Id(28)]).contains(&[6000, 5000, 4000]));
    assert!(super::sorted(&reading.meshes[&Id(31)]).contains(&[6000, 5000, 2000]));
}

#[test]
fn a_stem_on_a_gable_wall_ends_the_bars_ridge_at_that_wall() {
    // A bar 6 m wide running 12 m south, its ridge along z, and a stem 2 m wide on its south
    // gable.
    let walls = [
        [0.0, 0.0],
        [0.0, 12.0],
        [2.0, 12.0],
        [2.0, 16.0],
        [4.0, 16.0],
        [4.0, 12.0],
        [6.0, 12.0],
        [6.0, 0.0],
    ];
    let faces = [(0, 45.0), (6, 45.0), (2, 45.0), (4, 45.0)];
    let reading = loaded(&part(&walls, &[], &faces));

    never_under_its_eaves(&reading, 10..18);
    close(covered(&reading, 19..23), 72.0 + 8.0);
    // The bar's north gable closes at its own ridge, 6 m up, over where the stem would run.
    assert_eq!(
        corners(&reading.meshes[&Id(17)]),
        [
            [6000, 0, 0],
            [0, 0, 0],
            [0, 3000, 0],
            [3000, 6000, 0],
            [6000, 3000, 0]
        ]
    );
    // The stem's own gable closes at its ridge, 4 m up: the bar's, 6 m up, does not run on.
    assert_eq!(
        corners(&reading.meshes[&Id(13)]),
        [
            [2000, 0, 16000],
            [4000, 0, 16000],
            [4000, 3000, 16000],
            [3000, 4000, 16000],
            [2000, 3000, 16000]
        ]
    );
}

#[test]
fn a_turned_t_shaped_house_is_roofed_as_one_square_to_the_axes() {
    let overhangs = [0.3, 0.5, 0.5, 0.3, 0.5, 0.5, 0.3, 0.5];
    let faces = [(7, 45.0), (1, 40.0), (2, 50.0), (4, 30.0)];
    let mut engine = Engine::default();

    engine.load(&part(&T, &overhangs, &faces)).unwrap();

    let square = engine.read(&[Id(1)]).unwrap();
    let turn = crate::Rotate {
        ids: vec![Id(1)],
        centre: [1.0, 2.0],
        angle: 33.0,
    };

    engine.apply(&crate::Operation::Rotate(turn)).unwrap();

    let turned = engine.read(&[Id(1)]).unwrap();

    for id in 19..23 {
        let (was, is) = (face(&square, id).1, face(&turned, id).1);

        assert!((was - is).abs() < 1e-6, "{id}: {was} is not {is}");
    }

    close(heights(&turned, 18).1, heights(&square, 18).1);
}

#[test]
fn a_face_reaches_past_its_wall_under_the_other_arms_overhang_at_either_corner() {
    // West of the stem the bar's south eave does not overhang and the stem's reaches 0.5 m:
    // there the bar's south face, the higher of the two, runs on to the stem's roof edge.
    let overhangs = [0.3, 0.0, 0.5, 0.3, 0.5, 0.5, 0.3, 0.5];
    let reading = t_house(&overhangs, [45.0; 4]);
    let south = super::sorted(&reading.meshes[&Id(20)]);

    assert!(south.contains(&[3500, 3000, 6000]), "{south:?}");
    assert!(south.contains(&[3500, 2500, 6500]), "{south:?}");
    never_under_its_eaves(&reading, 10..18);
}

#[test]
fn faces_of_joined_arms_face_up_under_their_overhangs() {
    let overhangs = [0.3, 0.5, 0.5, 0.3, 0.5, 0.5, 0.3, 0.5];
    let reading = t_house(&overhangs, [45.0, 40.0, 50.0, 30.0]);

    for id in 19..23 {
        let normals = super::draw_rectangle::normals(&reading.meshes[&Id(id)]);

        assert!(
            normals.iter().all(|normal| normal[1] > 0.0),
            "{id}: {normals:?}"
        );
    }
}

#[test]
fn a_mansard_roof_over_a_wall_line_that_turns_inward_meets_in_valleys_too() {
    // The L-shaped house of `valley`, each of its four faces at 60° up to a break 1 m in,
    // and on each a face at 30°.
    let lower = super::valley::house().replace(r#""pitch":45.0"#, r#""pitch":60.0"#);
    let upper: Vec<String> = (15..19)
        .map(|below| {
            format!(
                r#"{{"id":{},"pitch":30.0,"levelLine":{{"face":{below},"inset":1.0}}}}"#,
                below + 4
            )
        })
        .collect();
    let saved = lower
        .replace(
            r#""baseEdge":12}"#,
            &format!(r#""baseEdge":12}},{}"#, upper.join(",")),
        )
        .replace(r#""nextId":19"#, r#""nextId":23"#);
    let mut engine = Engine::default();
    let reading = engine.load(&saved).unwrap().changed;

    never_under_its_eaves(&reading, 8..14);
    // 12 m square less the yard, 6 m square.
    close(covered(&reading, 15..23), 108.0);
    // Each arm is 6 m wide: its ridge lies 3 m in, a root of 3 up the break and 2 m at 30°.
    let rise = 3.0_f64.sqrt() + 2.0 / 3.0_f64.sqrt();

    close(heights(&reading, 14).1, 3.0 + rise);
    super::reloads(&engine);
}
