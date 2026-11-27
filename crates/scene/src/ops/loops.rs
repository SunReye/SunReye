//! The closed loops traced lines make, seen from above (ADR 35, *Tracing*).

use std::collections::{BTreeMap, BTreeSet};

use crate::Id;
use crate::roof::{Flat, cross, straight};
use crate::scene::{Building, Edge};

pub struct Loops {
    /// The one outline round every loop, run counter-clockwise seen from above: each edge and
    /// the point it starts at, from the edge of the lowest id.
    pub outline: Vec<(Id, Id)>,
    /// Each loop's edges.
    pub rounds: Vec<Vec<Id>>,
    /// Each outline edge that ran straight on from another, at a point where no other named
    /// line ends, and the edge it is one side with: such a point is no corner.
    pub joined: BTreeMap<Id, Id>,
}

impl Loops {
    /// The outline's side the line `id` is, or is a piece of.
    pub fn side(&self, id: Id) -> Id {
        self.joined.get(&id).copied().unwrap_or(id)
    }
}

/// A line run one way: its edge, the point it leaves and the point it reaches.
type Run = (Id, Id, Id);

/// The loops the lines `named` of `building` close; none where they close no loop or their
/// loops make no single outline. A line that ends in the open bounds nothing and is left out.
pub fn of(building: &Building, named: &[Id]) -> Option<Loops> {
    let lines = closing(building, named);
    let fans = fans(building, &lines)?;
    let rounds = rounds(&fans)?;
    let area = |round: &[Run]| -> f64 {
        let twice = round.iter().filter_map(|&(_, from, to)| {
            Some(cross(
                [0.0, 0.0],
                place(building, from)?,
                place(building, to)?,
            ))
        });

        twice.sum()
    };
    // Each loop comes out clockwise seen from above, and what lies round them all the other way.
    let (outer, loops): (Vec<&Vec<Run>>, _) = rounds.iter().partition(|round| area(round) < 0.0);
    let [outline] = outer.as_slice() else {
        return None;
    };
    let corners: BTreeSet<Id> = outline.iter().map(|run| run.1).collect();
    let first = outline.iter().enumerate().min_by_key(|(_, run)| run.0)?.0;

    (corners.len() == outline.len()).then(|| {
        let outline = outline.iter().cycle().skip(first).take(outline.len());
        let loops = loops.iter();

        straightened(
            building,
            &lines,
            Loops {
                outline: outline.map(|&(edge, from, _)| (edge, from)).collect(),
                rounds: loops
                    .map(|round| round.iter().map(|run| run.0).collect())
                    .collect(),
                joined: BTreeMap::new(),
            },
        )
    })
}

/// `traced` with each straight run of its outline one side: the first edge, by direction, of
/// a run keeps its id, where the run's points end no other of `lines`.
fn straightened(building: &Building, lines: &[Edge], traced: Loops) -> Loops {
    let count = traced.outline.len();
    let side = |nth: usize| {
        let (_, from) = traced.outline.get(nth % count)?;
        let (_, to) = traced.outline.get((nth + 1) % count)?;

        Some([place(building, *from)?, place(building, *to)?])
    };
    let ending = |point: Id| {
        lines
            .iter()
            .filter(move |line| line.from == point || line.to == point)
    };
    let runs_on = |nth: usize| {
        let before = side(nth + count - 1).zip(side(nth));
        let corner = traced.outline.get(nth).map(|side| side.1);

        before.is_some_and(|(before, after)| straight(before, after))
            && corner.is_some_and(|corner| ending(corner).count() == 2)
    };
    let Some(start) = (0..count).find(|&nth| !runs_on(nth)) else {
        return traced;
    };
    let mut outline: Vec<(Id, Id)> = Vec::new();
    let mut joined = BTreeMap::new();

    for nth in (0..count).map(|nth| (start + nth) % count) {
        match (traced.outline.get(nth), outline.last()) {
            (Some(&(edge, _)), Some(&(kept, _))) if runs_on(nth) => {
                joined.insert(edge, kept);
            }
            (Some(&side), _) => outline.push(side),
            (None, _) => {}
        }
    }

    let first = outline.iter().enumerate().min_by_key(|(_, side)| side.0);
    let first = first.map_or(0, |(nth, _)| nth);

    outline.rotate_left(first);

    let kept = |edge: &Id| joined.get(edge).copied().unwrap_or(*edge);
    let loops = traced.rounds.iter().map(|round| {
        let mut round: Vec<Id> = round.iter().map(kept).collect();

        round.dedup();

        round
    });

    Loops {
        outline,
        rounds: loops.collect(),
        joined,
    }
}

