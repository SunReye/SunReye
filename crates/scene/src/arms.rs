//! The arms of a wall line (ADR 30, *Where planes meet*): where it turns inward and an eave
//! runs into the corner, the wall line is cut along each of the corner's two walls, run on.
//! The largest pieces so cut are its arms, each under a roof of its own.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]

use crate::roof::{Flat, cells, cross};

/// Whether places are one, and lines one line: a nanometre.
const NEAR: f64 = 1e-9;

pub struct Arm {
    /// Counter-clockwise seen from above.
    pub corners: Vec<Flat>,
    /// The places in the wall line of the sides that bound it.
    pub sides: Vec<usize>,
    /// The lines it was cut along: a place on each and its direction, one long.
    pub cuts: Vec<(Flat, Flat)>,
    cells: Vec<Vec<Flat>>,
}

/// A corner and, where the edge leaving it lies on a side of the wall line, that side's place.
type Round = Vec<(Flat, Option<usize>)>;

/// The arms of the wall line `walls`, whose side `nth` is an eave where `eave(nth)`.
pub fn of(walls: &[[Flat; 2]], eave: impl Fn(usize) -> bool) -> Vec<Arm> {
    let whole: Round = walls
        .iter()
        .enumerate()
        .map(|(nth, &[from, _])| (from, Some(nth)))
        .collect();
    let mut pieces = Vec::new();

    cut(&whole, &eave, walls.len(), &mut pieces);

    let largest = |nth: &usize| {
        let Some(piece) = pieces.get(*nth) else {
            return false;
        };

        !pieces.iter().enumerate().any(|(other, larger)| {
            other != *nth
                && inside(larger, piece)
                // Of two alike the first stays.
                && !(inside(piece, larger) && other > *nth)
        })
    };

    (0..pieces.len())
        .filter(largest)
        .filter_map(|nth| pieces.get(nth))
        .map(arm)
        .collect()
}

impl Arm {
    pub fn holds(&self, at: Flat) -> bool {
        self.cells.iter().any(|cell| {
            let sides = cell.iter().zip(cell.iter().cycle().skip(1));

            sides
                .zip(cell.iter().cycle().skip(2))
                .all(|((&a, &b), _)| cross(a, b, at) <= NEAR * length(a, b))
        })
    }
}

fn arm(piece: &Round) -> Arm {
    let corners: Vec<Flat> = piece.iter().map(|corner| corner.0).collect();
    let ends = piece.iter().zip(corners.iter().cycle().skip(1));
    let mut sides: Vec<usize> = ends
        .filter(|&(&(from, _), &to)| length(from, to) > NEAR)
        .filter_map(|(corner, _)| corner.1)
        .collect();

    sides.sort_unstable();
    sides.dedup();

    let ends = piece.iter().zip(corners.iter().cycle().skip(1));
    let cuts = ends
        .filter(|&(&(from, side), &to)| side.is_none() && length(from, to) > NEAR)
        .map(|(&(from, _), &to)| (from, unit(from, to)))
        .collect();

    Arm {
        cells: cells(&corners),
        corners,
        sides,
        cuts,
    }
}

/// Cuts `piece` at its first corner turned inward that an eave runs into, along each of the
/// two walls there, and goes on with both pieces; one without such a corner is kept.
fn cut(piece: &Round, eave: &impl Fn(usize) -> bool, left: usize, kept: &mut Vec<Round>) {
    let count = piece.len();
    let at = |nth: usize| piece.get(nth % count.max(1)).copied();
    let inward = |nth: &usize| {
        let (Some(before), Some(here), Some(after)) = (at(nth + count - 1), at(*nth), at(nth + 1))
        else {
            return false;
        };
        let turned = cross(before.0, here.0, after.0)
            > NEAR * length(before.0, here.0) * length(here.0, after.0);

        turned && [before.1, here.1].iter().flatten().any(|&side| eave(side))
    };
    let corner = (0..count).find(inward).filter(|_| left > 0);
    let halves = corner.map(|corner| [halved(piece, corner, false), halved(piece, corner, true)]);

    match halves {
        Some([None, None]) | None => kept.push(piece.clone()),
        Some(halves) => {
            for half in halves.iter().flatten() {
                cut(half, eave, left - 1, kept);
            }
        }
    }
}

