//! A fence (ADR 35 *Surroundings*): a line on the ground through points, with a height and one
//! finish. Drawn in a flat clay tone of its finish and never shading. Its points and the lines
//! between them carry ids from the scene's one counter (ADR 30), so Edit shape moves, inserts and
//! deletes them as it does a building's.

use serde::{Deserialize, Serialize};

use super::Size;
use super::obstacle::prism;
use crate::flat::{Flat, length};
use crate::items::draw::Drawing;
use crate::scene::Point;
use crate::{Code, Derived, Finish, Id, Mesh};

/// A fence as the scene stores it: its points in order, the line from each to the next under
/// `lines`, its height and its finish.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Fence {
    pub points: Vec<Point>,
    /// The line from each point to the next, one fewer than the points.
    pub lines: Vec<Id>,
    pub height: f64,
    pub finish: FenceFinish,
}

/// What a fence is built of.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FenceFinish {
    #[default]
    Wood,
    Metal,
    Wall,
}

/// What `add` adds: a fence's points round its place, its height and its finish, each left out
/// its usual one.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Sized {
    /// x and z from the place.
    pub points: Option<Vec<Flat>>,
    pub height: Option<f64>,
    pub finish: Option<FenceFinish>,
}

/// How thick a fence is drawn, metres: a garden wall thicker than boards and bars.
const fn thickness(finish: FenceFinish) -> f64 {
    match finish {
        FenceFinish::Wood | FenceFinish::Metal => 0.05,
        FenceFinish::Wall => 0.24,
    }
}

impl Sized {
    /// The fence these values make round `middle`, its points and lines numbered by `id`: usually
    /// a wooden one 5 m long along x and 1.2 m high.
    pub fn at(self, [x, z]: Flat, mut id: impl FnMut() -> Id) -> Fence {
        let offsets = self.points.unwrap_or_else(|| vec![[-2.5, 0.0], [2.5, 0.0]]);
        let points: Vec<Point> = offsets
            .iter()
            .map(|[across, deep]| Point {
                id: id(),
                x: x + across,
                z: z + deep,
            })
            .collect();
        let lines = points.iter().skip(1).map(|_| id()).collect();

        Fence {
            points,
            lines,
            height: self.height.unwrap_or(1.2),
            finish: self.finish.unwrap_or_default(),
        }
    }
}

impl Fence {
    /// Every id it holds after its own: its points', then its lines'.
    pub fn ids(&self) -> impl Iterator<Item = Id> + '_ {
        let points = self.points.iter().map(|point| point.id);

