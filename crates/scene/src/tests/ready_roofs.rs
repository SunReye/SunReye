//! The ready roofs beyond the first five (ADR 35), each on the 10 m by 8 m house with its eaves
//! at 3 m and its top at 7 m.

use super::draw_line::{draw, drawn};
use super::roof_from_lines::{edge, faces, lines};
use super::{close, face, heights, placed, sorted};
use crate::{
    Code, Derived, Engine, Id, Operation, Reading, ReadyRoof, Refusal, RoofFromLines, SetPitch,
};

use super::Flat;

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
                ..
            } => Some((fine(eave_height), fine(ridge_height))),
            Derived::Face { .. }
            | Derived::Edge { .. }
            | Derived::WallItem { .. }
            | Derived::Opening { .. }
            | Derived::Balcony { .. }
            | Derived::Equipment { .. }
            | Derived::GroundEquipment { .. }
            | Derived::RoofItem { .. }
            | Derived::RoofChimney { .. }
            | Derived::RoofWindow { .. }
            | Derived::ExistingPv { .. }
            | Derived::Obstacle { .. }
            | Derived::GroundSurface { .. }
            | Derived::CarPlace { .. }
            | Derived::Fence { .. }
            | Derived::ModuleType { .. }
            | Derived::OptimizerType { .. }
            | Derived::Optimizer { .. }
            | Derived::MicroInverterType { .. }
            | Derived::MicroInverter { .. }
            | Derived::AcCircuit { .. }
            | Derived::PvString { .. }
            | Derived::ModuleField { .. }
            | Derived::RackField { .. }
            | Derived::Module { .. }
            | Derived::Point { .. } => None,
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
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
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
    assert_eq!(answer.created, (0..=14).map(Id).collect::<Vec<_>>());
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

    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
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
    let saved = engine.save().unwrap();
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
    assert_eq!(answer.created, (0..=18).map(Id).collect::<Vec<_>>());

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

    assert_eq!(answer.created, (0..=16).map(Id).collect::<Vec<_>>());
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
            standing: crate::Standing::Ground,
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
        standing: crate::Standing::Ground,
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
            standing: crate::Standing::Ground,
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
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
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
    assert_eq!(answer.created, (0..=21).map(Id).collect::<Vec<_>>());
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

/// The eave and ridge heights of each part of a reading, in the order of their ids.
fn tops(reading: &Reading) -> Vec<(f64, f64)> {
    let parts = reading.derived.iter();
    let parts = parts.filter(|(_, value)| matches!(value, Derived::Part { .. }));
    let parts = parts.map(|(id, _)| heights(reading, id.0));

    parts.collect()
}

#[test]
fn a_sheddach_is_three_pultdach_teeth_each_stepping_down_to_the_next() {
    let (engine, answer) = placed(ReadyRoof::Sheddach);
    let reading = &answer.changed;

    // From the north: the parts 2, 12 and 22 with the faces 11, 21 and 31.
    assert_eq!(answer.created, (0..=31).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 12, 12, 3]);

    for face in [11, 21, 31] {
        close(super::face(reading, face).0, 1.5_f64.atan().to_degrees());
    }

    assert_eq!(tops(reading), [(3.0, 7.0); 3]);
    // The north tooth: from its eave on the step, 2.667 m in, to 0.3 m past the north wall.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 3000, 2667],
            [-300, 7450, -300],
            [10300, 3000, 2667],
            [10300, 7450, -300]
        ]
    );
    // The south tooth reaches past its eave.
    assert_eq!(
        sorted(&reading.meshes[&Id(31)]),
        [
            [-300, 2250, 8500],
            [-300, 7000, 5333],
            [10300, 2250, 8500],
            [10300, 7000, 5333]
        ]
    );
}

#[test]
fn a_schmetterlingsdach_is_two_parts_whose_eaves_meet_in_the_middle() {
    let (engine, answer) = placed(ReadyRoof::Schmetterlingsdach);
    let reading = &answer.changed;

    assert_eq!(answer.created, (0..=21).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 8, 8, 2]);
    close(face(reading, 11).0, 45.0);
    close(face(reading, 21).0, 45.0);
    assert_eq!(tops(reading), [(3.0, 7.0); 2]);
    // The north part falls from 0.3 m past its north wall to the middle, the south part from
    // 0.3 m past its south wall.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 3000, 4000],
            [-300, 7300, -300],
            [10300, 3000, 4000],
            [10300, 7300, -300]
        ]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(21)]),
        [
            [-300, 3000, 4000],
            [-300, 7300, 8300],
            [10300, 3000, 4000],
            [10300, 7300, 8300]
        ]
    );
}

