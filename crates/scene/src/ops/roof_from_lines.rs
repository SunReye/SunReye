use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;

use super::fixed;
use super::loops::{self, Loops, place};
use crate::draft::Draft;
use crate::roof::{self, Flat, cross, outward, widened};
use crate::scene::{Building, EAVE_OVERHANG, Edge, Face, Part, Scene, VERGE_OVERHANG, WallEdge};
use crate::{Code, Id, Refusal};

/// Turns a drawing into a roofed building (ADR 35, *Tracing*).
///
/// Every closed loop of the named lines is a roof face, the lines round them all are the roof
/// outline, and the walls stand set in from it by each edge's overhang. The lines inside are
/// input only: they solve the faces' pitches and go.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RoofFromLines {
    /// Lines of one drawing.
    pub edges: Vec<Id>,
    /// The outline's lines that are eaves: each is the base edge of the face it bounds. None
    /// for a level roof.
    #[serde(default)]
    pub eaves: Vec<Id>,
    /// The walls' top above the ground.
    pub eave_height: f64,
    /// The roof's highest point over the wall line; a level roof has none.
    #[serde(default)]
    pub top: Option<f64>,
}

/// The halvings tried before a part is taken to have no room for walls at all.
const HALVINGS: i32 = 30;

impl RoofFromLines {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let refused = |code| Refusal {
            code,
            ids: self.edges.clone(),
        };
        let named = [self.edges.as_slice(), &self.eaves].concat();

        fixed::unedited(draft.scene, &named)?;

        let rise = self.rise()?;
        let index = self.drawing(draft.scene)?;
        let drawing = draft.scene.buildings.get(index).cloned();
        let drawing = drawing.ok_or_else(|| refused(Code::UnknownId))?;
        let traced = loops::of(&drawing, &self.edges).ok_or_else(|| refused(Code::NoOutline))?;
        let bases = self.bases(&traced)?;
        let (corners, overhangs, halvings) = self
            .set_in(&drawing, &traced)
            .ok_or_else(|| refused(Code::CollapsingFace))?;
        let mut building = walled(&drawing, &traced, &corners);
        let mut part = Part {
            id: draft.id(),
            wall_line: traced.outline.iter().zip(overhangs).map(wall_edge).collect(),
            eave_height: self.eave_height,
            faces: Vec::new(),
            fixed_faces: Vec::new(),
        };
        let slopes = slopes(&drawing, &building, &traced, &bases);

        for (base, slope) in ordered(&traced, &bases, &slopes) {
            part.faces.push(Face {
                id: draft.id(),
                pitch: base.map_or(0.0, |_| slope.atan().to_degrees()),
                base_edge: base,
                height: base.is_none().then_some(self.eave_height),
            });
        }

        // Every face's rise grows with the same factor until the roof reaches its top.
        let reached = roof::of(&building, &part).ridge_height - self.eave_height;

        for face in part.faces.iter_mut().filter(|face| face.base_edge.is_some()) {
            let slope = face.pitch.to_radians().tan() * rise / reached;

            face.pitch = slope.atan().to_degrees();

            if !(face.pitch > 0.0 && face.pitch < 90.0) {
                return Err(refused(Code::CollapsingFace));
            }
        }

        if halvings > 0 {
            draft.warn(Code::OverhangShrunk, vec![part.id]);
        }

        building.parts.push(part);

        if let Some(drawn) = draft.scene.buildings.get_mut(index) {
            *drawn = building;
        }