        points.chain(self.lines.iter().copied())
    }

    /// Why it may not stand: fewer than two points, a line not between two of them, a place or a
    /// height that is no number, or no positive height, or two points in one place.
    pub fn broken(&self) -> Option<Code> {
        let places = self.places();
        let finite = places.iter().flatten().all(|number| number.is_finite());
        let apart = places.windows(2).all(|pair| match pair {
            [from, to] => length(*from, *to) > 0.0,
            _ => true,
        });

        if self.points.len() < 2 {
            Some(Code::TooFewPoints)
        } else if self.lines.len() + 1 != self.points.len() {
            Some(Code::MalformedDocument)
        } else if !(finite && apart && self.height.is_finite() && self.height > 0.0) {
            Some(Code::InvalidNumber)
        } else {
            None
        }
    }

    /// Sized to `size`: its height alone. False for a size it has not.
    pub const fn sized(&mut self, size: Size) -> bool {
        match size {
            Size::Height(value) => self.height = value,
            Size::Width(_) | Size::Radius(_) | Size::Depth(_) | Size::Length(_) => return false,
        }

        true
    }

    fn places(&self) -> Vec<Flat> {
        self.points.iter().map(|point| [point.x, point.z]).collect()
    }

    /// Carried `by` metres along x and z: its points of `only`, or all of them without.
    pub fn moved(&mut self, [x, z]: Flat, only: Option<&[Id]>) {
        let points = self.points.iter_mut();

        for point in points.filter(|point| only.is_none_or(|ids| ids.contains(&point.id))) {
            point.x += x;
            point.z += z;
        }
    }

    /// Each point landing where `turned` says.
    pub fn turned(&mut self, turned: impl Fn(Flat) -> Flat) {
        for point in &mut self.points {
            [point.x, point.z] = turned([point.x, point.z]);
        }
    }

    /// Its point `id` put at `to`; false where it has no such point.
    pub fn put(&mut self, id: Id, [x, z]: Flat) -> bool {
        let point = self.points.iter_mut().find(|point| point.id == id);

        point
            .map(|point| {
                point.x = x;
                point.z = z;
            })
            .is_some()
    }

    /// A new point `point` on its line `line`, `offset` metres from its start, splitting it: the
    /// start piece keeps the line's id, the end piece is `piece`.
    ///
    /// # Errors
    /// An offset not inside the line (`invalid_number`).
    pub fn insert(&mut self, line: Id, offset: f64, [point, piece]: [Id; 2]) -> Result<(), Code> {
        let at = self.lines.iter().position(|&own| own == line);
        let ends = at.and_then(|at| Some((self.points.get(at)?, self.points.get(at + 1)?)));
        let (Some(at), Some((from, to))) = (at, ends) else {
            return Err(Code::UnknownId);
        };
        let ([from_x, from_z], [to_x, to_z]) = ([from.x, from.z], [to.x, to.z]);
        let along = offset / length([from_x, from_z], [to_x, to_z]);

        if !(along > 0.0 && along < 1.0) {
            return Err(Code::InvalidNumber);
        }

        self.points.insert(
            at + 1,
            Point {
                id: point,
                x: from_x + along * (to_x - from_x),
                z: from_z + along * (to_z - from_z),
            },
        );
        self.lines.insert(at + 1, piece);

        Ok(())
    }

    /// Its point `id` taken out: the two lines it joins become one, the first keeping its id; an
    /// end's line goes with it.
    ///
    /// # Errors
    /// Fewer than two points left (`too_few_points`).
    pub fn remove(&mut self, id: Id) -> Result<(), Code> {
        let at = self.points.iter().position(|point| point.id == id);
        let at = at.ok_or(Code::UnknownId)?;

        if self.points.len() <= 2 {
            return Err(Code::TooFewPoints);
        }

        self.points.remove(at);
        // Between two lines the second goes, the first keeping its id; at an end, its line.
        self.lines.remove(at.min(self.lines.len() - 1));

        Ok(())
    }

    /// A new last point `point` at `to`, joined to the last by the line `line`.
    pub fn extend(&mut self, [x, z]: Flat, [point, line]: [Id; 2]) {
        self.points.push(Point { id: point, x, z });
        self.lines.push(line);
    }

    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        self.points
            .iter()
            .fold([f64::MAX, f64::MIN], |[west, east], at| {
                [west.min(at.x), east.max(at.x)]
            })
    }

    /// What the engine reads of its points and lines, beside itself.
    pub fn values(&self) -> impl Iterator<Item = (Id, Derived)> + '_ {
        let points = self.points.iter().map(|point| {
            (
                point.id,
                Derived::Point {
                    x: point.x,
                    z: point.z,
                },
            )
        });
        let lines = self
            .lines
            .iter()
            .zip(self.points.windows(2))
            .filter_map(|(&line, pair)| {
                let [from, to] = pair else { return None };

                Some((
                    line,
                    Derived::Edge {
                        from: from.id,
                        to: to.id,
                        length: length([from.x, from.z], [to.x, to.z]),
                    },
                ))
            });

        points.chain(lines)
    }

    /// Each line a plain upright slab of its finish's thickness, from the ground to its height,
    /// in a flat clay tone: wood with a breath of wood, metal a darker grey, a wall off-white.
    pub fn drawn(&self) -> Mesh {
        let mut drawing = Drawing::default();
        let half = thickness(self.finish) / 2.0;

        for pair in self.places().windows(2) {
            let &[from, to] = pair else { continue };
            let run = length(from, to);
            let [along_x, along_z] = [(to[0] - from[0]) / run, (to[1] - from[1]) / run];
            let across = [-along_z * half, along_x * half];
            let side = |at: Flat, out: f64| [at[0] + across[0] * out, at[1] + across[1] * out];

            prism(
                &mut drawing,
                &[
                    side(from, -1.0),
                    side(from, 1.0),
                    side(to, 1.0),
                    side(to, -1.0),
                ],
                self.height,
            );
        }

        drawing.finish(match self.finish {
            FenceFinish::Wood => Finish::Trunk,
            FenceFinish::Metal => Finish::Leaf,
            FenceFinish::Wall => Finish::Frame,
        });

        drawing.done()
    }
}