#[test]
fn a_schleppdach_drags_a_satteldachs_south_face_on_at_half_its_pitch() {
    let (engine, answer) = placed(ReadyRoof::Schleppdach);
    let reading = &answer.changed;

    // The Satteldach over the north two thirds, part 2 with its south face 11 and north face
    // 12, its eaves a third of the way up; the dragged part 13 with face 22 from the eaves.
    assert_eq!(answer.created, (0..=22).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 8, 8, 2]);
    close(face(reading, 11).0, 45.0);
    close(face(reading, 12).0, 45.0);
    close(face(reading, 22).0, 0.5_f64.atan().to_degrees());
    for (top, to) in tops(reading)
        .iter()
        .zip([(3.0 + 4.0 / 3.0, 7.0), (3.0, 3.0 + 4.0 / 3.0)])
    {
        close(top.0, to.0);
        close(top.1, to.1);
    }
    // The dragged face goes on where the south face ends, over the wall between them.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 4333, 5333],
            [-300, 7000, 2667],
            [10300, 4333, 5333],
            [10300, 7000, 2667]
        ]
    );
    assert_eq!(
        sorted(&reading.meshes[&Id(22)]),
        [
            [-300, 2750, 8500],
            [-300, 4333, 5333],
            [10300, 2750, 8500],
            [10300, 4333, 5333]
        ]
    );
}

#[test]
fn a_flachdach_mit_attika_is_a_level_roof_inside_a_parapet_of_four_parts() {
    let (engine, answer) = placed(ReadyRoof::FlachdachMitAttika);
    let reading = &answer.changed;

    // The parapet's west, south, east and north parts 2, 12, 22 and 32, then the roof 42.
    assert_eq!(answer.created, (0..=51).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 20, 20, 5]);
    assert_eq!(
        tops(reading),
        [(7.0, 7.0), (7.0, 7.0), (7.0, 7.0), (7.0, 7.0), (3.0, 3.0)]
    );
    // The west parapet: 0.3 m wide between its mitres, 0.3 m past the wall, level at the top.
    assert_eq!(
        sorted(&reading.meshes[&Id(11)]),
        [
            [-300, 7000, -300],
            [-300, 7000, 8300],
            [300, 7000, 300],
            [300, 7000, 7700]
        ]
    );
    // The roof lies inside it, at the eave height.
    assert_eq!(
        sorted(&reading.meshes[&Id(51)]),
        [
            [300, 3000, 300],
            [300, 3000, 7700],
            [9700, 3000, 300],
            [9700, 3000, 7700]
        ]
    );
    // The parapet's inner wall, the west part's edge 9, stands from the ground to its top.
    assert_eq!(
        sorted(&reading.meshes[&Id(9)]),
        [
            [300, 0, 300],
            [300, 0, 7700],
            [300, 7000, 300],
            [300, 7000, 7700]
        ]
    );
}

#[test]
fn a_roof_too_small_for_its_parapet_is_refused() {
    let narrow = crate::PlaceRoof {
        width: 0.6,
        ..super::roof(ReadyRoof::FlachdachMitAttika)
    };

    assert_eq!(
        Engine::default().apply(&Operation::PlaceRoof(narrow)),
        Err(Refusal::of(Code::CollapsingFace))
    );
}

#[test]
fn a_krueppelwalmdach_is_a_satteldach_whose_gables_end_in_hips_from_halfway_up() {
    let (engine, answer) = placed(ReadyRoof::Krueppelwalmdach);
    let reading = &answer.changed;

    // The Satteldach, part 2 with ten corners and the faces 23 and 24, then the west hip 25
    // with face 32 and the east hip 33 with face 40.
    assert_eq!(answer.created, (0..=40).map(Id).collect::<Vec<_>>());
    assert_eq!(held(&engine), [1, 16, 16, 3]);
    close(face(reading, 23).0, 45.0);
    close(face(reading, 24).0, 45.0);
    close(face(reading, 32).0, 45.0);
    close(face(reading, 40).0, 45.0);
    assert_eq!(tops(reading), [(3.0, 7.0), (5.0, 7.0), (5.0, 7.0)]);
    // The west hip: from its eave, 5 m up and 0.5 m past the gable wall, to the ridge's end.
    assert_eq!(
        sorted(&reading.meshes[&Id(32)]),
        [[-500, 4500, 1500], [-500, 4500, 6500], [2000, 7000, 4000]]
    );
    // The south face: 100 m² of roof over the walls less the two hips' quarters, and its
    // overhangs: 0.5 m along the eave and 0.3 m along each verge up to the hip. Seen from
    // above, 10.6 m by 4.5 m less a triangle of 2.3 m by 2.3 m at each end.
    close(face(reading, 23).1, (47.7 - 5.29) * 2.0_f64.sqrt());
    super::reloads(&engine);
}