        Ok(())
    }

    /// How far the roof rises above its eaves; nothing for a level roof.
    fn rise(&self) -> Result<f64, Refusal> {
        let rise = self.top.unwrap_or(self.eave_height) - self.eave_height;
        let level = self.eaves.is_empty();

        if self.eave_height.is_finite() && self.eave_height > 0.0 && (level || rise > 0.0) {
            Ok(rise)
        } else {
            Err(Refusal::of(Code::InvalidNumber))
        }
    }

    /// The place in the scene of the drawing whose lines are named.
    fn drawing(&self, scene: &Scene) -> Result<usize, Refusal> {
        let all = scene.ids();
        let named = || self.edges.iter().chain(&self.eaves).copied();
        let home = |id: Id| {
            let drawn = |building: &Building| {
                building.parts.is_empty() && building.edge(id).is_some()
            };

            scene.buildings.iter().position(drawn)
        };
        let first = self.edges.first().and_then(|&id| home(id));
        let refuse = |code, ids: Vec<Id>| {
            if ids.is_empty() {
                Ok(())
            } else {
                Err(Refusal { code, ids })
            }
        };

        refuse(Code::UnknownId, named().filter(|id| !all.contains(id)).collect())?;
        refuse(Code::WrongKind, named().filter(|&id| home(id) != first || first.is_none()).collect())?;

        first.ok_or(Refusal::of(Code::NoOutline))
    }

    /// The eaves as sides of the outline: a piece of a straight run is its side.
    fn eaves(&self, traced: &Loops) -> Vec<Id> {
        let side = |eave: &Id| traced.joined.get(eave).copied().unwrap_or(*eave);

        self.eaves.iter().map(side).collect()
    }

    /// Each loop's base edge: the first of the eaves that bounds it. A level roof is one loop
    /// without any.
    fn bases(&self, traced: &Loops) -> Result<Vec<Option<Id>>, Refusal> {
        let eaves = self.eaves(traced);
        let outline = |id: &Id| traced.outline.iter().any(|side| side.0 == *id);
        let inside: Vec<Id> = eaves.iter().filter(|id| !outline(id)).copied().collect();

        if !inside.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: inside,
            });
        }

        let base = |round: &Vec<Id>| eaves.iter().find(|eave| round.contains(eave)).copied();
        let bases: Vec<Option<Id>> = traced.rounds.iter().map(base).collect();
        let level = self.eaves.is_empty() && bases.len() == 1;
        let open = traced.rounds.iter().zip(&bases).filter(|(_, base)| base.is_none());
        let open: BTreeSet<Id> = open.flat_map(|(round, _)| round).copied().collect();

        if level || open.is_empty() {
            Ok(bases)
        } else {
            Err(Refusal {
                code: Code::NoBaseEdge,
                ids: open.into_iter().collect(),
            })
        }
    }

    /// The wall line's corners, set in from the traced outline by each edge's overhang; the
    /// overhangs; and how often they were halved to leave the walls room (ADR 30, *Tracing*).
    fn set_in(&self, drawing: &Building, traced: &Loops) -> Option<(Vec<Flat>, Vec<f64>, i32)> {
        let corners: Option<Vec<Flat>> = traced
            .outline
            .iter()
            .map(|&(_, from)| place(drawing, from))
            .collect();
        let sides = round(&corners?);
        let eaves = self.eaves(traced);
        let overhang = |&(edge, _): &(Id, Id)| {
            if eaves.contains(&edge) {
                EAVE_OVERHANG
            } else {
                VERGE_OVERHANG
            }
        };

        (0..=HALVINGS).find_map(|halvings| {
            let share = 0.5_f64.powi(halvings);
            let overhangs: Vec<f64> = traced.outline.iter().map(|side| overhang(side) * share).collect();
            let inward: Vec<f64> = overhangs.iter().map(|overhang| -overhang).collect();
            let corners = widened(&sides, &inward);

            fits(&sides, &round(&corners)).then_some((corners, overhangs, halvings))
        })
    }
}

const fn wall_edge((&(edge, _), overhang): (&(Id, Id), f64)) -> WallEdge {
    WallEdge { edge, overhang }
}

/// The sides of an outline given by its corners.
fn round(corners: &[Flat]) -> Vec<[Flat; 2]> {
    let next = corners.iter().cycle().skip(1);

    corners.iter().zip(next).map(|(&from, &to)| [from, to]).collect()
}

/// Whether a wall line set in from `outline` still stands: each side runs as its outline's
/// does, and no two cross.
#[expect(clippy::suboptimal_flops, reason = "a fused multiply is a library call in WASM")]
fn fits(outline: &[[Flat; 2]], walls: &[[Flat; 2]]) -> bool {
    let run = |[from, to]: [Flat; 2]| [to[0] - from[0], to[1] - from[1]];
    let along = outline.iter().zip(walls).all(|(&outline, &wall)| {
        let ([x, z], [wall_x, wall_z]) = (run(outline), run(wall));

        x * wall_x + z * wall_z > 0.0
    });
    let crossing = |&[a, b]: &[Flat; 2], &[c, d]: &[Flat; 2]| {
        cross(a, b, c) * cross(a, b, d) < 0.0 && cross(c, d, a) * cross(c, d, b) < 0.0
    };
    let crossed = walls
        .iter()
        .enumerate()
        .any(|(nth, wall)| walls.iter().skip(nth + 1).any(|other| crossing(wall, other)));

    along && !crossed
}

