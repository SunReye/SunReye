//! Each ready dormer drawn by lines alone is the part its generator makes (ADR 35).

use super::draw_line::draw;
use super::place_dormer::{dormer, on_a_satteldach};
use super::roof_from_lines::{edge, faces, lines};
use super::{close, heights, placed, reloads};
use crate::{
    Code, Engine, Id, Operation, ReadyDormer, ReadyRoof, Refusal, RoofFromLines, Standing,
};

use super::Flat;

/// A dormer traced on the south face, 11, of the Satteldach: `chains` drawn, then a roof made
/// of all their lines, standing on the face.
fn traced(
    chains: &[&[Flat]],
    eaves: &[[Flat; 2]],
    steps: &[[Flat; 2]],
    eave_height: f64,
    top: Option<f64>,
) -> Engine {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    for chain in chains {
        draw(&mut engine, chain).unwrap();
    }

    let named = |lines: &[[Flat; 2]]| lines.iter().map(|&[a, b]| edge(&engine, a, b)).collect();
    let roof = RoofFromLines {
        edges: lines(&engine),
        eaves: named(eaves),
        steps: named(steps),
        eave_height,
        top,
        standing: Standing::Face(Id(11)),
    };

    engine.apply(&Operation::RoofFromLines(roof)).unwrap();

    engine
}

/// The second part of an engine's first building: the dormer.
fn part(engine: &Engine) -> Id {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let buildings = saved["scene"]["buildings"].as_array().unwrap();

    // The drawing became a part of the house.
    assert_eq!(buildings.len(), 1, "{saved}");

    Id(buildings[0]["parts"][1]["id"].as_u64().unwrap())
}

