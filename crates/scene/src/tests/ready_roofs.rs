//! The ready roofs beyond the first five (ADR 35), each on the 10 m by 8 m house with its eaves
//! at 3 m and its top at 7 m.

use super::draw_line::{draw, drawn};
use super::roof_from_lines::{edge, faces, lines};
use super::{close, face, heights, placed, sorted};
use crate::{
    Code, Derived, Engine, Id, Operation, Reading, ReadyRoof, Refusal, RoofFromLines, SetPitch,
};

type Flat = [f64; 2];

/// Everything in an engine.
fn all(engine: &Engine) -> Reading {
    let buildings: Vec<Id> = drawn(engine)
        .iter()
        .map(|building| Id(building.0))
        .collect();

    engine.read(&buildings).unwrap()
}

/// Each part's eave and ridge height in nanometres, sorted: what a part is, whatever its id.
fn parts(reading: &Reading) -> Vec<(i64, i64)> {
    #[expect(clippy::cast_possible_truncation, reason = "a house in nanometres")]
    let fine = |value: f64| (value * 1e9).round() as i64;
    let mut parts: Vec<(i64, i64)> = reading
        .derived
        .values()
        .filter_map(|value| match *value {
            Derived::Part {
                eave_height,
                ridge_height,
            } => Some((fine(eave_height), fine(ridge_height))),
            Derived::Face { .. }
            | Derived::Edge { .. }
            | Derived::WallItem { .. }
            | Derived::RoofItem { .. } => None,
        })
        .collect();

    parts.sort_unstable();

    parts
}

/// Asserts a roof drawn by lines alone has the faces, pitches and heights of its generator.
fn as_placed(traced: &Engine, roof: ReadyRoof) {
    let (placed, _) = placed(roof);
    let (traced, placed) = (all(traced), all(&placed));

    assert_eq!(faces(&traced), faces(&placed));
    assert_eq!(parts(&traced), parts(&placed));
}

/// The faces of the saved scene's first building's part `part`, each as its id, in order.
fn stored(engine: &Engine, part: usize) -> Vec<u64> {
    let saved: serde_json::Value = serde_json::from_str(&engine.save()).unwrap();
    let faces = saved["scene"]["buildings"][0]["parts"][part]["faces"]
        .as_array()
        .unwrap()
        .clone();

    faces
        .iter()
        .map(|face| face["id"].as_u64().unwrap())
        .collect()
}

/// The ready roofs' house as its roof's edge is seen from above: eaves north and south.
const WEST: f64 = -0.3;
const EAST: f64 = 10.3;
const NORTH: f64 = -0.5;
const SOUTH: f64 = 8.5;

/// A line across the house along x.
const fn across(z: f64) -> [Flat; 2] {
    [[WEST, z], [EAST, z]]
}

/// The outline of the house with eaves north and south, clicked round.
const GABLED: [Flat; 5] = [
    [WEST, NORTH],
    [WEST, SOUTH],
    [EAST, SOUTH],
    [EAST, NORTH],
    [WEST, NORTH],
];

fn pitch(engine: &mut Engine, face: u64, pitch: f64) -> Result<crate::Answer, Refusal> {
    engine.apply(&Operation::SetPitch(SetPitch {
        face: Id(face),
        pitch,
    }))
}