/// The drawing as a building of its outline alone: its points on the wall line's `corners`,
/// its edges running counter-clockwise seen from above. Every other point and line goes.
fn walled(drawing: &Building, traced: &Loops, corners: &[Flat]) -> Building {
    let ends = traced.outline.iter().cycle().skip(1);
    let runs: BTreeMap<Id, (Id, Id)> = traced
        .outline
        .iter()
        .zip(ends)
        .map(|(&(edge, from), &(_, to))| (edge, (from, to)))
        .collect();
    let places: BTreeMap<Id, Flat> = traced
        .outline
        .iter()
        .zip(corners)
        .map(|(&(_, from), &corner)| (from, corner))
        .collect();
    let mut building = drawing.clone();

    building.points.retain_mut(|point| {
        let place = places.get(&point.id);

        if let Some(&[x, z]) = place {
            point.x = x;
            point.z = z;
        }

        place.is_some()
    });
    building.edges = drawing
        .edges
        .iter()
        .filter_map(|edge| {
            let &(from, to) = runs.get(&edge.id)?;

            Some(Edge {
                id: edge.id,
                from,
                to,
            })
        })
        .collect();

    building
}

/// Each loop's rise per metre in from its base edge, as a share of the first's: a line two
/// loops share lies where their planes meet, so its end tells one's rise from the other's.
#[expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]
fn slopes(drawing: &Building, building: &Building, traced: &Loops, bases: &[Option<Id>]) -> Vec<f64> {
    // A point of the outline is where its walls now stand.
    let at = |id: Id| place(building, id).or_else(|| place(drawing, id));
    let depth = |nth: usize, id: Id| -> Option<f64> {
        let base = building.edge(bases.get(nth).copied()??)?;
        let ([from, to], [x, z]) = (building.ends(base)?, at(id)?);
        let [out_x, out_z] = outward(from, to);

        Some(-((x - from[0]) * out_x + (z - from[1]) * out_z))
    };
    let shared = shared(drawing, traced);
    let mut slopes: Vec<Option<f64>> = vec![None; traced.rounds.len()];

    for root in 0..slopes.len() {
        if let Some(slope @ None) = slopes.get_mut(root) {
            *slope = Some(1.0);
        }

        while let Some((nth, slope)) = shared.iter().find_map(|line| told(line, &slopes, &depth)) {
            if let Some(told) = slopes.get_mut(nth) {
                *told = Some(slope);
            }
        }
    }

    slopes.into_iter().map(|slope| slope.unwrap_or(1.0)).collect()
}

/// A line inside the outline and the two loops it parts.
type Shared = (Edge, usize, usize);

fn shared(drawing: &Building, traced: &Loops) -> Vec<Shared> {
    let beside = |edge: &Edge| {
        let has = |round: &&Vec<Id>| round.contains(&edge.id);
        let mut beside = traced.rounds.iter().enumerate().filter(|(_, round)| has(round));

        Some((edge.clone(), beside.next()?.0, beside.next()?.0))
    };

    drawing.edges.iter().filter_map(beside).collect()
}

/// The slope a shared line tells: of the loop on one side that has none yet, from the other's,
/// at the line's end that lies deeper in both.
fn told(
    (line, one, other): &Shared,
    slopes: &[Option<f64>],
    depth: &impl Fn(usize, Id) -> Option<f64>,
) -> Option<(usize, f64)> {
    let slope = |nth: usize| slopes.get(nth).copied().flatten();
    let (known, asked) = match (slope(*one), slope(*other)) {
        (Some(_), None) => (*one, *other),
        (None, Some(_)) => (*other, *one),
        (Some(_), Some(_)) | (None, None) => return None,
    };
    let ends = [line.from, line.to].into_iter();
    let depths = ends.filter_map(|end| Some((depth(known, end)?, depth(asked, end)?)));
    let (run, asked_run) = depths.max_by(|a, b| a.0.min(a.1).total_cmp(&b.0.min(b.1)))?;

    (run > 0.0 && asked_run > 0.0).then(|| (asked, slope(known).unwrap_or(1.0) * run / asked_run))
}

/// Each face's base edge and slope, in the order of the base edges along the wall line.
fn ordered(traced: &Loops, bases: &[Option<Id>], slopes: &[f64]) -> Vec<(Option<Id>, f64)> {
    let place = |base: &Option<Id>| traced.outline.iter().position(|side| Some(side.0) == *base);
    let mut faces: Vec<(Option<Id>, f64)> = bases.iter().copied().zip(slopes.iter().copied()).collect();

    faces.sort_by_key(|(base, _)| place(base));

    faces
}
