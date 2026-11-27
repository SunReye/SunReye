use serde::Deserialize;

use crate::draft::Draft;
use crate::roof::{self, Flat};
use crate::scene::{Building, Face, FixedFace, Part};
use crate::{Code, Id, Refusal, polygon};

/// How far a face the engine draws may lie from the imported one it stands for: 1 mm (ADR 30).
/// Nothing else in the engine has a tolerance.
const FIT: f64 = 0.001;

/// A new building of one part taken from a building model. Its roof faces are stored as base
/// edges and pitches where those give the model's roof within 1 mm, and kept fixed otherwise.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ImportBuilding {
    /// The walls' corners in order, each x and z.
    pub wall_line: Vec<[f64; 2]>,
    /// The walls' top above the ground.
    pub eave_height: f64,
    /// Each roof face's corners in order, each x, y, z.
    pub faces: Vec<Vec<[f64; 3]>>,
}

impl ImportBuilding {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let wall_line = self.wall_line.iter().flatten();
        let mut numbers = wall_line.chain(self.faces.iter().flatten().flatten());

        if !numbers.all(|number| number.is_finite())
            || !self.eave_height.is_finite()
            || self.eave_height <= 0.0
        {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        // Laid level at the ground, a wall line is a polygon like any other.
        let wall_line: Vec<[f64; 3]> = self.wall_line.iter().map(|&[x, z]| [x, 0.0, z]).collect();
        let faces: Vec<Vec<[f64; 3]>> = self.faces.iter().map(|face| upward(face)).collect();

        if faces.is_empty() || !std::iter::once(&wall_line).chain(&faces).all(|face| spans(face)) {
            return Err(Refusal::of(Code::CollapsingFace));
        }

        let wall_line: Vec<Flat> = upward(&wall_line).iter().map(|&[x, _, z]| [x, z]).collect();
        let mut building = Building::walled(&wall_line, self.eave_height, || draft.id());
        let faces: Vec<FixedFace> = faces
            .into_iter()
            .map(|polygon| FixedFace {
                id: draft.id(),
                polygon,
            })
            .collect();

        for part in &mut building.parts {
            // A model's roof ends at its walls.
            part.wall_line.iter_mut().for_each(|side| side.overhang = 0.0);
            part.fixed_faces.clone_from(&faces);
        }

        fit(&mut building);
        draft.scene.buildings.push(building);

        Ok(())
    }
}

/// `polygon` counter-clockwise seen from above; one standing upright stays as it is.
fn upward(polygon: &[[f64; 3]]) -> Vec<[f64; 3]> {
    if polygon::normal(polygon)[1] < 0.0 {
        polygon.iter().rev().copied().collect()
    } else {
        polygon.to_vec()
    }
}

fn spans(polygon: &[[f64; 3]]) -> bool {
    polygon.len() > 2 && polygon::area(polygon) > 0.0
}

/// Stores each part's fixed faces as base edges and pitches where the roof those give is the
/// fixed faces' own within the tolerance. The faces of a part fit together or not at all: its
/// roof is worked out from all of them, so one face left fixed would lie under its neighbours'.
fn fit(building: &mut Building) {
    let fitted: Vec<Option<Vec<Face>>> = building
        .parts
        .iter()
        .map(|part| fitted(building, part))
        .collect();

    for (part, faces) in building.parts.iter_mut().zip(fitted) {
        if let Some(faces) = faces {
            part.faces = faces;
            part.fixed_faces.clear();
        }
    }
}

fn fitted(building: &Building, part: &Part) -> Option<Vec<Face>> {
    let sides = part.sides(building);
    let guessed = Part {
        faces: part
            .fixed_faces
            .iter()
            .map(|face| guess(face, &sides, part.eave_height))
            .collect(),
        fixed_faces: Vec::new(),
        ..part.clone()
    };
    let roof = roof::of(building, &guessed);
    let drawn = roof.faces.iter().zip(&part.fixed_faces);

    drawn
        .into_iter()
        .all(|((_, pieces), face)| same(pieces, &face.polygon))
        .then_some(guessed.faces)
}

/// The base edge and pitch `face` most likely has: pitched from the wall-line edge it lies on
/// at the eave height, up to its corner farthest in; else level, midway between its corners.
fn guess(face: &FixedFace, sides: &[(Id, [Flat; 2])], eave_height: f64) -> Face {
    let on = |[x, z]: Flat| {
        let mut corners = face.polygon.iter();

        corners.any(|&corner| polygon::apart(corner, [x, eave_height, z]) <= FIT)
    };
    let base = sides.iter().find(|(_, [from, to])| on(*from) && on(*to));
    let pitched = base.and_then(|&(edge, [from, to])| {
        let (along, length) = ([to[0] - from[0], to[1] - from[1]], apart(from, to));
        // How far in from the edge a corner is, and how far above it.
        #[expect(
            clippy::suboptimal_flops,
            reason = "a fused multiply is a library call in WASM"
        )]
        let risen = |&[x, y, z]: &[f64; 3]| {
            let run = (along[1] * (x - from[0]) - along[0] * (z - from[1])) / length;

            (run, y - eave_height)
        };
        let (run, rise) = face.polygon.iter().map(risen).max_by(|a, b| a.0.total_cmp(&b.0))?;
        let pitch = rise.atan2(run).to_degrees();

        (pitch > 0.0 && pitch < 90.0).then_some(Face {
            id: face.id,
            pitch,
            base_edge: Some(edge),
            height: None,
        })
    });
    let heights = || face.polygon.iter().map(|corner| corner[1]);
    let (low, high) = (
        heights().fold(f64::INFINITY, f64::min),
        heights().fold(f64::NEG_INFINITY, f64::max),
    );

    pitched.unwrap_or_else(|| Face {
        id: face.id,
        pitch: 0.0,
        base_edge: None,
        height: Some(f64::midpoint(low, high)),
    })
}

fn apart(a: Flat, b: Flat) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}

/// Whether the face drawn as `pieces` is the imported `polygon` within the tolerance: each
/// corner of the one lies on the other, and neither is the larger.
fn same(pieces: &[Vec<[f64; 3]>], polygon: &[[f64; 3]]) -> bool {
    let drawn = || pieces.iter().flatten();
    let area: f64 = pieces.iter().map(|piece| polygon::area(piece)).sum();

    polygon
        .iter()
        .all(|&corner| drawn().any(|&at| polygon::apart(corner, at) <= FIT))
        && drawn().all(|&at| polygon::off(polygon, at) <= FIT)
        && (area - polygon::area(polygon)).abs() <= FIT * polygon::around(polygon)
}