/// The ready roofs' house as its roof's edge is seen from above with verges all round.
const VERGED: [Flat; 5] = [
    [WEST, WEST],
    [WEST, 8.3],
    [EAST, 8.3],
    [EAST, WEST],
    [WEST, WEST],
];

/// A line along z at `x`, in pieces between the places `zs`.
fn down(x: f64, zs: &[f64]) -> Vec<[Flat; 2]> {
    zs.windows(2).map(|z| [[x, z[0]], [x, z[1]]]).collect()
}

/// The lines of the band of the house from `north` to `south`, a rectangle across its whole
/// width whose sides lie at the places `zs`.
fn band(zs: &[f64]) -> Vec<[Flat; 2]> {
    let ends = [across(zs[0]), across(zs[zs.len() - 1])];

    [down(WEST, zs), down(EAST, zs), ends.to_vec()].concat()
}

#[test]
fn a_traced_sheddach_is_three_parts_each_made_of_its_own_loop() {
    let mut engine = Engine::default();
    let third = 8.0 / 3.0;

    draw(
        &mut engine,
        &[
            [WEST, WEST],
            [WEST, SOUTH],
            [EAST, SOUTH],
            [EAST, WEST],
            [WEST, WEST],
        ],
    )
    .unwrap();
    draw(&mut engine, &across(third)).unwrap();
    draw(&mut engine, &across(2.0 * third)).unwrap();

    // The middle tooth first: both its long sides are steps, and stay lines for its neighbours.
    for (north, south) in [(third, 2.0 * third), (WEST, third), (2.0 * third, SOUTH)] {
        let steps: Vec<[Flat; 2]> = [north, south]
            .into_iter()
            .filter(|z| (0.0..8.0).contains(z))
            .map(across)
            .collect();

        Traced {
            lines: &band(&[north, south]),
            eaves: &[across(south)],
            steps: &steps,
            heights: (3.0, Some(7.0)),
        }
        .roofed(&mut engine);
    }

    assert_eq!(held(&engine), [1, 12, 12, 3]);
    as_placed(&engine, ReadyRoof::Sheddach);
    super::reloads(&engine);
}

#[test]
fn a_traced_schmetterlingsdach_is_two_parts_with_their_eaves_on_one_line() {
    let mut engine = Engine::default();
    let middle = across(4.0);

    draw(&mut engine, &VERGED).unwrap();
    draw(&mut engine, &middle).unwrap();

    for zs in [[WEST, 4.0], [4.0, 8.3]] {
        Traced {
            lines: &band(&zs),
            eaves: &[middle],
            steps: &[middle],
            heights: (3.0, Some(7.0)),
        }
        .roofed(&mut engine);
    }

    assert_eq!(held(&engine), [1, 8, 8, 2]);
    as_placed(&engine, ReadyRoof::Schmetterlingsdach);
}

#[test]
fn a_traced_schleppdach_is_a_satteldach_and_a_part_from_lower_eaves() {
    let mut engine = Engine::default();
    let third = 8.0 / 3.0;
    let (joint, halfway) = (across(2.0 * third), 3.0 + 4.0 / 3.0);

    draw(&mut engine, &GABLED).unwrap();
    draw(&mut engine, &across(third)).unwrap();
    draw(&mut engine, &joint).unwrap();

    // The Satteldach's south eave lies on the line the dragged part begins at.
    Traced {
        lines: &[band(&[NORTH, third, 2.0 * third]), vec![across(third)]].concat(),
        eaves: &[across(NORTH), joint],
        steps: &[joint],
        heights: (halfway, Some(7.0)),
    }
    .roofed(&mut engine);
    Traced {
        lines: &band(&[2.0 * third, SOUTH]),
        eaves: &[across(SOUTH)],
        steps: &[joint],
        heights: (3.0, Some(halfway)),
    }
    .roofed(&mut engine);

    // The ridge's ends stay points of the Satteldach's gable walls.
    assert_eq!(held(&engine), [1, 10, 10, 2]);
    as_placed(&engine, ReadyRoof::Schleppdach);
}

