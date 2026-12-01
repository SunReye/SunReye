//! Roofs traced by lines alone: each ready roof as its generator makes it (ADR 35).

use super::draw_line::{draw, drawn};
use super::{close, face, heights, placed, sorted};
use crate::{
    Answer, Code, Derived, Engine, Id, Operation, PlaceRoof, Reading, ReadyRoof, Refusal,
    RoofFromLines, Rotate, Warning,
};

use super::Flat;

/// The edge drawn between two places, whichever way it runs.
pub fn edge(engine: &Engine, a: Flat, b: Flat) -> Id {
    let at = |[x, z]: Flat| {
        let points = drawn(engine).into_iter().flat_map(|building| building.1);
        let mut points = points
            .filter(|point| point.1.to_bits() == x.to_bits() && point.2.to_bits() == z.to_bits());

        points
            .next()
            .unwrap_or_else(|| panic!("no point at {x}, {z}"))
            .0
    };
    let ends = [at(a), at(b)];
    let edges = drawn(engine).into_iter().flat_map(|building| building.2);
    let mut edges = edges.filter(|edge| [edge.1, edge.2] == ends || [edge.2, edge.1] == ends);

    Id(edges
        .next()
        .unwrap_or_else(|| panic!("no edge {a:?} to {b:?}"))
        .0)
}

/// Every edge of the last building drawn.
pub fn lines(engine: &Engine) -> Vec<Id> {
    let last = drawn(engine).pop().unwrap();

    last.2.iter().map(|edge| Id(edge.0)).collect()
}

/// Draws `chains`, then makes a roof of all their lines, eaves at 3 m: `eaves` are the lines
/// between those places.
pub fn traced(
    chains: &[&[Flat]],
    eaves: &[[Flat; 2]],
    top: Option<f64>,
) -> (Engine, Result<Answer, Refusal>) {
    let mut engine = Engine::default();

    for chain in chains {
        draw(&mut engine, chain).unwrap();
    }

    let roof = RoofFromLines {
        edges: lines(&engine),
        eaves: eaves.iter().map(|&[a, b]| edge(&engine, a, b)).collect(),
        steps: Vec::new(),
        eave_height: 3.0,
        top,
        standing: crate::Standing::Ground,
    };
    let answer = engine.apply(&Operation::RoofFromLines(roof));

    (engine, answer)
}

/// The whole of an engine's only building.
pub fn whole(engine: &Engine) -> Reading {
    engine.read(&[Id(drawn(engine)[0].0)]).unwrap()
}

/// Each face as its pitch and area, to a nanometre, and its mesh's corners in millimetres,
/// sorted: what a face is, whatever its id.
pub fn faces(reading: &Reading) -> Vec<(i64, i64, Vec<[i64; 3]>)> {
    #[expect(clippy::cast_possible_truncation, reason = "a house in nanometres")]
    let fine = |value: f64| (value * 1e9).round() as i64;
    let faces = reading
        .derived
        .iter()
        .filter_map(|(id, value)| match value {
            Derived::Face { pitch, area, .. } => {
                Some((fine(*pitch), fine(*area), sorted(&reading.meshes[id])))
            }
            Derived::Part { .. }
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
        });
    let mut faces: Vec<_> = faces.collect();

    faces.sort();

    faces
}

fn pitch(value: &Derived) -> Option<f64> {
    match value {
        Derived::Face { pitch, .. } => Some(*pitch),
        Derived::Part { .. }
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
    }
}

/// The eave and ridge heights of a reading's only part.
fn part(reading: &Reading) -> (f64, f64) {
    let part = reading.derived.iter().find_map(|(id, value)| match value {
        Derived::Part { .. } => Some(id.0),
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
    });

    heights(reading, part.unwrap())
}

/// Asserts a traced roof's faces, pitches and heights are its generator's.
fn as_placed(traced: &Engine, roof: ReadyRoof) {
    let (placed, _) = placed(roof);
    let (traced, placed) = (whole(traced), whole(&placed));

    assert_eq!(faces(&traced), faces(&placed));
    close(part(&traced).0, part(&placed).0);
    close(part(&traced).1, part(&placed).1);
}

