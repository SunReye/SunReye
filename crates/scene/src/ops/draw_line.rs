use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;

use crate::draft::Draft;
use crate::roof::{Flat, cross};
use crate::scene::{Building, Edge, Point, Scene};
use crate::{Code, Id, Refusal};

/// A chain of lines from click to click (ADR 35, *Tracing*), joined to the drawing it touches:
/// a building without a part.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DrawLine {
    /// Each click's x and z. One at a point already drawn joins it.
    pub points: Vec<[f64; 2]>,
}

impl DrawLine {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let finite = self.points.iter().flatten().all(|at| at.is_finite());

        if !finite || self.points.len() < 2 {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let mut sketch = Sketch::of(draft.scene);
        let clicked: Vec<Id> = self
            .points
            .iter()
            .map(|&at| sketch.point(at, draft))
            .collect();

        for (&from, &to) in clicked.iter().zip(clicked.iter().skip(1)) {
            if from == to {
                return Err(Refusal::of(Code::InvalidNumber));
            }

            sketch.line(from, to, draft);
        }

        sketch.settle(draft);

        Ok(())
    }
}

/// Every drawing's points and lines as one plan, in which no two lines cross or lie on top of
/// each other.
struct Sketch {
    points: Vec<Point>,
    edges: Vec<Edge>,
    /// The building each element was drawn in, by its place in the scene; none for a new one.
    owner: BTreeMap<Id, usize>,
    /// The buildings the chain touches: they become one.
    touched: BTreeSet<usize>,
}

/// A place along a line, from 0 at its start to 1 at its end, and the point there.
type Stop = (f64, Id);

impl Sketch {
    fn of(scene: &Scene) -> Self {
        let drawings = scene.buildings.iter().enumerate();
        let drawings = drawings.filter(|(_, building)| building.parts.is_empty());
        let mut sketch = Self {
            points: Vec::new(),
            edges: Vec::new(),
            owner: BTreeMap::new(),
            touched: BTreeSet::new(),
        };

        for (index, building) in drawings {
            let points = building.points.iter().map(|point| point.id);
            let edges = building.edges.iter().map(|edge| edge.id);

            sketch.owner.extend(points.chain(edges).map(|id| (id, index)));
            sketch.points.extend(building.points.iter().cloned());
            sketch.edges.extend(building.edges.iter().cloned());
        }

        sketch
    }

    fn at(&self, id: Id) -> Flat {
        let point = self.points.iter().find(|point| point.id == id);

        point.map_or([0.0, 0.0], |point| [point.x, point.z])
    }

    fn touch(&mut self, id: Id) {
        self.touched.extend(self.owner.get(&id));
    }

    /// The point at `at`: the one drawn there, or a new one.
    fn point(&mut self, [x, z]: Flat, draft: &mut Draft<'_>) -> Id {
        let there = |point: &&Point| same(point.x, x) && same(point.z, z);

        if let Some(id) = self.points.iter().find(there).map(|point| point.id) {
            self.touch(id);

            return id;
        }

        let id = draft.id();

        // Adding zero writes a negative zero as zero.
        self.points.push(Point {
            id,
            x: x + 0.0,
            z: z + 0.0,
        });

        id
    }

    /// Draws the line `from`–`to`: split at every point and line it meets, and drawn only
    /// where no line lies yet.
    fn line(&mut self, from: Id, to: Id, draft: &mut Draft<'_>) {
        let mut stops = vec![(0.0, from), (1.0, to)];

        for edge in self.edges.clone() {
            self.meet(&edge, [from, to], &mut stops, draft);
        }

        stops.sort_by(|a, b| a.0.total_cmp(&b.0));
        stops.dedup_by_key(|stop| stop.1);

        for (&(_, a), &(_, b)) in stops.iter().zip(stops.iter().skip(1)) {
            let joined = |edge: &Edge| [edge.from, edge.to] == [a, b] || [edge.to, edge.from] == [a, b];

            if !self.edges.iter().any(joined) {
                self.edges.push(Edge {
                    id: draft.id(),
                    from: a,
                    to: b,
                });
            }
        }
    }

