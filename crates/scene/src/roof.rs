//! A part's roof, worked out from its faces' planes (ADR 30): the roof outline, each face's
//! area of it, the walls' tops and the ridge height. Nothing here is stored.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]

use crate::Id;
use crate::scene::{Building, Face, Part};

/// A plan position: x and z.
pub type Flat = [f64; 2];

pub struct Roof {
    /// Each face's convex pieces: corners x, y, z, counter-clockwise seen from above.
    pub faces: Vec<(Id, Vec<Vec<[f64; 3]>>)>,
    /// Each wall-line edge's wall: from its foot at the edge's start, round by its top.
    pub walls: Vec<(Id, Vec<[f64; 3]>)>,
    /// The roof's highest point over the wall line.
    pub ridge_height: f64,
}

type Side = (Id, [Flat; 2]);

/// A face's plane: `height` at `origin`, rising by `slope` per metre along x and z.
#[derive(Clone, Copy)]
struct Plane {
    origin: Flat,
    slope: Flat,
    height: f64,
}

/// The planes of a part's faces, and which of them meet in valleys.
struct Surface {
    planes: Vec<Plane>,
    /// For a face on a level line: the face below, and the line as a place on it and the
    /// level direction the face rises in. The face is the roof only from its line on, and the
    /// face below only up to it: there they meet, whichever is steeper.
    lines: Vec<Option<(usize, Flat, Flat)>>,
    /// The roof is the lowest group's height, a group's the highest of its planes: faces whose
    /// base edges meet at a corner turned inward meet in a valley, all others in a ridge or hip.
    groups: Vec<Vec<usize>>,
    eave_height: f64,
}

pub fn of(building: &Building, part: &Part) -> Roof {
    let sides = part.sides(building);
    let surface = Surface::of(part, &sides);
    let wall_line: Vec<Flat> = sides.iter().map(|&(_, [from, _])| from).collect();
    let over = |outline: &[Flat]| -> Vec<Vec<Vec<[f64; 3]>>> {
        let cells = cells(outline);

        (0..part.faces.len())
            .map(|face| surface.face(&cells, face))
            .collect()
    };
    let ridge_height = over(&wall_line)
        .iter()
        .flatten()
        .flatten()
        .map(|corner| corner[1])
        .reduce(f64::max)
        .unwrap_or(part.eave_height);
    let faces = part.faces.iter().map(|face| face.id);

    Roof {
        faces: faces.zip(over(&outline(part, &sides))).collect(),
        walls: sides
            .iter()
            .map(|&(id, ends)| (id, surface.wall(ends)))
            .collect(),
        ridge_height,
    }
}

/// The roof's height over `at`, and the faces whose planes are the roof there to a nanometre:
/// two or more where `at` is on a computed line.
pub fn meeting(building: &Building, part: &Part, at: Flat) -> (f64, Vec<Id>) {
    let surface = Surface::of(part, &part.sides(building));
    let height = surface.height(at);
    let there = |face: &usize| (surface.plane(*face).at(at) - height).abs() <= 1e-9;
    let faces = surface
        .groups
        .iter()
        // In a valley only the highest plane is the roof.
        .filter(|group| {
            group
                .iter()
                .all(|face| surface.plane(*face).at(at) <= height + 1e-9)
        })
        .flatten()
        .filter(|face| there(face))
        .filter_map(|&face| Some(part.faces.get(face)?.id))
        .collect();

    (height, faces)
}

/// The pitch, in degrees, at which a face based on `edge` passes `height` over `at`: above 0 and
/// under 90 only where `at` lies inward of the edge and `height` above the eave.
pub fn pitch_through(building: &Building, part: &Part, edge: Id, at: Flat, height: f64) -> f64 {
    let sides = part.sides(building);
    let Some(&(_, [from, to])) = sides.iter().find(|side| side.0 == edge) else {
        return f64::NAN;
    };
    let [x, z] = outward(from, to);
    let inward = -(x * (at[0] - from[0]) + z * (at[1] - from[1]));

    (height - part.eave_height).atan2(inward).to_degrees()
}

impl Plane {
    fn at(&self, [x, z]: Flat) -> f64 {
        self.height + self.slope[0] * (x - self.origin[0]) + self.slope[1] * (z - self.origin[1])
    }

