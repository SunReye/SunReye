//! A flow line's run along the ground (#984): the shortest way round every building's outline
//! on the ground, through corners a little outside each outline, never through one. Where no such
//! way is seen, it runs round the convex hull of the outlines in its way.

use crate::flat::{self, Flat, NEAR, cross, length};
use crate::scene::{Scene, Standing};

/// Metres a line runs above the ground: clear of it, so it is never drawn into it.
pub const LIFT: f64 = 0.02;

/// Metres outside an outline's corners a line turns round them.
const AROUND: f64 = 0.3;

/// A corner on the way: how far it lies from where a run starts, and the corner before it.
struct Node {
    at: Flat,
    best: f64,
    before: Option<usize>,
    done: bool,
}

impl Node {
    /// Takes the way through `before`, `through` long, where it is shorter and it `sees` it:
    /// asked last, as it is what costs.
    fn reach(&mut self, before: Option<usize>, through: f64, sees: impl FnOnce() -> bool) {
        if !self.done && through < self.best - NEAR && sees() {
            self.best = through;
            self.before = before;
        }
    }
}

/// The outlines on the ground of `scene`'s buildings, and the corners a line turns round.
pub struct Ground {
    outlines: Vec<Vec<Flat>>,
    sides: Vec<[Flat; 2]>,
    corners: Vec<Flat>,
    /// Each outline's corners `AROUND` outside it, every one, by outline.
    rings: Vec<Vec<Flat>>,
}

impl Ground {
    /// The outlines of every part standing on the ground: a part on another's roof stands
    /// within it.
    pub fn of(scene: &Scene) -> Self {
        let parts = scene.buildings.iter().flat_map(|building| {
            let grounded = building
                .parts
                .iter()
                .filter(|part| part.standing == Standing::Ground);

            grounded.map(move |part| -> Vec<[Flat; 2]> {
                part.sides(building)
                    .into_iter()
                    .map(|(_, side)| side)
                    .collect()
            })
        });
        let mut ground = Self {
            outlines: Vec::new(),
            sides: Vec::new(),
            corners: Vec::new(),
            rings: Vec::new(),
        };
        let mut around = Vec::new();

        for own in parts {
            let ring = flat::widened(&own, &vec![AROUND; own.len()]);

            around.extend(ring.iter().copied());
            ground.rings.push(ring);
            ground
                .outlines
                .push(own.iter().map(|side| side[0]).collect());
            ground.sides.extend(own);
        }

        ground.corners = around
            .into_iter()
            .filter(|&at| at.iter().all(|value| value.is_finite()) && !ground.inside(at))
            .collect();

        ground
    }

    /// The shortest run from `from` to `to` round the outlines, its turns at their corners:
    /// straight where nothing stands between, round the hull of what stands between where no way
    /// round is seen.
    pub fn route(&self, from: Flat, to: Flat) -> Vec<Flat> {
        if self.clear(from, to) {
            return vec![from, to];
        }

        let mut nodes = self.reached(from);
        let last = nodes
            .iter()
            .zip(&self.corners)
            .enumerate()
            .filter(|&(_, (node, &corner))| node.best.is_finite() && self.clear(corner, to))
            .map(|(at, (node, corner))| (at, node.best + length(*corner, to)))
            .min_by(|one, other| one.1.total_cmp(&other.1));
        let Some((mut at, _)) = last else {
            return self.round(from, to);
        };
        let mut path = vec![to];

        while let Some(node) = nodes.get_mut(at) {
            path.push(node.at);

            let Some(earlier) = node.before.take() else {
                break;
            };

            at = earlier;
        }

        path.push(from);
        path.reverse();

        path
    }