#[test]
fn a_traced_flachdach_mit_attika_is_its_parapets_four_pieces_and_then_its_roof() {
    let mut engine = Engine::default();
    let outer = [[WEST, WEST], [WEST, 8.3], [EAST, 8.3], [EAST, WEST]];
    let inner = [[0.3, 0.3], [0.3, 7.7], [9.7, 7.7], [9.7, 0.3]];

    draw(&mut engine, &VERGED).unwrap();
    draw(
        &mut engine,
        &[inner[0], inner[1], inner[2], inner[3], inner[0]],
    )
    .unwrap();

    for corner in 0..4 {
        draw(&mut engine, &[outer[corner], inner[corner]]).unwrap();
    }

    // Each piece between two mitres, level at the top; its inner line stays for the roof.
    for side in 0..4 {
        let next = (side + 1) % 4;
        let steps = [
            [outer[next], inner[next]],
            [inner[next], inner[side]],
            [inner[side], outer[side]],
        ];

        Traced {
            lines: &[vec![[outer[side], outer[next]]], steps.to_vec()].concat(),
            eaves: &[],
            steps: &steps,
            heights: (7.0, None),
        }
        .roofed(&mut engine);
    }

    let round: Vec<[Flat; 2]> = (0..4)
        .map(|side| [inner[side], inner[(side + 1) % 4]])
        .collect();

    Traced {
        lines: &round,
        eaves: &[],
        steps: &round,
        heights: (3.0, None),
    }
    .roofed(&mut engine);

    assert_eq!(held(&engine), [1, 20, 20, 5]);
    as_placed(&engine, ReadyRoof::FlachdachMitAttika);
    super::reloads(&engine);
}

/// A Krüppelwalmdach's lines as they are seen from above: the hips' eaves reach 0.5 m past the
/// gable walls, the verges 0.3 m, so each hip line runs on from the verge's end to the eave's.
fn half_hipped(engine: &mut Engine) {
    let outline = [
        [WEST, NORTH],
        [WEST, 1.7],
        [-0.5, 1.5],
        [-0.5, 6.5],
        [WEST, 6.3],
        [WEST, SOUTH],
        [EAST, SOUTH],
        [EAST, 6.3],
        [10.5, 6.5],
        [10.5, 1.5],
        [EAST, 1.7],
        [EAST, NORTH],
        [WEST, NORTH],
    ];

    draw(engine, &outline).unwrap();
    draw(engine, &[[WEST, 1.7], [2.0, 4.0], [8.0, 4.0], [EAST, 1.7]]).unwrap();
    draw(engine, &[[WEST, 6.3], [2.0, 4.0]]).unwrap();
    draw(engine, &[[8.0, 4.0], [EAST, 6.3]]).unwrap();
}

/// A hip line of the west (0) or east (1) gable, north (0) or south (1) of the ridge: its
/// piece inside the verges, and its piece on to the hip's eave.
fn hip_line(gable: usize, side: usize) -> [[Flat; 2]; 2] {
    let (verge, eave, ridge) = ([WEST, EAST][gable], [-0.5, 10.5][gable], [2.0, 8.0][gable]);
    let [at_verge, at_eave] = [[1.7, 1.5], [6.3, 6.5]][side];

    [
        [[verge, at_verge], [ridge, 4.0]],
        [[verge, at_verge], [eave, at_eave]],
    ]
}

#[test]
fn a_traced_krueppelwalmdach_is_a_satteldach_and_a_hip_in_each_gable() {
    let mut engine = Engine::default();
    let cuts = [
        hip_line(0, 0)[0],
        hip_line(0, 1)[0],
        hip_line(1, 0)[0],
        hip_line(1, 1)[0],
    ];
    let gabled = [
        vec![across(NORTH), across(SOUTH), [[2.0, 4.0], [8.0, 4.0]]],
        down(WEST, &[NORTH, 1.7]),
        down(WEST, &[6.3, SOUTH]),
        down(EAST, &[NORTH, 1.7]),
        down(EAST, &[6.3, SOUTH]),
        cuts.to_vec(),
    ];

    half_hipped(&mut engine);
    Traced {
        lines: &gabled.concat(),
        eaves: &[across(SOUTH), across(NORTH)],
        steps: &cuts,
        heights: (3.0, Some(7.0)),
    }
    .roofed(&mut engine);

    for (gable, eave) in [-0.5, 10.5].into_iter().enumerate() {
        let front = [[eave, 1.5], [eave, 6.5]];
        let sides = [hip_line(gable, 0), hip_line(gable, 1)].concat();

        Traced {
            lines: &[vec![front], sides.clone()].concat(),
            eaves: &[front],
            steps: &sides,
            heights: (5.0, Some(7.0)),
        }
        .roofed(&mut engine);
    }

    // Nothing is left of the lines, and no point but the parts' corners.
    assert_eq!(held(&engine), [1, 16, 16, 3]);

    let (placed, _) = placed(ReadyRoof::Krueppelwalmdach);
    let (traced, placed) = (all(&engine), all(&placed));

    // A wall line that turns inward is drawn in triangles cut from wherever it starts: the
    // faces are the same, their corners in another order and number.
    assert_eq!(parts(&traced), parts(&placed));

    for (traced, placed) in faces(&traced).iter().zip(faces(&placed)) {
        assert_eq!((traced.0, traced.1), (placed.0, placed.1));
    }

    super::reloads(&engine);
}