/// Asserts the traced dormer's faces, pitches and heights are its generator's.
fn as_placed(traced: &Engine, ready: ReadyDormer, eave_height: Option<f64>) {
    let (placed, answer) = on_a_satteldach(dormer(ready, eave_height));

    answer.unwrap();

    let (drawn, made) = (part(traced), part(&placed));
    let (drawn, made) = (
        (traced.read(&[drawn]).unwrap(), drawn.0),
        (placed.read(&[made]).unwrap(), made.0),
    );

    assert_eq!(faces(&drawn.0), faces(&made.0));
    close(heights(&drawn.0, drawn.1).0, heights(&made.0, made.1).0);
    close(heights(&drawn.0, drawn.1).1, heights(&made.0, made.1).1);
    reloads(traced);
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
fn a_traced_schleppgaube_is_its_generators() {
    // Its walls over x 4 to 6 and z 5 to 7; the roof reaches 0.3 m past its cheeks, 0.5 m
    // past its front and not past its back.
    let traced = traced(
        &[&round(3.7, 5.0, 6.3, 7.5)],
        &[[[3.7, 7.5], [6.3, 7.5]]],
        &[[[3.7, 5.0], [6.3, 5.0]]],
        1.0,
        Some(2.0),
    );

    as_placed(&traced, ReadyDormer::Schleppgaube, Some(1.0));
    // A part more is no roof the house's recipe makes.
    assert!(!traced.save().unwrap().contains("recipe"));
}

#[test]
fn a_traced_flachdachgaube_is_its_generators() {
    let traced = traced(
        &[&round(3.7, 5.0, 6.3, 7.3)],
        &[],
        &[[[3.7, 5.0], [6.3, 5.0]]],
        2.0,
        None,
    );

    as_placed(&traced, ReadyDormer::Flachdachgaube, None);
}

#[test]
fn a_traced_satteldachgaube_is_its_generators() {
    let traced = traced(
        &[&round(3.5, 5.0, 6.5, 7.3), &[[5.0, 5.0], [5.0, 7.3]]],
        &[[[3.5, 5.0], [3.5, 7.3]], [[6.5, 7.3], [6.5, 5.0]]],
        &[[[3.5, 5.0], [5.0, 5.0]], [[5.0, 5.0], [6.5, 5.0]]],
        1.0,
        Some(2.0),
    );

    as_placed(&traced, ReadyDormer::Satteldachgaube, Some(1.0));
}

#[test]
fn a_traced_walmgaube_is_its_generators() {
    // The hips run from the ridge's end, 1 m behind the front, out to the roof's corners.
    let traced = traced(
        &[
            &round(3.5, 5.0, 6.5, 7.5),
            &[[5.0, 5.0], [5.0, 6.0]],
            &[[3.5, 7.5], [5.0, 6.0], [6.5, 7.5]],
        ],
        &[
            [[3.5, 5.0], [3.5, 7.5]],
            [[3.5, 7.5], [6.5, 7.5]],
            [[6.5, 7.5], [6.5, 5.0]],
        ],
        &[[[3.5, 5.0], [5.0, 5.0]], [[5.0, 5.0], [6.5, 5.0]]],
        1.0,
        Some(2.0),
    );

    as_placed(&traced, ReadyDormer::Walmgaube, Some(1.0));
}

#[test]
fn a_traced_zwerchhaus_is_its_generators() {
    // On the face's eave at z = 8, its own eaves no higher.
    let traced = traced(
        &[&round(3.5, 6.0, 6.5, 8.3), &[[5.0, 6.0], [5.0, 8.3]]],
        &[[[3.5, 6.0], [3.5, 8.3]], [[6.5, 8.3], [6.5, 6.0]]],
        &[[[3.5, 6.0], [5.0, 6.0]], [[5.0, 6.0], [6.5, 6.0]]],
        0.0,
        Some(2.0),
    );

    as_placed(&traced, ReadyDormer::Zwerchhaus, None);
}

/// A rectangle drawn beside the Satteldach, made a level roof standing on `standing`.
fn stood(standing: Standing, eave_height: f64) -> Result<crate::Answer, crate::Refusal> {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    draw(&mut engine, &round(20.0, 0.0, 24.0, 4.0))?;

    let roof = RoofFromLines {
        edges: lines(&engine),
        eaves: Vec::new(),
        steps: Vec::new(),
        eave_height,
        top: None,
        standing,
    };

    engine.apply(&Operation::RoofFromLines(roof))
}

#[test]
fn a_part_traced_to_stand_on_no_roof_face_is_refused() {
    let refused = |code, id| {
        Err(crate::Refusal {
            code,
            ids: vec![Id(id)],
        })
    };

    assert_eq!(
        stood(Standing::Face(Id(99)), 3.0),
        refused(crate::Code::UnknownId, 99)
    );
    // An edge of the house is no face to stand on.
    assert_eq!(
        stood(Standing::Face(Id(8)), 3.0),
        refused(crate::Code::WrongKind, 8)
    );
}

#[test]
fn only_a_part_on_a_face_may_have_its_eaves_on_what_it_stands_on() {
    let invalid = Err(crate::Refusal {
        code: crate::Code::InvalidNumber,
        ids: Vec::new(),
    });

    assert_eq!(stood(Standing::Ground, 0.0), invalid);
    assert_eq!(stood(Standing::Height(2.0), 0.0), invalid);
    stood(Standing::Height(2.0), 3.0).unwrap();
    stood(Standing::Face(Id(11)), 0.0).unwrap();
}

#[test]
fn a_dormer_traced_over_another_on_its_face_is_refused() {
    // The ready dormer's walls stand from x = 4 to 6; the traced one's, 0.3 m in from its
    // lines, from 5.3 to 7.7.
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));

    draw(&mut engine, &round(5.0, 5.0, 8.0, 7.0)).unwrap();

    let before = engine.save().unwrap();
    let level = |engine: &Engine| {
        Operation::RoofFromLines(RoofFromLines {
            edges: lines(engine),
            eaves: Vec::new(),
            steps: Vec::new(),
            eave_height: 2.0,
            top: None,
            standing: Standing::Face(Id(11)),
        })
    };

    assert_eq!(
        engine.apply(&level(&engine)),
        Err(Refusal {
            code: Code::OverlappingPart,
            ids: vec![Id(13)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);

    // Beside it, from 6.3 on, it is taken.
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));

    draw(&mut engine, &round(6.0, 5.0, 8.0, 7.0)).unwrap();
    engine.apply(&level(&engine)).unwrap();
}