/// A rectangle's corners clicked round, back to the first.
fn round(west: f64, north: f64, east: f64, south: f64) -> [Flat; 5] {
    [
        [west, north],
        [west, south],
        [east, south],
        [east, north],
        [west, north],
    ]
}

#[test]
fn a_loop_without_an_eave_is_a_flachdach_its_walls_set_in_by_a_verges_overhang() {
    let (engine, answer) = traced(&[&round(-0.3, -0.3, 10.3, 8.3)], &[], None);
    let answer = answer.unwrap();

    // The drawing's building 9 takes a part and a face, and so the scene its grid object; its
    // points and lines stay.
    assert_eq!(
        (answer.created, answer.deleted),
        (vec![Id(0), Id(10), Id(11)], vec![])
    );
    assert_eq!(face(&whole(&engine), 11).0, 0.0);
    as_placed(&engine, ReadyRoof::Flachdach);
}

/// The traced outline of the ready roofs' house, 10 m by 8 m: 0.5 m past the walls at the
/// `eaves` sides (west, north, east, south), 0.3 m at the others.
fn outline(eaves: [bool; 4]) -> [f64; 4] {
    let past = eaves.map(|eave| if eave { 0.5 } else { 0.3 });

    [-past[0], -past[1], 10.0 + past[2], 8.0 + past[3]]
}

#[test]
fn a_loop_with_an_eave_is_a_pultdach_rising_from_it_to_the_top_over_the_far_wall() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let (engine, answer) = traced(
        &[&round(west, north, east, south)],
        &[[[west, south], [east, south]]],
        Some(7.0),
    );

    answer.unwrap();
    // 4 m up over the 8 m between the walls, not over the roof's 8.8 m.
    close(face(&whole(&engine), 11).0, 0.5_f64.atan().to_degrees());
    as_placed(&engine, ReadyRoof::Pultdach);
}

#[test]
fn a_traced_ridge_makes_a_satteldach_of_two_faces_at_the_pitch_it_solves() {
    let [west, north, east, south] = outline([false, true, false, true]);
    let (engine, answer) = traced(
        &[
            &round(west, north, east, south),
            &[[west, 4.0], [east, 4.0]],
        ],
        &[
            [[west, south], [east, south]],
            [[west, north], [east, north]],
        ],
        Some(7.0),
    );
    let answer = answer.unwrap();

    // The ridge 14 goes: it is input only. Its ends stay, as points of the gable walls.
    assert_eq!(answer.deleted, [Id(14)]);
    // Its part, its two faces and the grid object.
    assert_eq!(answer.created.len(), 4);
    as_placed(&engine, ReadyRoof::Satteldach);
}

/// The lines of a hip roof on the ready roofs' house: the outline, then a hip from each
/// corner to the ridge's nearer end, or to the apex.
fn hipped(ridge: [Flat; 2]) -> Vec<Vec<Flat>> {
    let [west, north, east, south] = outline([true; 4]);
    let [near, far] = ridge;

    vec![
        round(west, north, east, south).to_vec(),
        vec![[west, north], near, far, [east, north]],
        vec![[west, south], near],
        vec![[east, south], far],
    ]
}

/// All four sides of that outline, as eaves.
fn all_round() -> Vec<[Flat; 2]> {
    let [west, north, east, south] = outline([true; 4]);
    let corners = round(west, north, east, south);

    corners.windows(2).map(|side| [side[0], side[1]]).collect()
}

#[test]
fn traced_hips_and_a_ridge_make_a_walmdach_of_four_faces_at_one_pitch() {
    let lines = hipped([[4.0, 4.0], [6.0, 4.0]]);
    let chains: Vec<&[Flat]> = lines.iter().map(Vec::as_slice).collect();
    let (engine, answer) = traced(&chains, &all_round(), Some(7.0));
    let answer = answer.unwrap();

    // Five lines and the ridge's two points go.
    assert_eq!(answer.deleted.len(), 7);
    as_placed(&engine, ReadyRoof::Walmdach);
}