    const fn level(height: f64) -> Self {
        Self {
            origin: [0.0, 0.0],
            slope: [0.0, 0.0],
            height,
        }
    }

    fn of(face: &Face, part: &Part, sides: &[Side]) -> Self {
        let Some((origin, [x, z], height)) = line(face, part, sides, part.faces.len()) else {
            return Self::level(face.height.unwrap_or(part.eave_height));
        };
        let rise = face.pitch.to_radians().tan();

        Self {
            origin,
            slope: [x * rise, z * rise],
            height,
        }
    }
}

/// The level line a pitched face rises from: a place on it, the level direction it rises in,
/// one long, and its height. A base edge at the eave height, or a line on the face below,
/// followed down for at most `left` faces. None for a level face.
fn line(face: &Face, part: &Part, sides: &[Side], left: usize) -> Option<(Flat, Flat, f64)> {
    if let Some(&(_, [from, to])) = sides.iter().find(|&&(id, _)| Some(id) == face.base_edge) {
        let [x, z] = outward(from, to);

        return Some((from, [-x, -z], part.eave_height));
    }

    let on = face.level_line.as_ref()?;
    let below = part.faces.iter().find(|below| below.id == on.face)?;
    let (origin, [x, z], height) = line(below, part, sides, left.checked_sub(1)?)?;

    Some((
        [origin[0] + x * on.inset, origin[1] + z * on.inset],
        [x, z],
        height + below.pitch.to_radians().tan() * on.inset,
    ))
}

/// Whether `face` rises from a line the roof can work out: a base edge of its part's wall line
/// under it, however many faces down.
pub fn pitched(building: &Building, part: &Part, face: &Face) -> bool {
    line(face, part, &part.sides(building), part.faces.len()).is_some()
}

impl Surface {
    fn of(part: &Part, sides: &[Side]) -> Self {
        let mut group: Vec<usize> = (0..part.faces.len()).collect();
        for (nth, (before, after)) in sides.iter().zip(sides.iter().cycle().skip(1)).enumerate() {
            if turn(before.1, after.1) > 0.0 {
                let joined = [
                    eave(part, sides, nth, true),
                    eave(part, sides, nth + 1, false),
                ]
                .concat();

                join(&mut group, &joined);
            }
        }

        let mut groups: Vec<Vec<usize>> = vec![Vec::new(); part.faces.len()];

        for (face, &of) in group.iter().enumerate() {
            if let Some(group) = groups.get_mut(of) {
                group.push(face);
            }
        }

        groups.retain(|group| !group.is_empty());

        let lined = |face: &Face| {
            let below = face.level_line.as_ref()?.face;
            let below = part.faces.iter().position(|face| face.id == below)?;
            let (origin, inward, _) = line(face, part, sides, part.faces.len())?;

            Some((below, origin, inward))
        };

        Self {
            planes: part
                .faces
                .iter()
                .map(|face| Plane::of(face, part, sides))
                .collect(),
            lines: part.faces.iter().map(lined).collect(),
            groups,
            eave_height: part.eave_height,
        }
    }

    fn plane(&self, face: usize) -> Plane {
        let plane = self.planes.get(face).copied();

        plane.unwrap_or_else(|| Plane::level(self.eave_height))
    }

    /// The face the roof is made of over `at`, and its height there.
    fn over(&self, at: Flat) -> Option<(usize, f64)> {
        let highest = |group: &Vec<usize>| {
            group
                .iter()
                .filter(|&&face| self.bounds(face).all(|bound| bound(at) <= 0.0))
                .map(|&face| (face, self.plane(face).at(at)))
                .max_by(|a, b| a.1.total_cmp(&b.1))
        };

        self.groups
            .iter()
            .filter_map(highest)
            .min_by(|a, b| a.1.total_cmp(&b.1))
    }

    fn height(&self, at: Flat) -> f64 {
        self.over(at).map_or(self.eave_height, |(_, height)| height)
    }