    /// The run from `from` to `to` along the convex hull of the corners outside every outline the
    /// straight run crosses: on to its corner nearest `from`, along it the shorter way to its
    /// corner nearest `to`, then on to `to`. An end shut in by outlines joins it straight.
    fn round(&self, from: Flat, to: Flat) -> Vec<Flat> {
        let blocking = self
            .outlines
            .iter()
            .zip(&self.rings)
            .filter(|(outline, _)| {
                let sides = outline.iter().zip(outline.iter().cycle().skip(1));

                sides
                    .into_iter()
                    .any(|(&a, &b)| flat::crosses([from, to], [a, b]))
            })
            .flat_map(|(_, ring)| ring.iter().copied());
        let hull = flat::hull(&blocking.collect::<Vec<_>>());
        let nearest = |at: Flat| {
            hull.iter()
                .enumerate()
                .min_by(|one, other| length(at, *one.1).total_cmp(&length(at, *other.1)))
                .map(|(index, _)| index)
        };
        let (Some(enter), Some(leave)) = (nearest(from), nearest(to)) else {
            return vec![from, to];
        };
        // The hull from where the run joins it, and how many corners on it leaves it.
        let ring: Vec<Flat> = hull
            .iter()
            .cycle()
            .skip(enter)
            .take(hull.len())
            .copied()
            .collect();
        let on = (leave + hull.len() - enter) % hull.len();
        let ahead: Vec<Flat> = ring.iter().take(on + 1).copied().collect();
        let behind: Vec<Flat> = ring
            .iter()
            .take(1)
            .chain(ring.iter().skip(on).rev())
            .copied()
            .collect();
        let run = |corners: &[Flat]| {
            corners
                .iter()
                .zip(corners.iter().skip(1))
                .map(|(&one, &other)| length(one, other))
                .sum::<f64>()
        };
        let shorter = if run(&ahead) <= run(&behind) {
            ahead
        } else {
            behind
        };

        [vec![from], shorter, vec![to]].concat()
    }

    /// How far each corner lies from `from` round the outlines, and the corner before it on the
    /// way: Dijkstra's, ties going to the earlier corner.
    fn reached(&self, from: Flat) -> Vec<Node> {
        let mut nodes: Vec<Node> = self
            .corners
            .iter()
            .map(|&at| Node {
                at,
                best: if self.clear(from, at) {
                    length(from, at)
                } else {
                    f64::INFINITY
                },
                before: None,
                done: false,
            })
            .collect();

        while let Some(next) = nodes
            .iter()
            .enumerate()
            .filter(|(_, node)| !node.done && node.best.is_finite())
            .min_by(|one, other| one.1.best.total_cmp(&other.1.best))
            .map(|(next, node)| (next, node.at, node.best))
        {
            let (index, at, best) = next;
            for (other, node) in nodes.iter_mut().enumerate() {
                let (to, through) = (node.at, best + length(at, node.at));

                node.done |= other == index;
                node.reach(Some(index), through, || self.clear(at, to));
            }
        }

        nodes
    }

    /// Whether the run from `from` to `to` touches no outline's side.
    fn clear(&self, from: Flat, to: Flat) -> bool {
        length(from, to) <= NEAR
            || !self
                .sides
                .iter()
                .any(|&side| flat::crosses([from, to], side))
    }

    /// The nearest place to `at` just outside every outline, `AROUND` off the nearest side;
    /// none where `at` lies within none.
    pub fn outside(&self, at: Flat) -> Option<Flat> {
        if !self.inside(at) {
            return None;
        }

        let off = self.sides.iter().flat_map(|&[from, to]| {
            let share = flat::share([from, to], at).clamp(0.0, 1.0);
            let foot = flat::between(from, to, share);
            let out = flat::outward(from, to);

            [1.0, -1.0].map(|way| {
                [
                    foot[0] + way * AROUND * out[0],
                    foot[1] + way * AROUND * out[1],
                ]
            })
        });

        off.filter(|&place| !self.inside(place))
            .min_by(|&one, &other| length(at, one).total_cmp(&length(at, other)))
    }