/// Every ready roof.
const ROOFS: [ReadyRoof; 14] = [
    ReadyRoof::Satteldach,
    ReadyRoof::Pultdach,
    ReadyRoof::VersetztesPultdach,
    ReadyRoof::Flachdach,
    ReadyRoof::FlachdachMitAttika,
    ReadyRoof::Walmdach,
    ReadyRoof::Krueppelwalmdach,
    ReadyRoof::Zeltdach,
    ReadyRoof::Mansarddach,
    ReadyRoof::Mansardwalmdach,
    ReadyRoof::Schleppdach,
    ReadyRoof::Sheddach,
    ReadyRoof::Schmetterlingsdach,
    ReadyRoof::Tonnendach,
];

/// Where `ready` stands in [`ROOFS`]: a new roof does not compile until it is listed.
const fn listed(ready: ReadyRoof) -> usize {
    match ready {
        ReadyRoof::Satteldach => 0,
        ReadyRoof::Pultdach => 1,
        ReadyRoof::VersetztesPultdach => 2,
        ReadyRoof::Flachdach => 3,
        ReadyRoof::FlachdachMitAttika => 4,
        ReadyRoof::Walmdach => 5,
        ReadyRoof::Krueppelwalmdach => 6,
        ReadyRoof::Zeltdach => 7,
        ReadyRoof::Mansarddach => 8,
        ReadyRoof::Mansardwalmdach => 9,
        ReadyRoof::Schleppdach => 10,
        ReadyRoof::Sheddach => 11,
        ReadyRoof::Schmetterlingsdach => 12,
        ReadyRoof::Tonnendach => 13,
    }
}

#[test]
fn every_ready_roof_loads_back_to_the_same_document_and_reading() {
    for (at, placing) in ROOFS.into_iter().enumerate() {
        assert_eq!(listed(placing), at);

        let (engine, answer) = placed(placing);
        let mut again = Engine::default();
        let loaded = again.load(&engine.save().unwrap()).unwrap();

        assert_eq!(again.save().unwrap(), engine.save().unwrap());
        assert_eq!(loaded.changed, answer.changed);
    }
}

#[test]
fn every_ready_roof_placed_turned_about_its_corner_keeps_its_pitches_areas_and_heights() {
    for placing in ROOFS {
        let (_, square) = placed(placing);
        let mut engine = Engine::default();
        let turned = crate::PlaceRoof {
            corner: [2.0, 1.0],
            turn: 30.0,
            ..super::roof(placing)
        };
        let turned = engine.apply(&Operation::PlaceRoof(turned)).unwrap().changed;

        assert_eq!(parts(&turned), parts(&square.changed), "{placing:?}");

        for (turned, square) in faces(&turned).iter().zip(faces(&square.changed)) {
            assert!((turned.0 - square.0).abs() < 1000, "{placing:?} pitch");
            assert!((turned.1 - square.1).abs() < 1000, "{placing:?} area");
        }

        // Clockwise seen from above: what stood 8 m south of the corner stands 30° on to the
        // west of south, and nothing stands east of the corner's own side.
        let walls = turned.meshes.values().flat_map(super::corners);
        let ground: Vec<[i64; 3]> = walls.filter(|corner| corner[1] == 0).collect();

        assert!(
            ground.contains(&[2000 - 4000, 0, 1000 + 6928]),
            "{placing:?}"
        );
        assert!(
            ground.contains(&[2000 + 8660, 0, 1000 + 5000]),
            "{placing:?}"
        );
    }
}