#[test]
fn a_mansarddach_breaks_a_sixth_of_its_depth_in_two_thirds_of_the_way_up() {
    let (engine, answer) = placed(ReadyRoof::Mansarddach);
    let reading = &answer.changed;

    // The lower faces 11 and 12 from the south and north eaves, the upper 13 and 14 on them.
    assert_eq!(answer.created, (1..=14).map(Id).collect::<Vec<_>>());
    close(face(reading, 11).0, 2.0_f64.atan().to_degrees());
    close(face(reading, 12).0, 2.0_f64.atan().to_degrees());
    close(face(reading, 13).0, 0.5_f64.atan().to_degrees());
    close(face(reading, 14).0, 0.5_f64.atan().to_degrees());
    close(heights(reading, 2).0, 3.0);
    close(heights(reading, 2).1, 7.0);
    // The lower south face: 0.5 m past its eave, a metre lower there, up to the break.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 2000, 8500],
            [-300, 5667, 6667],
            [10300, 2000, 8500],
            [10300, 5667, 6667]
        ]
    );
    // The upper south face: from the break to the ridge.
    assert_eq!(
        sorted(&reading.meshes[&Id(13)]),
        [
            [-300, 5667, 6667],
            [-300, 7000, 4000],
            [10300, 5667, 6667],
            [10300, 7000, 4000]
        ]
    );
    // A gable wall closes up to the break and the ridge.
    assert_eq!(
        sorted(&reading.meshes[&Id(7)]),
        [
            [0, 0, 0],
            [0, 0, 8000],
            [0, 3000, 0],
            [0, 3000, 8000],
            [0, 5667, 1333],
            [0, 5667, 6667],
            [0, 7000, 4000]
        ]
    );

    let saved: serde_json::Value = serde_json::from_str(&engine.save()).unwrap();
    let faces = &saved["scene"]["buildings"][0]["parts"][0]["faces"];

    // No height and no place of the break is stored: it lies on the face below.
    assert_eq!(faces[2]["levelLine"]["face"], 11);
    close(faces[2]["levelLine"]["inset"].as_f64().unwrap(), 8.0 / 6.0);
    assert_eq!(faces[2].as_object().unwrap().len(), 3);
}

#[test]
fn a_face_without_a_base_edge_keeps_its_level_line_under_a_typed_pitch() {
    let (mut engine, _) = placed(ReadyRoof::Mansarddach);

    // The upper south face at 45°: from the break, 5.667 m up at z = 6.667, it meets the upper
    // north face's 1 in 2 at z = 4.889.
    pitch(&mut engine, 13, 45.0).unwrap();

    let reading = engine.read(&[Id(2)]).unwrap();

    close(face(&reading, 13).0, 45.0);
    close(heights(&reading, 2).1, 3.0 + 8.0 / 3.0 + 16.0 / 9.0);
    assert_eq!(
        sorted(&reading.meshes[&Id(13)]),
        [
            [-300, 5667, 6667],
            [-300, 7444, 4889],
            [10300, 5667, 6667],
            [10300, 7444, 4889]
        ]
    );
}

#[test]
fn a_typed_pitch_of_the_face_below_keeps_the_break_in_place_and_moves_its_height() {
    let (mut engine, _) = placed(ReadyRoof::Mansarddach);

    pitch(&mut engine, 11, 45.0).unwrap();

    let reading = engine.read(&[Id(2)]).unwrap();

    // The break stays 1.333 m in from the south wall, now 1.333 m above the eave; the upper
    // face keeps its 1 in 2 from there.
    close(face(&reading, 13).0, 0.5_f64.atan().to_degrees());
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 2500, 8500],
            [-300, 4333, 6667],
            [10300, 2500, 8500],
            [10300, 4333, 6667]
        ]
    );
}