    /// Where the line `from`–`to` meets `edge`: the edge's ends on the line are stops of the
    /// line, and the edge is split at the line's ends on it and where the two cross.
    fn meet(&mut self, edge: &Edge, [from, to]: [Id; 2], stops: &mut Vec<Stop>, draft: &mut Draft<'_>) {
        let line = [self.at(from), self.at(to)];
        let run = [self.at(edge.from), self.at(edge.to)];
        // Each end's side of the other line: zero on it.
        let [start, end] = run.map(|at| cross(line[0], line[1], at));
        let [first, last] = line.map(|at| cross(run[0], run[1], at));
        let on = |side: f64, id: Id, along: f64| {
            (same(side, 0.0) && along > 0.0 && along < 1.0).then_some((along, id))
        };
        let passed = [(start, edge.from, run[0]), (end, edge.to, run[1])]
            .into_iter()
            .filter(|&(_, id, _)| id != from && id != to)
            .filter_map(|(side, id, at)| on(side, id, along(line, at)));
        let mut splits: Vec<Stop> = [(first, from, line[0]), (last, to, line[1])]
            .into_iter()
            .filter(|&(_, id, _)| id != edge.from && id != edge.to)
            .filter_map(|(side, id, at)| on(side, id, along(run, at)))
            .collect();
        let before = stops.len();

        stops.extend(passed);

        if start * end < 0.0 && first * last < 0.0 {
            let (along_line, along_run) = (first / (first - last), start / (start - end));
            let id = self.point(between(line, along_line), draft);

            stops.push((along_line, id));
            splits.push((along_run, id));
        }

        if stops.len() > before || !splits.is_empty() {
            self.touch(edge.id);
        }

        self.split(edge.id, splits, draft);
    }

    /// Splits an edge at points on it: the start piece keeps the id (ADR 30).
    fn split(&mut self, edge: Id, mut at: Vec<Stop>, draft: &mut Draft<'_>) {
        at.sort_by(|a, b| a.0.total_cmp(&b.0));

        let owner = self.owner.get(&edge).copied();
        let Some(whole) = self.edges.iter_mut().find(|whole| whole.id == edge) else {
            return;
        };
        let end = whole.to;
        let Some(&(_, first)) = at.first() else {
            return;
        };

        whole.to = first;

        let ends = at.iter().skip(1).map(|stop| stop.1).chain([end]);

        for ((_, from), to) in at.iter().copied().zip(ends) {
            let id = draft.id();

            self.owner.extend(owner.map(|owner| (id, owner)));
            self.edges.push(Edge { id, from, to });
        }
    }

    /// Writes the plan back: what the chain touched and drew is one building, the first it
    /// touched or a new one.
    fn settle(self, draft: &mut Draft<'_>) {
        let Self {
            points,
            edges,
            owner,
            touched,
        } = self;
        let joined = |id: Id| owner.get(&id).is_none_or(|index| touched.contains(index));
        let points: Vec<Point> = points.into_iter().filter(|point| joined(point.id)).collect();
        let edges: Vec<Edge> = edges.into_iter().filter(|edge| joined(edge.id)).collect();
        // The first it touched is the lowest, so taking the others out leaves it in its place.
        let first = touched.first().copied();
        let mut index = 0;
        // The items of the drawings that go are the first's now: they outlive their part.
        let mut items = Vec::new();

        draft.scene.buildings.retain_mut(|building| {
            index += 1;

            let stays = Some(index - 1) == first || !touched.contains(&(index - 1));

            if !stays {
                items.append(&mut building.items);
            }

            stays
        });

        if let Some(building) = first.and_then(|first| draft.scene.buildings.get_mut(first)) {
            building.points = points;
            building.edges = edges;
            building.items.append(&mut items);
        } else {
            let id = draft.id();

            draft.scene.buildings.push(Building {
                id,
                points,
                edges,
                parts: Vec::new(),
                recipe: None,
                items: Vec::new(),
            });
        }
    }
}

/// Whether two numbers are one, a negative zero being zero.
fn same(a: f64, b: f64) -> bool {
    (a - b).abs() <= 0.0
}

/// How far along `line` the place `at` on it lies: 0 at its start, 1 at its end.
#[expect(clippy::suboptimal_flops, reason = "a fused multiply is a library call in WASM")]
fn along([from, to]: [Flat; 2], at: Flat) -> f64 {
    let (x, z) = (to[0] - from[0], to[1] - from[1]);

    ((at[0] - from[0]) * x + (at[1] - from[1]) * z) / (x * x + z * z)
}

/// The place `along` the `line`.
#[expect(clippy::suboptimal_flops, reason = "a fused multiply is a library call in WASM")]
fn between([from, to]: [Flat; 2], along: f64) -> Flat {
    [from[0] + along * (to[0] - from[0]), from[1] + along * (to[1] - from[1])]
}