#[test]
fn traced_hips_to_an_apex_make_a_zeltdach_and_solve_its_two_pitches() {
    let [west, north, east, south] = outline([true; 4]);
    let apex = [5.0, 4.0];
    let (engine, answer) = traced(
        &[
            &round(west, north, east, south),
            &[[west, north], apex, [east, south]],
            &[[west, south], apex, [east, north]],
        ],
        &all_round(),
        Some(7.0),
    );

    answer.unwrap();

    let reading = whole(&engine);
    let pitches: Vec<f64> = reading.derived.values().filter_map(pitch).collect();

    // West, south, east, north: 4 m up over 5 m, or over 4 m.
    close(pitches[0], 0.8_f64.atan().to_degrees());
    close(pitches[1], 45.0);
    close(pitches[2], 0.8_f64.atan().to_degrees());
    close(pitches[3], 45.0);
    as_placed(&engine, ReadyRoof::Zeltdach);
}

#[test]
fn a_roof_traced_clockwise_has_its_wall_line_run_counter_clockwise() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let clockwise = [
        [west, north],
        [east, north],
        [east, south],
        [west, south],
        [west, north],
    ];
    let (engine, answer) = traced(&[&clockwise], &[[[west, south], [east, south]]], Some(7.0));

    answer.unwrap();
    as_placed(&engine, ReadyRoof::Pultdach);
}

#[test]
fn a_traced_roof_stores_its_wall_line_base_edges_and_pitches_and_no_traced_line() {
    let [west, north, east, south] = outline([false, true, false, true]);
    let (engine, _) = traced(
        &[
            &round(west, north, east, south),
            &[[west, 4.0], [east, 4.0]],
        ],
        &[
            [[west, south], [east, south]],
            [[west, north], [east, north]],
        ],
        Some(7.0),
    );
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let building = &saved["scene"]["buildings"][0];
    let part = &building["parts"][0];

    assert_eq!(building["edges"].as_array().unwrap().len(), 6);
    assert_eq!(building["points"].as_array().unwrap().len(), 6);
    assert!(building.get("recipe").is_none());
    assert_eq!(part["eaveHeight"], 3.0);
    // West in its two pieces, south, east in its two, north.
    assert_eq!(
        part["wallLine"].to_string(),
        concat!(
            r#"[{"edge":5,"overhang":0.3},{"edge":12,"overhang":0.3},{"edge":6,"overhang":0.5},"#,
            r#"{"edge":7,"overhang":0.3},{"edge":13,"overhang":0.3},{"edge":8,"overhang":0.5}]"#
        )
    );
    assert_eq!(
        part["faces"].to_string(),
        r#"[{"baseEdge":6,"id":16,"pitch":45.0},{"baseEdge":8,"id":17,"pitch":45.0}]"#
    );

    let mut other = Engine::default();

    other.load(&engine.save().unwrap()).unwrap();

    assert_eq!(other.save().unwrap(), engine.save().unwrap());
    assert_eq!(whole(&other), whole(&engine));
}

/// An engine with a Satteldach placed turned by `turn` degrees.
fn turned(turn: f64) -> Engine {
    let mut placed = Engine::default();
    let turned = PlaceRoof {
        turn,
        ..super::roof(ReadyRoof::Satteldach)
    };

    placed.apply(&Operation::PlaceRoof(turned)).unwrap();

    placed
}

#[test]
fn a_roof_traced_askew_is_the_ready_roof_turned() {
    let [west, north, east, south] = outline([false, true, false, true]);
    let mut engine = Engine::default();

    // The ridge's ends are clicked with the outline: turned, they lie on no line exactly.
    draw(
        &mut engine,
        &[
            [west, north],
            [west, 4.0],
            [west, south],
            [east, south],
            [east, 4.0],
            [east, north],
            [west, north],
        ],
    )
    .unwrap();
    draw(&mut engine, &[[west, 4.0], [east, 4.0]]).unwrap();

    let eaves = [
        edge(&engine, [west, south], [east, south]),
        edge(&engine, [east, north], [west, north]),
    ];

    engine
        .apply(&Operation::Rotate(Rotate {
            ids: vec![Id(drawn(&engine)[0].0)],
            centre: [0.0, 0.0],
            angle: 30.0,
        }))
        .unwrap();

    let answer = engine.apply(&Operation::RoofFromLines(RoofFromLines {
        edges: lines(&engine),
        eaves: eaves.to_vec(),
        steps: Vec::new(),
        eave_height: 3.0,
        top: Some(7.0),
        standing: crate::Standing::Ground,
    }));

    assert_eq!(answer.unwrap().warnings, []);

    let placed = turned(30.0);

    let (traced, placed) = (whole(&engine), whole(&placed));

    // To a micrometre: a turned corner is no round number.
    for (traced, placed) in faces(&traced).iter().zip(faces(&placed)) {
        assert!((traced.0 - placed.0).abs() < 1000, "{traced:?} {placed:?}");
        assert!((traced.1 - placed.1).abs() < 1000, "{traced:?} {placed:?}");

        // Its outline's corners at the ridge's ends are a rounding off straight, so a face is
        // drawn in pieces, which adds corners along its edges.
        assert!(
            placed.2.iter().all(|corner| traced.2.contains(corner)),
            "{traced:?}"
        );
    }

    close(part(&traced).1, 7.0);
}