#[test]
fn a_document_whose_level_line_lies_on_no_pitched_face_of_its_part_is_refused() {
    let (engine, _) = placed(ReadyRoof::Mansarddach);
    let saved = engine.save();
    let line = r#""levelLine":{"face":11,"#;
    let refusal = |to: &str, code, ids: &[u64]| {
        assert!(saved.contains(line));
        assert_eq!(
            Engine::default().load(&saved.replacen(line, to, 1)),
            Err(Refusal {
                code,
                ids: ids.iter().copied().map(Id).collect()
            })
        );
    };

    // No face of the part, a face that lies on itself, and a base edge beside it.
    refusal(r#""levelLine":{"face":7,"#, Code::UnknownId, &[7]);
    refusal(r#""levelLine":{"face":13,"#, Code::MalformedDocument, &[13]);
    refusal(
        r#""baseEdge":8,"levelLine":{"face":11,"#,
        Code::MalformedDocument,
        &[13],
    );
    assert_eq!(
        Engine::default().load(&saved.replacen(r#""inset":1.3"#, r#""inset":-1.3"#, 1)),
        Err(Refusal {
            code: Code::InvalidNumber,
            ids: vec![Id(13)]
        })
    );
}

#[test]
fn a_deleted_face_takes_the_faces_that_lie_on_it() {
    let (mut engine, _) = placed(ReadyRoof::Mansarddach);
    let answer = engine
        .apply(&Operation::Delete(crate::Delete { ids: vec![Id(11)] }))
        .unwrap();

    assert_eq!(answer.deleted, [Id(11), Id(13)]);
    super::reloads(&engine);
}

#[test]
fn a_mansardwalmdach_is_a_walmdach_on_a_break_all_round() {
    let (_, answer) = placed(ReadyRoof::Mansardwalmdach);
    let reading = &answer.changed;

    // Lower faces 11 to 14 from the west, south, east and north eaves, the upper 15 to 18.
    assert_eq!(answer.created, (1..=18).map(Id).collect::<Vec<_>>());

    for lower in 11..=14 {
        close(face(reading, lower).0, 2.0_f64.atan().to_degrees());
        close(face(reading, lower + 4).0, 0.5_f64.atan().to_degrees());
    }

    close(heights(reading, 2).1, 7.0);
    // The upper south face: from the break, 1.333 m in and 5.667 m up, to the ridge's 2 m.
    assert_eq!(
        sorted(&reading.meshes[&Id(16)]),
        [
            [1333, 5667, 6667],
            [4000, 7000, 4000],
            [6000, 7000, 4000],
            [8667, 5667, 6667]
        ]
    );
    close(
        face(reading, 16).1,
        f64::midpoint(22.0 / 3.0, 2.0) * (8.0 / 3.0) * 1.25_f64.sqrt(),
    );
}

#[test]
fn a_tonnendach_is_six_flat_faces_on_the_arc_through_its_eaves_and_its_top() {
    let (_, answer) = placed(ReadyRoof::Tonnendach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (1..=16).map(Id).collect::<Vec<_>>());
    close(heights(reading, 2).1, 7.0);

    // 4 m up over half of 8 m is half a circle of 4 m: 1.333 m in it is √(16 − 2.667²) up.
    let over = |inset: f64| (inset * (8.0 - inset)).sqrt();
    let third = 4.0 / 3.0;

    for (lower, from, to) in [
        (11, 0.0, third),
        (13, third, 2.0 * third),
        (15, 2.0 * third, 4.0),
    ] {
        let pitch = ((over(to) - over(from)) / third).atan().to_degrees();

        // South and north alike.
        close(face(reading, lower).0, pitch);
        close(face(reading, lower + 1).0, pitch);
    }

    assert_eq!(
        sorted(&reading.meshes[&Id(13)]),
        [
            [-300, 5981, 6667],
            [-300, 6771, 5333],
            [10300, 5981, 6667],
            [10300, 6771, 5333]
        ]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(15)]),
        [
            [-300, 6771, 5333],
            [-300, 7000, 4000],
            [10300, 6771, 5333],
            [10300, 7000, 4000]
        ]
    );
}

#[test]
fn a_traced_mansarddach_is_its_lines_with_the_break_given_its_pitches() {
    let mut engine = Engine::default();
    let sixth = 8.0 / 6.0;

    draw(&mut engine, &GABLED).unwrap();

    for z in [sixth, 4.0, 8.0 - sixth] {
        draw(&mut engine, &across(z)).unwrap();
    }

    let edges = lines(&engine);
    let eaves = [
        edge(&engine, [WEST, SOUTH], [EAST, SOUTH]),
        edge(&engine, [EAST, NORTH], [WEST, NORTH]),
    ];
    let answer = engine
        .apply(&Operation::RoofFromLines(RoofFromLines {
            edges,
            eaves: eaves.to_vec(),
            steps: Vec::new(),
            eave_height: 3.0,
            top: Some(7.0),
        }))
        .unwrap();

    assert_eq!(answer.warnings, []);

    // The lines tell where the break is, not how high: every face rises alike to the top.
    let [south, north, upper_south, upper_north] = stored(&engine, 0)[..] else {
        panic!("not four faces");
    };

    for id in [south, north, upper_south, upper_north] {
        close(face(&all(&engine), id).0, 45.0);
    }

    assert_eq!(parts(&all(&engine)), [(3_000_000_000, 7_000_000_000)]);

    // Then the break is given its pitches, as a person does.
    for (id, slope) in [
        (south, 2.0_f64),
        (north, 2.0),
        (upper_south, 0.5),
        (upper_north, 0.5),
    ] {
        pitch(&mut engine, id, slope.atan().to_degrees()).unwrap();
    }

    as_placed(&engine, ReadyRoof::Mansarddach);
    super::reloads(&engine);
}

/// Makes a roof of every line drawn, eaves at 3 m and its top at 7 m, then types `slopes`, a
/// rise per metre each, into its faces in the order they are stored.
fn traced(engine: &mut Engine, eaves: &[[Flat; 2]], slopes: &[f64]) {
    let roof = RoofFromLines {
        edges: lines(engine),
        eaves: eaves.iter().map(|&[a, b]| edge(engine, a, b)).collect(),
        steps: Vec::new(),
        eave_height: 3.0,
        top: Some(7.0),
    };
    let answer = engine.apply(&Operation::RoofFromLines(roof)).unwrap();

    assert_eq!(answer.warnings, []);
    assert_eq!(stored(engine, 0).len(), slopes.len());

    for (id, slope) in stored(engine, 0).into_iter().zip(slopes) {
        pitch(engine, id, slope.atan().to_degrees()).unwrap();
    }
}

#[test]
fn a_traced_mansardwalmdach_is_its_lines_with_the_break_given_its_pitches() {
    let mut engine = Engine::default();
    let (west, north, east, south) = (-0.5, -0.5, 10.5, 8.5);
    let sixth = 8.0 / 6.0;
    let (left, top, right, bottom) = (sixth, sixth, 10.0 - sixth, 8.0 - sixth);
    let outline = [
        [west, north],
        [west, south],
        [east, south],
        [east, north],
        [west, north],
    ];
    let eaves: Vec<[Flat; 2]> = outline.windows(2).map(|side| [side[0], side[1]]).collect();
    // A mitre from each corner to the break and a hip on to the ridge; then the break.
    let inside: [&[Flat]; 4] = [
        &[
            [west, north],
            [left, top],
            [4.0, 4.0],
            [6.0, 4.0],
            [right, top],
            [east, north],
        ],
        &[[west, south], [left, bottom], [4.0, 4.0]],
        &[[6.0, 4.0], [right, bottom], [east, south]],
        &[
            [left, top],
            [left, bottom],
            [right, bottom],
            [right, top],
            [left, top],
        ],
    ];

    draw(&mut engine, &outline).unwrap();

    for chain in inside {
        draw(&mut engine, chain).unwrap();
    }

    traced(
        &mut engine,
        &eaves,
        &[2.0, 2.0, 2.0, 2.0, 0.5, 0.5, 0.5, 0.5],
    );
    as_placed(&engine, ReadyRoof::Mansardwalmdach);
}

#[test]
fn a_traced_tonnendach_is_its_strips_each_given_its_pitch() {
    let mut engine = Engine::default();
    let over = |inset: f64| (inset * (8.0 - inset)).sqrt();
    let strip = 8.0 / 6.0;
    let slope = |nth: f64| (over(nth * strip) - over((nth - 1.0) * strip)) / strip;

    draw(&mut engine, &GABLED).unwrap();

    for nth in 1..=5 {
        draw(&mut engine, &across(f64::from(nth) * strip)).unwrap();
    }

    traced(
        &mut engine,
        &[across(SOUTH), across(NORTH)],
        &[
            slope(1.0),
            slope(1.0),
            slope(2.0),
            slope(2.0),
            slope(3.0),
            slope(3.0),
        ],
    );
    as_placed(&engine, ReadyRoof::Tonnendach);
}

/// One part of a roof, as its lines are named for Roof from lines: its lines, the eaves and
/// the steps among them, each between two places, and its eave height and top.
struct Traced<'a> {
    lines: &'a [[Flat; 2]],
    eaves: &'a [[Flat; 2]],
    steps: &'a [[Flat; 2]],
    heights: (f64, Option<f64>),
}

impl Traced<'_> {
    /// Makes the part, and answers its faces' ids in the order they are stored.
    fn roofed(&self, engine: &mut Engine) -> Vec<Id> {
        let ids = |lines: &[[Flat; 2]]| lines.iter().map(|&[a, b]| edge(engine, a, b)).collect();
        let roof = RoofFromLines {
            edges: ids(self.lines),
            eaves: ids(self.eaves),
            steps: ids(self.steps),
            eave_height: self.heights.0,
            top: self.heights.1,
        };
        let answer = engine.apply(&Operation::RoofFromLines(roof)).unwrap();
        let faces = answer
            .created
            .iter()
            .copied()
            .filter(|id| matches!(answer.changed.derived.get(id), Some(Derived::Face { .. })));

        assert_eq!(answer.warnings, []);

        faces.collect()
    }
}