    /// Whether `at` lies within an outline.
    pub fn inside(&self, at: Flat) -> bool {
        self.outlines.iter().any(|outline| within(outline, at))
    }
}

/// Whether `at` lies within `outline`, by the crossings of a ray east from it.
fn within(outline: &[Flat], at: Flat) -> bool {
    let sides = outline.iter().zip(outline.iter().cycle().skip(1));
    let crossings = sides.filter(|&(&a, &b)| {
        (a[1] > at[1]) != (b[1] > at[1])
            && at[0] < a[0] + (at[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])
    });

    crossings.count() % 2 == 1
}

/// Where a run from `at` along the level, one long direction `way` leaves the face whose convex
/// `pieces` it starts on: `at` where it starts on none.
pub fn exit(pieces: &[Vec<Flat>], at: Flat, way: Flat) -> Flat {
    let mut at = at;

    // A run crosses each piece once at most.
    for _ in 0..=pieces.len() {
        let Some(left) = pieces.iter().find_map(|piece| leaves(piece, at, way)) else {
            break;
        };

        at = [at[0] + way[0] * left, at[1] + way[1] * left];
    }

    at
}

/// How far along `way` a run from `at` leaves the convex `piece`, a hair past its side, where
/// `at` lies within it.
fn leaves(piece: &[Flat], at: Flat, way: Flat) -> Option<f64> {
    let middle = flat::middle(piece);
    let sides: Vec<(Flat, Flat)> = piece
        .iter()
        .copied()
        .zip(piece.iter().copied().cycle().skip(1))
        .filter(|&(a, b)| length(a, b) > NEAR)
        .collect();
    let sign = if sides.iter().map(|&(a, b)| cross(a, b, middle)).sum::<f64>() < 0.0 {
        1.0
    } else {
        -1.0
    };
    // Positive outside a side.
    let outside = |(a, b): (Flat, Flat), p: Flat| sign * cross(a, b, p);

    if sides.iter().any(|&side| outside(side, at) > flat::INSIDE) {
        return None;
    }

    let ahead = [at[0] + way[0], at[1] + way[1]];
    let out = sides
        .iter()
        .filter_map(|&side| {
            let rate = outside(side, ahead) - outside(side, at);

            (rate > NEAR).then(|| -outside(side, at) / rate)
        })
        .fold(f64::INFINITY, f64::min);

    out.is_finite().then_some(out.max(0.0) + flat::INSIDE)
}

#[cfg(test)]
mod tests {
    use super::{AROUND, Ground};
    use crate::flat::{self, Flat};

    /// A 4 m square house round the origin, and nothing else on the ground.
    fn square() -> Ground {
        let corners: [Flat; 4] = [[-2.0, -2.0], [-2.0, 2.0], [2.0, 2.0], [2.0, -2.0]];
        let sides: Vec<[Flat; 2]> = (0..4)
            .map(|at| [corners[at], corners[(at + 1) % 4]])
            .collect();
        let rings = vec![flat::widened(&sides, &[AROUND; 4])];

        Ground {
            outlines: vec![corners.to_vec()],
            sides,
            corners: rings[0].clone(),
            rings,
        }
    }

    /// Where no way round is seen, as from a place on the outline's own side, the run still goes
    /// round the outline's hull, never straight through it.
    #[test]
    fn a_run_that_finds_no_way_round_goes_round_the_hull_of_what_blocks_it() {
        let ground = square();
        let (from, to) = ([-2.0, 0.0], [6.0, 0.0]);
        let path = ground.route(from, to);

        assert!(path.len() > 2, "{path:?}");
        assert_eq!((path[0], path[path.len() - 1]), (from, to));

        // Past its first step off the wall, no step touches the house.
        for step in path[1..].windows(2) {
            assert!(
                ground
                    .sides
                    .iter()
                    .all(|&side| !flat::crosses([step[0], step[1]], side)),
                "{step:?} in {path:?}"
            );
        }
    }
}