    /// The pieces of `cells` over which `face` is the roof, raised onto its plane.
    fn face(&self, cells: &[Vec<Flat>], face: usize) -> Vec<Vec<[f64; 3]>> {
        let plane = self.plane(face);
        let bounded = cells.iter().map(|cell| {
            self.bounds(face)
                .fold(cell.clone(), |piece, bound| clip(&piece, bound))
        });
        let pieces = self
            .groups
            .iter()
            .fold(bounded.collect(), |pieces: Vec<Vec<Flat>>, group| {
                let within = |piece: &Vec<Flat>| self.within(piece, group, face);

                pieces.iter().flat_map(within).collect()
            });
        let raised = |piece: &Vec<Flat>| {
            let corners = piece.iter().map(|&[x, z]| [x, plane.at([x, z]), z]);

            corners.collect()
        };

        pieces
            .iter()
            .filter(|piece| piece.len() > 2)
            .map(raised)
            .collect()
    }

    /// The pieces of `piece` where `face` is no higher than `group`: under its highest plane,
    /// or above every other plane of its own group.
    fn within(&self, piece: &[Flat], group: &[usize], face: usize) -> Vec<Vec<Flat>> {
        let plane = self.plane(face);
        // Negative where `face` lies under `other`.
        let under = |other: usize| move |at: Flat| plane.at(at) - self.plane(other).at(at);

        // Faces one on the other part at their line, not where one plane is the lower.
        let group: Vec<usize> = group
            .iter()
            .copied()
            .filter(|&other| other == face || !self.stacked(face, other))
            .collect();
        let group = group.as_slice();

        if group.is_empty() {
            vec![piece.to_vec()]
        } else if group.contains(&face) {
            let others = group.iter().filter(|&&other| other != face);

            vec![others.fold(piece.to_vec(), |piece, &other| {
                clip(&piece, |at| -under(other)(at))
            })]
        } else {
            below(piece, group, under)
        }
    }

    /// What bounds the area `face` may be the roof of, each not positive inside it: its own
    /// level line, and the line of each face that lies on it.
    fn bounds(&self, face: usize) -> impl Iterator<Item = impl Fn(Flat) -> f64> {
        let lines = self.lines.iter().enumerate();

        lines.filter_map(move |(above, line)| {
            let &(below, origin, [x, z]) = line.as_ref()?;
            let side = if above == face {
                -1.0
            } else if below == face {
                1.0
            } else {
                return None;
            };

            Some(move |at: Flat| side * ((at[0] - origin[0]) * x + (at[1] - origin[1]) * z))
        })
    }

    /// Whether one of two faces lies on the other, however many faces between.
    fn stacked(&self, one: usize, other: usize) -> bool {
        let under = |mut face: usize, below: usize| {
            for _ in 0..self.lines.len() {
                match self.lines.get(face) {
                    Some(&Some((next, ..))) if next == below => return true,
                    Some(&Some((next, ..))) => face = next,
                    Some(None) | None => return false,
                }
            }

            false
        };

        under(one, other) || under(other, one)
    }

    /// How far along `from` to `to`, from 0 to 1, any two planes cross, in order.
    fn crossings(&self, from: Flat, to: Flat) -> Vec<f64> {
        let pairs = self.planes.iter().enumerate();
        let pairs = pairs.flat_map(|(nth, first)| {
            let later = self.planes.iter().skip(nth + 1);

            later.map(move |second| (first, second))
        });
        let crossing = |(first, second): (&Plane, &Plane)| {
            let (start, end) = (
                first.at(from) - second.at(from),
                first.at(to) - second.at(to),
            );

            start / (start - end)
        };
        let mut crossings: Vec<f64> = [0.0, 1.0]
            .into_iter()
            .chain(pairs.map(crossing).filter(|&t| t > 0.0 && t < 1.0))
            .collect();

        crossings.sort_by(f64::total_cmp);

        crossings
    }

    /// The wall under the roof from `from` to `to`: its foot, then its top back from `to`.
    fn wall(&self, [from, to]: [Flat; 2]) -> Vec<[f64; 3]> {
        let along = |t: f64| {
            [
                from[0] + t * (to[0] - from[0]),
                from[1] + t * (to[1] - from[1]),
            ]
        };
        let crossings = self.crossings(from, to);
        // A crossing is a corner of the wall only where the roof passes from one face to another.
        let face = |a: f64, b: f64| self.over(along(f64::midpoint(a, b))).map(|(face, _)| face);
        let corners = crossings.windows(3).filter_map(|window| match window {
            &[before, t, after] if face(before, t) != face(t, after) => Some(t),
            _ => None,
        });
        let raised = |t: f64| {
            let [x, z] = along(t);

            [x, self.height([x, z]), z]
        };
        let top = std::iter::once(1.0)
            .chain(corners.rev())
            .chain(std::iter::once(0.0));

        [[from[0], 0.0, from[1]], [to[0], 0.0, to[1]]]
            .into_iter()
            .chain(top.map(raised))
            .collect()
    }
}