/// How many buildings, points, edges and parts the saved scene holds.
fn held(engine: &Engine) -> [usize; 4] {
    let saved: serde_json::Value = serde_json::from_str(&engine.save()).unwrap();
    let buildings = saved["scene"]["buildings"].as_array().unwrap();
    let count = |of: &str| -> usize {
        let each = buildings
            .iter()
            .map(|building| building[of].as_array().unwrap().len());

        each.sum()
    };

    [
        buildings.len(),
        count("points"),
        count("edges"),
        count("parts"),
    ]
}

#[test]
fn a_versetztes_pultdach_is_two_parts_that_step_where_their_high_sides_meet() {
    let (engine, answer) = placed(ReadyRoof::VersetztesPultdach);
    let reading = &answer.changed;

    // The south part 2 with its points, edges and face 11, then the north part 12 with face 21.
    assert_eq!(answer.created, (1..=21).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 8, 8, 2]);
    // The south part rises from its eave to the top over the middle, the north part two thirds
    // as high: the step between them is the south part's north wall.
    close(face(reading, 11).0, 45.0);
    close(face(reading, 21).0, (2.0_f64 / 3.0).atan().to_degrees());
    close(heights(reading, 2).0, 3.0);
    close(heights(reading, 2).1, 7.0);
    close(heights(reading, 12).0, 3.0);
    close(heights(reading, 12).1, 3.0 + 8.0 / 3.0);
    // Neither roof reaches past the step.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 2500, 8500],
            [-300, 7000, 4000],
            [10300, 2500, 8500],
            [10300, 7000, 4000]
        ]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(21)]),
        [
            [-300, 2667, -500],
            [-300, 5667, 4000],
            [10300, 2667, -500],
            [10300, 5667, 4000]
        ]
    );
    // The south part's north wall, edge 10, stands to the top.
    assert_eq!(
        sorted(&reading.meshes[&Id(10)]),
        [
            [0, 0, 4000],
            [0, 7000, 4000],
            [10000, 0, 4000],
            [10000, 7000, 4000]
        ]
    );
    super::reloads(&engine);
}