/// Every loop the lines `named` of `building` close, whatever lies round them: each loop's
/// edges, a straight run's pieces each by itself.
pub fn bounded(building: &Building, named: &[Id]) -> Vec<Vec<Id>> {
    let lines = closing(building, named);
    let rounds = fans(building, &lines).and_then(|fans| rounds(&fans));
    let twice = |round: &Vec<Run>| -> f64 {
        let areas = round.iter().filter_map(|&(_, from, to)| {
            Some(cross(
                [0.0, 0.0],
                place(building, from)?,
                place(building, to)?,
            ))
        });

        areas.sum()
    };
    let inner = rounds
        .into_iter()
        .flatten()
        .filter(|round| twice(round) >= 0.0);

    inner
        .map(|round| round.iter().map(|run| run.0).collect())
        .collect()
}

pub fn place(building: &Building, id: Id) -> Option<Flat> {
    let point = building.points.iter().find(|point| point.id == id)?;

    Some([point.x, point.z])
}

/// The named lines without those that end in the open, taken out one after the other.
fn closing(building: &Building, named: &[Id]) -> Vec<Edge> {
    let named = building
        .edges
        .iter()
        .filter(|edge| named.contains(&edge.id));
    let mut lines: Vec<Edge> = named.cloned().collect();

    loop {
        let ends: Vec<Id> = lines.iter().flat_map(|line| [line.from, line.to]).collect();
        let open = |id: Id| ends.iter().filter(|&&end| end == id).count() < 2;
        let before = lines.len();

        lines.retain(|line| !open(line.from) && !open(line.to));

        if lines.len() == before {
            return lines;
        }
    }
}

/// At each point, the lines leaving it in the order of their directions.
fn fans(building: &Building, lines: &[Edge]) -> Option<BTreeMap<Id, Vec<Run>>> {
    let mut fans: BTreeMap<Id, Vec<(f64, Run)>> = BTreeMap::new();

    for line in lines {
        for (from, to) in [(line.from, line.to), (line.to, line.from)] {
            let ([x, z], [to_x, to_z]) = (place(building, from)?, place(building, to)?);
            let angle = (to_z - z).atan2(to_x - x);

            fans.entry(from)
                .or_default()
                .push((angle, (line.id, from, to)));
        }
    }

    let sorted = fans.into_iter().map(|(point, mut fan)| {
        fan.sort_by(|a, b| a.0.total_cmp(&b.0));

        (point, fan.into_iter().map(|(_, run)| run).collect())
    });

    Some(sorted.collect())
}

/// Every way round: each run followed, at the point it reaches, by the run next to the way
/// back, until it comes round. None without any.
fn rounds(fans: &BTreeMap<Id, Vec<Run>>) -> Option<Vec<Vec<Run>>> {
    let next = |&(edge, from, to): &Run| -> Option<Run> {
        let fan = fans.get(&to)?;
        let back = fan.iter().position(|run| run.0 == edge && run.2 == from)?;

        fan.iter().cycle().nth(back + fan.len() - 1).copied()
    };
    let mut left: BTreeSet<Run> = fans.values().flatten().copied().collect();
    let mut rounds = Vec::new();

    while let Some(mut run) = left.first().copied() {
        let mut round = Vec::new();

        while left.remove(&run) {
            round.push(run);
            run = next(&run)?;
        }

        rounds.push(round);
    }

    (!rounds.is_empty()).then_some(rounds)
}