#[test]
fn a_line_ending_in_the_open_bounds_nothing_and_goes_with_the_other_traced_lines() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let (engine, answer) = traced(
        &[
            &round(west, north, east, south),
            &[[west, north], [2.0, 2.0]],
        ],
        &[[[west, south], [east, south]]],
        Some(7.0),
    );

    // The tail's end 10 and the tail 11.
    assert_eq!(answer.unwrap().deleted, [Id(10), Id(11)]);
    as_placed(&engine, ReadyRoof::Pultdach);
}

#[test]
fn a_refused_roof_leaves_its_lines_as_drawn() {
    let [west, north, east, south] = outline([false, true, false, true]);
    let mut engine = Engine::default();

    draw(&mut engine, &round(west, north, east, south)).unwrap();
    draw(&mut engine, &[[west, 4.0], [east, 4.0]]).unwrap();

    let before = engine.save().unwrap();
    let roof = Operation::RoofFromLines(RoofFromLines {
        edges: lines(&engine),
        eaves: vec![],
        steps: Vec::new(),
        eave_height: 3.0,
        top: None,
        standing: crate::Standing::Ground,
    });

    // Neither loop has an eave: nothing changes.
    assert_eq!(engine.apply(&roof).unwrap_err().code, Code::NoBaseEdge);
    assert_eq!(engine.save().unwrap(), before);
}

fn refusal(chains: &[&[Flat]], eaves: &[[Flat; 2]], top: Option<f64>) -> Refusal {
    traced(chains, eaves, top).1.unwrap_err()
}

#[test]
fn lines_that_close_no_loop_are_no_roof() {
    let open: [Flat; 4] = [[0.0, 0.0], [0.0, 8.0], [10.0, 8.0], [10.0, 0.0]];

    assert_eq!(
        refusal(&[&open], &[], None),
        Refusal {
            code: Code::NoOutline,
            ids: [5, 6, 7].map(Id).to_vec()
        }
    );
}

#[test]
fn loops_that_meet_in_one_point_make_no_single_outline() {
    let bow: [Flat; 7] = [
        [0.0, 0.0],
        [0.0, 4.0],
        [4.0, 4.0],
        [8.0, 4.0],
        [8.0, 8.0],
        [4.0, 8.0],
        [4.0, 0.0],
    ];
    let closing: [Flat; 2] = [[4.0, 0.0], [0.0, 0.0]];

    assert_eq!(refusal(&[&bow, &closing], &[], None).code, Code::NoOutline);
}

#[test]
fn a_loop_no_eave_bounds_has_no_base_edge_unless_it_is_the_only_one() {
    let [west, north, east, south] = outline([false, true, false, true]);
    let ridged: [&[Flat]; 2] = [
        &round(west, north, east, south),
        &[[west, 4.0], [east, 4.0]],
    ];
    let halved: [&[Flat]; 2] = [
        &round(west, north, east, south),
        &[[west, north], [east, south]],
    ];

    // The north-east half: the outline's east side 7 and north side 8, and the line across 10,
    // which runs level on no face.
    assert_eq!(
        refusal(&halved, &[[[west, south], [east, south]]], Some(7.0)),
        Refusal {
            code: Code::NoBaseEdge,
            ids: [7, 8, 10].map(Id).to_vec()
        }
    );
    assert_eq!(refusal(&ridged, &[], None).code, Code::NoBaseEdge);
}