/// What a line from corner `nth` of `piece` first meets: a corner, or a place on an edge.
enum Met {
    Corner(usize),
    Edge(usize, Flat),
}

/// The half of `piece` on the inner side of the wall that runs into corner `nth`, cut along
/// that wall run on; or, `back`, of the wall that leaves it, run back.
fn halved(piece: &Round, nth: usize, back: bool) -> Option<Round> {
    let count = piece.len();
    let at = |nth: usize| piece.get(nth % count).copied();
    let (here, _) = at(nth)?;
    let (wall, _) = at(if back { nth + 1 } else { nth + count - 1 })?;
    let [x, z] = unit(wall, here);
    // How far along the line a place lies, and how far off it.
    let along = |[px, pz]: Flat| (px - here[0]) * x + (pz - here[1]) * z;
    let off = |[px, pz]: Flat| (px - here[0]) * z - (pz - here[1]) * x;
    let corners = (0..count).filter_map(|other| {
        let (place, _) = at(other)?;

        (other != nth && off(place).abs() <= NEAR && along(place) > NEAR)
            .then_some((along(place), Met::Corner(other)))
    });
    let edges = (0..count).filter_map(|edge| {
        let ((from, _), (to, _)) = (at(edge)?, at(edge + 1)?);
        let (start, end) = (off(from), off(to));

        if start.abs() <= NEAR || end.abs() <= NEAR || (start > 0.0) == (end > 0.0) {
            return None;
        }

        let share = start / (start - end);
        let place = [
            from[0] + share * (to[0] - from[0]),
            from[1] + share * (to[1] - from[1]),
        ];

        (along(place) > NEAR).then_some((along(place), Met::Edge(edge, place)))
    });
    let (_, met) = corners.chain(edges).min_by(|a, b| a.0.total_cmp(&b.0))?;
    // The corners from one place round to another, each with the edge that leaves it.
    let round = |from: usize, to: usize| {
        let steps = (to + count - from) % count;

        (0..steps).filter_map(move |step| at(from + step))
    };

    Some(match (met, back) {
        // The half the wall into the corner bounds: from where the line lands round to it.
        (Met::Corner(other), false) => round(other, nth).chain([(here, None)]).collect(),
        (Met::Corner(other), true) => round(nth, other)
            .chain(at(other).map(|corner| (corner.0, None)))
            .collect(),
        (Met::Edge(edge, place), false) => std::iter::once((place, at(edge)?.1))
            .chain(round(edge + 1, nth))
            .chain([(here, None)])
            .collect(),
        (Met::Edge(edge, place), true) => round(nth, edge + 1).chain([(place, None)]).collect(),
    })
}

/// Whether every corner of `piece` lies in or on `larger`.
fn inside(larger: &Round, piece: &Round) -> bool {
    let ends = || larger.iter().zip(larger.iter().cycle().skip(1));
    let within = |at: Flat| {
        let on = ends().any(|(&(a, _), &(b, _))| {
            cross(a, b, at).abs() <= NEAR * length(a, b).max(NEAR)
                && overlap([a, b], [at, at]) >= -NEAR
        });
        // Sides a line east from the place crosses.
        let crossed = ends().filter(|&(&(a, _), &(b, _))| {
            (a[1] > at[1]) != (b[1] > at[1])
                && at[0] < a[0] + (at[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])
        });

        on || crossed.count() % 2 == 1
    };

    piece.iter().all(|&(at, _)| within(at))
}

fn length(from: Flat, to: Flat) -> f64 {
    (to[0] - from[0]).hypot(to[1] - from[1])
}

fn unit(from: Flat, to: Flat) -> Flat {
    let length = length(from, to);

    [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}

/// How long a stretch two edges on one line share; under zero where they lie apart.
fn overlap([from, to]: [Flat; 2], other: [Flat; 2]) -> f64 {
    let [x, z] = unit(from, to);
    let [near, far] = other.map(|at| (at[0] - from[0]) * x + (at[1] - from[1]) * z);

    near.max(far).min(length(from, to)) - near.min(far).max(0.0)
}