/// The faces whose eave runs into the corner after side `from` (`back`) or out of the one
/// before it: based on that side, or on one further along a straight run of the wall line, as
/// a point inserted into an eave leaves its face based on the start piece.
fn eave(part: &Part, sides: &[Side], from: usize, back: bool) -> Vec<usize> {
    let side = |nth: usize| {
        let steps = if back { sides.len() - nth } else { nth };

        sides.iter().cycle().nth(from + steps)
    };
    let based = |side: &Side| -> Vec<usize> {
        let faces = part.faces.iter().enumerate();
        let based = faces.filter(|(_, face)| face.base_edge == Some(side.0));

        based.map(|(index, _)| index).collect()
    };
    let run = (0..sides.len()).take_while(|&nth| {
        let pair = side(nth.saturating_sub(1)).zip(side(nth));

        nth == 0 || pair.is_some_and(|(near, far)| straight(near.1, far.1))
    });

    run.filter_map(side)
        .map(based)
        .find(|faces| !faces.is_empty())
        .unwrap_or_default()
}

/// The pieces of `piece` where the face lies under the highest plane of `group`, each under
/// one plane of it and above those before.
fn below<F: Fn(Flat) -> f64>(
    piece: &[Flat],
    group: &[usize],
    under: impl Fn(usize) -> F,
) -> Vec<Vec<Flat>> {
    (0..group.len())
        .filter_map(|nth| {
            let (before, rest) = group.split_at(nth);
            let under_this = clip(piece, under(*rest.first()?));

            Some(before.iter().fold(under_this, |piece, &other| {
                let inner = under(other);

                clip(&piece, |at| -inner(at))
            }))
        })
        .collect()
}

/// Makes the faces named in `joined` one group.
fn join(group: &mut [usize], joined: &[usize]) {
    let of = |group: &[usize], face: &usize| group.get(*face).copied();
    let Some(into) = joined.first().and_then(|face| of(group, face)) else {
        return;
    };
    let from: Vec<usize> = joined.iter().filter_map(|face| of(group, face)).collect();

    for label in group.iter_mut().filter(|label| from.contains(label)) {
        *label = into;
    }
}

/// The unit vector level and square to the edge `from`–`to`, pointing out of a wall line that
/// runs counter-clockwise seen from above.
pub fn outward(from: Flat, to: Flat) -> Flat {
    let (x, z) = (to[0] - from[0], to[1] - from[1]);
    let length = x.hypot(z);

    [-z / length, x / length]
}

/// Positive where a wall line turns inward from side `before` into side `after`.
fn turn(before: [Flat; 2], after: [Flat; 2]) -> f64 {
    cross(before[0], before[1], after[1])
}

/// Whether two sides run along one line, the same way: to a billionth of their lengths.
pub fn straight(one: [Flat; 2], other: [Flat; 2]) -> bool {
    let along = |[from, to]: [Flat; 2]| [to[0] - from[0], to[1] - from[1]];
    let ([ax, az], [bx, bz]) = (along(one), along(other));

    (ax * bz - az * bx).abs() <= 1e-9 * ax.hypot(az) * bx.hypot(bz) && ax * bx + az * bz > 0.0
}