#[test]
fn a_ready_roof_whose_parts_do_not_run_west_south_east_north_is_sized_by_where_an_edge_lies() {
    // A parapet's east part 22 runs along its outer edge 27 first; its inner edge is 29.
    let (mut engine, _) = placed(ReadyRoof::FlachdachMitAttika);
    let pulled = |engine: &mut Engine, edge: u64| {
        let call = format!(r#""id":1,"handle":"edge","edge":{edge},"value":1.0"#);

        engine.apply(&super::resize::resize(&call))
    };

    assert_eq!(
        pulled(&mut engine, 29),
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(29)]
        })
    );

    let answer = pulled(&mut engine, 27).unwrap();

    assert_eq!((&answer.created, &answer.deleted), (&vec![], &vec![]));
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""width":11.0,"depth":8.0"#)
    );
    // Every part is made again: the roof inside the parapet is a metre wider.
    assert_eq!(
        sorted(&engine.read(&[Id(51)]).unwrap().meshes[&Id(51)]),
        [
            [300, 3000, 300],
            [300, 3000, 7700],
            [10700, 3000, 300],
            [10700, 3000, 7700]
        ]
    );
}

#[test]
fn a_face_on_a_face_that_merges_away_lies_on_the_one_that_keeps_its_id() {
    // A Mansarddach whose south eave is two edges, 8 and 16, each under a lower face: 11 over
    // the 3 m piece, with the upper face 13 on it, and 17 over the 7 m piece.
    let saved = placed(ReadyRoof::Mansarddach).0.save().unwrap();
    let lower = r#"{"id":11,"pitch":63.43494882292201,"baseEdge":8}"#;
    let edits = [
        (
            r#"{"id":6,"x":10.0,"z":0.0}]"#,
            r#"{"id":6,"x":10.0,"z":0.0},{"id":15,"x":3.0,"z":8.0}]"#.to_owned(),
        ),
        (
            r#"{"id":8,"from":4,"to":5}"#,
            r#"{"id":8,"from":4,"to":15},{"id":16,"from":15,"to":5}"#.to_owned(),
        ),
        (
            r#"{"edge":8,"overhang":0.5}"#,
            r#"{"edge":8,"overhang":0.5},{"edge":16,"overhang":0.5}"#.to_owned(),
        ),
        (
            r#"}}]}],"recipe""#,
            format!(
                r#"}}}},{}]}}],"recipe""#,
                lower.replace("11", "17").replace(":8}", ":16}")
            ),
        ),
        (r#""nextId":15"#, r#""nextId":18"#.to_owned()),
    ];
    let split = edits.iter().fold(saved, |saved, (from, to)| {
        assert!(saved.contains(from), "{from} in {saved}");

        saved.replacen(from, to, 1)
    });
    let mut engine = Engine::default();

    assert!(split.contains(lower));
    engine.load(&split).unwrap();

    let answer = engine
        .apply(&Operation::DeletePoint(crate::DeletePoint {
            point: Id(15),
        }))
        .unwrap();

    // The larger face 17 keeps its id; the upper face goes on, now on it.
    assert_eq!(answer.deleted, [Id(11), Id(15), Id(16)]);
    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""levelLine":{"face":17,"#)
    );
    close(
        face(&engine.read(&[Id(13)]).unwrap(), 13).1,
        face(&all(&placed(ReadyRoof::Mansarddach).0), 13).1,
    );
    super::reloads(&engine);
}

#[test]
fn a_point_of_any_ready_roof_moved_to_where_it_is_is_taken_and_changes_no_mesh() {
    for placing in ROOFS {
        let (mut engine, _) = placed(placing);
        let before = all(&engine);
        let points = drawn(&engine)[0].1.clone();

        for (point, x, z) in points {
            let moving = Operation::MovePoint(crate::MovePoint {
                point: Id(point),
                to: [x, z],
            });

            assert!(engine.apply(&moving).is_ok(), "{placing:?} point {point}");
        }

        assert_eq!(all(&engine), before, "{placing:?}");
        super::reloads(&engine);
    }
}

#[test]
fn a_deleted_part_of_a_ready_roof_drops_its_recipe() {
    let (mut engine, _) = placed(ReadyRoof::FlachdachMitAttika);

    assert!(engine.save().unwrap().contains(r#""recipe""#));
    // The parapet's west part.
    engine
        .apply(&Operation::Delete(crate::Delete { ids: vec![Id(2)] }))
        .unwrap();
    assert!(!engine.save().unwrap().contains(r#""recipe""#));
    assert_eq!(held(&engine)[3], 4);
}