#[test]
fn a_loop_without_an_eave_lies_on_the_face_it_shares_a_level_line_with() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let (engine, answer) = traced(
        &[
            &round(west, north, east, south),
            &[[west, 4.0], [east, 4.0]],
        ],
        &[[[west, south], [east, south]]],
        Some(7.0),
    );

    answer.unwrap();

    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let faces = &saved["scene"]["buildings"][0]["parts"][0]["faces"];
    let reading = whole(&engine);
    let (lower, upper) = (
        faces[0]["id"].as_u64().unwrap(),
        faces[1]["id"].as_u64().unwrap(),
    );

    // The line across, 4 m in from the south wall, is where the upper face begins: it rises as
    // the face below until it is given a pitch of its own, and each is its own side of the line.
    assert_eq!(
        faces[1]["levelLine"].to_string(),
        format!(r#"{{"face":{lower},"inset":4.0}}"#)
    );
    close(face(&reading, lower).0, 0.5_f64.atan().to_degrees());
    close(face(&reading, upper).0, 0.5_f64.atan().to_degrees());
    close(face(&reading, lower).1, 10.6 * 4.5 * 1.25_f64.sqrt());
    close(face(&reading, upper).1, 10.6 * 4.3 * 1.25_f64.sqrt());
    close(part(&reading).1, 7.0);
}

#[test]
fn an_eave_is_a_line_of_the_outline() {
    let [west, north, east, south] = outline([false, true, false, true]);

    assert_eq!(
        refusal(
            &[
                &round(west, north, east, south),
                &[[west, 4.0], [east, 4.0]]
            ],
            &[[[west, 4.0], [east, 4.0]]],
            Some(7.0)
        ),
        Refusal {
            code: Code::WrongKind,
            ids: vec![Id(14)]
        }
    );
}

#[test]
fn eaves_need_a_top_above_them() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let chains: [&[Flat]; 1] = [&round(west, north, east, south)];
    let eaves = [[[west, south], [east, south]]];

    for top in [None, Some(3.0), Some(2.0), Some(f64::NAN)] {
        assert_eq!(
            refusal(&chains, &eaves, top),
            Refusal::of(Code::InvalidNumber)
        );
    }
}