#[test]
fn a_traced_versetztes_pultdach_is_two_parts_of_one_drawing_made_one_after_the_other() {
    let mut engine = Engine::default();
    let step = across(4.0);

    draw(&mut engine, &GABLED).unwrap();
    draw(&mut engine, &step).unwrap();

    let south = Traced {
        lines: &[
            [[WEST, 4.0], [WEST, SOUTH]],
            across(SOUTH),
            [[EAST, SOUTH], [EAST, 4.0]],
            step,
        ],
        eaves: &[across(SOUTH)],
        steps: &[step],
        heights: (3.0, Some(7.0)),
    };
    let north = Traced {
        lines: &[
            [[WEST, NORTH], [WEST, 4.0]],
            across(NORTH),
            [[EAST, 4.0], [EAST, NORTH]],
            step,
        ],
        eaves: &[across(NORTH)],
        steps: &[step],
        heights: (3.0, Some(7.0)),
    };

    south.roofed(&mut engine);
    // The step's line and the north half's stay lines of the same building: the south part
    // takes a point at each end of the step and an edge along it of its own.
    assert_eq!(held(&engine), [1, 8, 8, 1]);

    let lower = north.roofed(&mut engine)[0];

    assert_eq!(held(&engine), [1, 8, 8, 2]);
    // The lines do not tell that the north part ends lower: its pitch does.
    pitch(&mut engine, lower.0, (2.0_f64 / 3.0).atan().to_degrees()).unwrap();
    as_placed(&engine, ReadyRoof::VersetztesPultdach);
    super::reloads(&engine);
}