/// Twice the area of the triangle `a`, `b`, `c`: negative counter-clockwise seen from above.
pub fn cross(a: Flat, b: Flat, c: Flat) -> f64 {
    (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
}

/// The roof outline: the wall line widened by each edge's overhang.
fn outline(part: &Part, sides: &[Side]) -> Vec<Flat> {
    let ends: Vec<[Flat; 2]> = sides.iter().map(|side| side.1).collect();
    let reach: Vec<f64> = part.wall_line.iter().map(|side| side.overhang).collect();

    widened(&ends, &reach)
}

/// The corners of the outline `sides` run round, counter-clockwise seen from above, with each
/// side moved out by its `reach`, or in by a negative one.
pub fn widened(sides: &[[Flat; 2]], reach: &[f64]) -> Vec<Flat> {
    let widened: Vec<(Flat, f64)> = sides
        .iter()
        .zip(reach)
        .map(|(&[from, to], &reach)| (outward(from, to), reach))
        .collect();
    let before = widened.iter().cycle().skip(widened.len().saturating_sub(1));

    sides
        .iter()
        .zip(before.zip(&widened))
        .map(|(&[corner, _], (&(n1, o1), &(n2, o2)))| {
            let (turn, lean) = (n1[0] * n2[1] - n1[1] * n2[0], n1[0] * n2[0] + n1[1] * n2[1]);
            let apart = o2 - o1;
            // How far along the first edge both edges' moved lines meet. Written so that two
            // edges all but along one line, as a traced line's split leaves them, lose nothing
            // to rounding where their reaches are one.
            let along =
                if apart.abs() > 0.0 { apart / turn } else { 0.0 } + o1 * turn / (1.0 + lean);
            // Two edges along one line, to a billionth, have no such place: square out from
            // the corner.
            let [x, z] = if turn.abs() > 1e-9 && along.is_finite() {
                [o1 * n1[0] - along * n1[1], o1 * n1[1] + along * n1[0]]
            } else {
                [n2[0] * o2, n2[1] * o2]
            };

            [corner[0] + x, corner[1] + z]
        })
        .collect()
}

/// `outline` as convex cells: itself where it is convex, else its triangles.
fn cells(outline: &[Flat]) -> Vec<Vec<Flat>> {
    let at = |index: usize| outline.get(index).copied().unwrap_or_default();
    let corners = outline.iter().zip(outline.iter().cycle().skip(1));
    let convex = corners
        .zip(outline.iter().cycle().skip(2))
        .all(|((&a, &b), &c)| cross(a, b, c) <= 0.0);

    if convex {
        vec![outline.to_vec()]
    } else {
        triangles(outline)
            .into_iter()
            .map(|corners| corners.map(at).to_vec())
            .collect()
    }
}

/// The part of the convex `polygon` where `side` is not positive.
fn clip(polygon: &[Flat], side: impl Fn(Flat) -> f64) -> Vec<Flat> {
    let mut kept = Vec::new();

    for (&a, &b) in polygon.iter().zip(polygon.iter().cycle().skip(1)) {
        let (at_a, at_b) = (side(a), side(b));

        if at_a <= 0.0 {
            kept.push(a);
        }

        if (at_a <= 0.0) != (at_b <= 0.0) {
            let t = at_a / (at_a - at_b);

            kept.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
    }

    kept
}

/// A polygon without holes as triangles of its corners, wound as it is: ears cut off one by
/// one, a convex polygon's as a fan about its first corner.
pub fn triangles(polygon: &[Flat]) -> Vec<[usize; 3]> {
    let at = |index: usize| polygon.get(index).copied().unwrap_or_default();
    let twice: f64 = (0..polygon.len())
        .map(|index| {
            cross(
                [0.0, 0.0],
                at(index),
                at((index + 1) % polygon.len().max(1)),
            )
        })
        .sum();
    let mut left: Vec<usize> = (0..polygon.len()).collect();
    let mut cut = Vec::new();

    while left.len() > 2 {
        let ear = |nth: usize| {
            let corner = |nth: usize| left.get(nth % left.len()).copied().unwrap_or_default();
            let ear = [corner(nth + left.len() - 1), corner(nth), corner(nth + 1)];
            let [a, b, c] = ear.map(at);
            let inside = |&other: &usize| {
                let p = at(other);

                !ear.contains(&other)
                    && [cross(a, b, p), cross(b, c, p), cross(c, a, p)]
                        .iter()
                        .all(|area| area * twice >= 0.0)
            };

            (cross(a, b, c) * twice > 0.0 && !left.iter().any(inside)).then_some((nth, ear))
        };
        let Some((nth, ear)) = (1..=left.len()).find_map(ear) else {
            break;
        };

        cut.push(ear);
        left.remove(nth % left.len());
    }

    cut
}