#[test]
fn only_lines_of_one_drawing_make_a_roof() {
    let mut engine = Engine::default();
    let roof = |edges: &[u64]| {
        Operation::RoofFromLines(RoofFromLines {
            edges: edges.iter().copied().map(Id).collect(),
            eaves: Vec::new(),
            steps: Vec::new(),
            eave_height: 3.0,
            top: None,
            standing: crate::Standing::Ground,
        })
    };
    let refused = |code, ids: &[u64]| {
        Err(Refusal {
            code,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };

    // Building 1 with its part 2 and edges 7 to 10, then drawings of edges 15 to 17 and 23 to 25.
    engine.apply(&super::draw_rectangle::rectangle()).unwrap();
    draw(
        &mut engine,
        &[[20.0, 0.0], [24.0, 0.0], [24.0, 3.0], [20.0, 0.0]],
    )
    .unwrap();
    draw(
        &mut engine,
        &[[30.0, 0.0], [34.0, 0.0], [34.0, 3.0], [30.0, 0.0]],
    )
    .unwrap();

    assert_eq!(
        engine.apply(&roof(&[15, 16, 99])),
        refused(Code::UnknownId, &[99])
    );
    assert_eq!(
        engine.apply(&roof(&[15, 16, 12])),
        refused(Code::WrongKind, &[12])
    );
    assert_eq!(
        engine.apply(&roof(&[7, 8, 9, 10])),
        refused(Code::WrongKind, &[7, 8, 9, 10])
    );
    assert_eq!(
        engine.apply(&roof(&[15, 16, 17, 23])),
        refused(Code::WrongKind, &[23])
    );
    assert_eq!(engine.apply(&roof(&[])), refused(Code::NoOutline, &[]));
    assert!(engine.apply(&roof(&[15, 16, 17])).is_ok());
}

#[test]
fn a_part_narrower_than_its_overhangs_takes_them_shrunk_to_fit_with_a_warning() {
    // 5 m by 0.8 m: an eave's 0.5 m set in from both long sides leaves no wall.
    let (engine, answer) = traced(
        &[&round(0.0, 0.0, 5.0, 0.8), &[[0.0, 0.4], [5.0, 0.4]]],
        &[[[0.0, 0.8], [5.0, 0.8]], [[0.0, 0.0], [5.0, 0.0]]],
        Some(4.0),
    );
    let answer = answer.unwrap();
    // After the grid object.
    let part = answer.created[1];
    let reading = whole(&engine);

    assert_eq!(
        answer.warnings,
        [Warning {
            code: Code::OverhangShrunk,
            ids: vec![part]
        }]
    );

    // The roof still ends on the traced lines, and the walls stand inside them.
    let roof: Vec<[i64; 3]> = faces(&reading)
        .into_iter()
        .flat_map(|face| face.2)
        .collect();
    let across = |corners: &[[i64; 3]], axis: usize| {
        let along = corners.iter().map(|corner| corner[axis]);

        (along.clone().min().unwrap(), along.max().unwrap())
    };

    assert_eq!((across(&roof, 0), across(&roof, 2)), ((0, 5000), (0, 800)));

    let walls: Vec<[i64; 3]> = reading
        .meshes
        .iter()
        .filter(|(id, _)| matches!(reading.derived[id], Derived::Edge { .. }))
        .flat_map(|(_, mesh)| sorted(mesh))
        .collect();
    let (wide, deep) = (across(&walls, 0), across(&walls, 2));

    assert!(0 < wide.0 && wide.0 < wide.1 && wide.1 < 5000, "{wide:?}");
    assert!(
        0 < deep.0 && deep.0 < 400 && 400 < deep.1 && deep.1 < 800,
        "{deep:?}"
    );
    // Halved once (ADR 30): eaves 0.25 m, verges 0.15 m.
    assert_eq!((wide, deep), ((150, 4850), (250, 550)));
    close(self::part(&reading).1, 4.0);
}

#[test]
fn a_part_with_room_for_its_overhangs_warns_of_nothing() {
    let (_, answer) = traced(&[&round(-0.3, -0.3, 10.3, 8.3)], &[], None);

    assert_eq!(answer.unwrap().warnings, []);
}

#[test]
fn a_point_on_a_straight_side_where_no_line_ends_is_no_corner_of_the_walls() {
    let [west, north, east, south] = outline([false, false, false, true]);
    // A click 0.2 m from the north-west corner: nearer than the north side's overhang.
    let clicked = [
        [west, north],
        [west, north + 0.2],
        [west, south],
        [east, south],
        [east, north],
        [west, north],
    ];
    let (engine, answer) = traced(&[&clicked], &[[[west, south], [east, south]]], Some(7.0));
    let answer = answer.unwrap();

    assert_eq!(answer.warnings, []);
    // The point 2 goes, and the line 7 that ran on from it: the west side is the line 6.
    assert_eq!(answer.deleted, [Id(2), Id(7)]);

    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let part = &saved["scene"]["buildings"][0]["parts"][0];

    assert_eq!(part["wallLine"].as_array().unwrap().len(), 4);
    assert_eq!(part["wallLine"][0]["overhang"], 0.3);
    as_placed(&engine, ReadyRoof::Pultdach);
}

#[test]
fn a_break_that_bends_up_carries_the_walls_up_with_it() {
    let [west, north, east, south] = outline([false, false, false, true]);
    let (mut engine, answer) = traced(
        &[
            &round(west, north, east, south),
            &[[west, 4.0], [east, 4.0]],
        ],
        &[[[west, south], [east, south]]],
        Some(7.0),
    );
    let upper = *answer.unwrap().created.last().unwrap();

    // The upper face at 45° from the line 4 m in, where the face below is 5 m up: steeper than
    // the 1 in 2 below it, it is the roof beyond the line though the face below would be lower.
    engine
        .apply(&Operation::SetPitch(crate::SetPitch {
            face: upper,
            pitch: 45.0,
        }))
        .unwrap();

    let reading = whole(&engine);
    let walls = reading.meshes.values().flat_map(sorted);
    let west: Vec<[i64; 3]> = walls.filter(|corner| corner[0] == 0).collect();

    close(part(&reading).1, 9.0);
    assert!(west.contains(&[0, 5000, 4000]), "{west:?}");
    assert!(west.contains(&[0, 9000, 0]), "{west:?}");
    assert!(!west.contains(&[0, 7000, 0]), "{west:?}");
}
