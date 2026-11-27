//! A part's roof, worked out from its faces' planes (ADR 30): the roof outline, each face's
//! area of it, the walls' tops and the ridge height. Nothing here is stored.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]

use crate::Id;
use crate::arms::{self, Arm};
use crate::scene::{Building, Face, Part, Standing};

/// A plan position: x and z.
pub type Flat = [f64; 2];

pub struct Roof {
    /// Each face's convex pieces: corners x, y, z, counter-clockwise seen from above.
    pub faces: Vec<(Id, Vec<Vec<[f64; 3]>>)>,
    /// Each wall-line edge's wall, in pieces where its part stands on a face that rises through
    /// its roof: each from its foot at its start, round by its top.
    pub walls: Vec<(Id, Vec<Vec<[f64; 3]>>)>,
    /// The roof's highest point over the wall line, above what the part stands on.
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

/// The planes of a part's faces, and the arms they roof.
struct Surface {
    planes: Vec<Plane>,
    /// For a face on a level line: the face below, and the line as a place on it and the
    /// level direction the face rises in. The face is the roof only from its line on, and the
    /// face below only up to it: there they meet, whichever is steeper.
    lines: Vec<Option<(usize, Flat, Flat)>>,
    /// A arm's roof is the lowest of its faces' planes, and the roof over a place the highest
    /// of the roofs of the arms it lies in: arms meet in valleys, a arm's faces in a ridge
    /// or hip.
    arms: Vec<(Arm, Vec<usize>)>,
    /// For each face, the lines that bound where it may be the roof: a place on each, and the
    /// level direction out of that area.
    limits: Vec<Vec<(Flat, Flat)>>,
    eave_height: f64,
    foot: Foot,
}

/// A piece of the roof outline and the arms whose roofs count over it.
struct Zone {
    area: Vec<Flat>,
    arms: Vec<usize>,
}

pub fn of(building: &Building, part: &Part) -> Roof {
    let sides = part.sides(building);
    let (surface, base) = Surface::standing(building, part, &sides);
    let over = |reach: Option<&[f64]>| -> Vec<Vec<Vec<[f64; 3]>>> {
        let zones = surface.zones(&sides, reach);

        (0..part.faces.len())
            .map(|face| surface.face(&zones, face))
            .collect()
    };
    let reach: Vec<f64> = part.wall_line.iter().map(|side| side.overhang).collect();
    let ridge_height = over(None)
        .iter()
        .flatten()
        .flatten()
        .map(|corner| corner[1] - base)
        .reduce(f64::max)
        .unwrap_or(part.eave_height);
    let faces = part.faces.iter().map(|face| face.id);

    Roof {
        faces: faces.zip(over(Some(&reach))).collect(),
        walls: sides
            .iter()
            .map(|&(id, ends)| (id, surface.wall(ends)))
            .collect(),
        ridge_height,
    }
}

/// The level line the roof face `face` of `building` rises from, and its slope: a place on
/// the line, the level direction up the face, one long, and its rise per metre. None for a
/// level face, or where `building` has no such face.
pub fn rising(building: &Building, face: Id) -> Option<(Flat, Flat, f64)> {
    let part = building
        .parts
        .iter()
        .find(|part| part.faces.iter().any(|held| held.id == face))?;
    let face = part.faces.iter().find(|held| held.id == face)?;
    let (origin, up, _) = line(face, part, &part.sides(building), part.faces.len())?;

    Some((origin, up, face.pitch.to_radians().tan()))
}

/// Whether the place `at` lies, seen from above, on the roof face `face` of `building`, to a
/// nanometre.
pub fn covers(building: &Building, face: Id, at: Flat) -> bool {
    let parts = building.parts.iter();
    let roofs = parts.filter(|part| part.faces.iter().any(|held| held.id == face));
    let mut pieces = roofs
        .flat_map(|part| of(building, part).faces)
        .filter(|drawn| drawn.0 == face)
        .flat_map(|drawn| drawn.1);

    pieces.any(|piece| {
        let corners = piece.iter().zip(piece.iter().cycle().skip(1));

        corners
            .map(|(&[ax, _, az], &[bx, _, bz])| ([ax, az], [bx, bz]))
            .all(|(a, b)| cross(a, b, at) <= 1e-9 * (b[0] - a[0]).hypot(b[1] - a[1]))
    })
}

/// The area of the face `face`, drawn as `pieces`, that the wall lines of the parts standing
/// on it take: no module lies there (ADR 35).
pub fn stood_on(building: &Building, face: Id, pieces: &[Vec<[f64; 3]>]) -> f64 {
    let stood = building
        .parts
        .iter()
        .filter(|part| part.standing == Standing::Face(face));
    let walls = stood.flat_map(|part| {
        let corners: Vec<Flat> = part.sides(building).iter().map(|side| side.1[0]).collect();

        cells(&corners)
    });
    let taken = walls.flat_map(|wall| {
        pieces.iter().map(move |piece| {
            let sides = wall.iter().zip(wall.iter().cycle().skip(1));
            let under = sides.fold(piece.clone(), |piece, (&from, &to)| {
                behind(&piece, from, to)
            });

            crate::polygon::area(&under)
        })
    });

    taken.sum()
}

/// The part of the convex `piece` in space that lies, seen from above, on the inner side of
/// the wall from `from` to `to`.
fn behind(piece: &[[f64; 3]], from: Flat, to: Flat) -> Vec<[f64; 3]> {
    let off = |&[x, _, z]: &[f64; 3]| cross(from, to, [x, z]);
    let mut inside = Vec::new();

    for (a, b) in piece.iter().zip(piece.iter().cycle().skip(1)) {
        let (start, end) = (off(a), off(b));

        if start <= 0.0 {
            inside.push(*a);
        }

        if (start <= 0.0) != (end <= 0.0) {
            let share = start / (start - end);
            let between = |a: f64, b: f64| a + share * (b - a);

            inside.push([
                between(a[0], b[0]),
                between(a[1], b[1]),
                between(a[2], b[2]),
            ]);
        }
    }

    inside
}

/// What a part's walls stand on: a level, or the plane of the face it stands on.
#[derive(Clone, Copy)]
enum Foot {
    Level(f64),
    On(Plane),
}

impl Foot {
    fn at(&self, at: Flat) -> f64 {
        match self {
            Self::Level(height) => *height,
            Self::On(plane) => plane.at(at),
        }
    }

    /// What `part` stands on; a part whose face is not found `left` parts down stands on the
    /// ground.
    fn of(building: &Building, part: &Part, left: usize) -> Self {
        let on = |face: Id| {
            let host = building
                .parts
                .iter()
                .find(|host| host.id != part.id && host.faces.iter().any(|held| held.id == face))?;
            let sides = host.sides(building);
            let base = Self::of(building, host, left.checked_sub(1)?).base(&sides);
            let host = lifted(host, base);
            let face = host.faces.iter().find(|held| held.id == face)?;

            Some(Self::On(Plane::of(face, &host, &sides)))
        };

        match part.standing {
            Standing::Ground => Self::Level(0.0),
            Standing::Height(height) => Self::Level(height),
            Standing::Face(face) => on(face).unwrap_or(Self::Level(0.0)),
        }
    }

    /// The height a part over `sides` measures its own from: on a face, the face's at the
    /// wall line's lowest corner, its front edge.
    fn base(&self, sides: &[Side]) -> f64 {
        let corners = sides.iter().map(|&(_, [from, _])| self.at(from));

        corners.reduce(f64::min).unwrap_or_default()
    }
}

/// `part` with its heights measured from the ground, not from `base`.
fn lifted(part: &Part, base: f64) -> Part {
    let mut part = part.clone();

    part.eave_height += base;

    for height in part
        .faces
        .iter_mut()
        .filter_map(|face| face.height.as_mut())
    {
        *height += base;
    }

    part
}

/// The roof's height over `at` above what the part stands on, and the faces whose planes are the roof there to a nanometre:
/// two or more where `at` is on a computed line.
pub fn meeting(building: &Building, part: &Part, at: Flat) -> (f64, Vec<Id>) {
    let (surface, base) = Surface::standing(building, part, &part.sides(building));
    let height = surface.height(at);
    let mut faces: Vec<usize> = surface
        .arms
        .iter()
        .filter(|(arm, _)| arm.holds(at))
        // Of the arms over the place only the highest is the roof.
        .filter(|(_, faces)| {
            let lowest = surface.lowest(faces, at);

            lowest.is_some_and(|(_, lowest)| (lowest - height).abs() <= 1e-9)
        })
        .flat_map(|(_, faces)| faces)
        .copied()
        .filter(|&face| surface.bounds(face).all(|bound| bound(at) <= 0.0))
        .filter(|&face| (surface.plane(face).at(at) - height).abs() <= 1e-9)
        .collect();

    faces.sort_unstable();
    faces.dedup();

    let faces = faces
        .iter()
        .filter_map(|&face| Some(part.faces.get(face)?.id))
        .collect();

    (height - base, faces)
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
    /// The surface of `part` where it stands, and the height it measures its own from.
    fn standing(building: &Building, part: &Part, sides: &[Side]) -> (Self, f64) {
        let foot = Foot::of(building, part, building.parts.len());
        let base = foot.base(sides);

        (Self::of(&lifted(part, base), sides, foot), base)
    }

    fn of(part: &Part, sides: &[Side], foot: Foot) -> Self {
        let arms = roofed(part, sides);

        let lined = |face: &Face| {
            let below = face.level_line.as_ref()?.face;
            let below = part.faces.iter().position(|face| face.id == below)?;
            let (origin, inward, _) = line(face, part, sides, part.faces.len())?;

            Some((below, origin, inward))
        };

        let planes: Vec<Plane> = part
            .faces
            .iter()
            .map(|face| Plane::of(face, part, sides))
            .collect();
        let stacks: Vec<Option<(usize, Flat, Flat)>> = part.faces.iter().map(lined).collect();
        let limits = (0..part.faces.len()).map(|face| {
            let stacked = stacks.iter().enumerate();
            let stacked =
                stacked.filter_map(|(above, line)| parted_at(line.as_ref()?, above, face));

            stacked.chain(twins(part, sides, &planes, face)).collect()
        });

        Self {
            limits: limits.collect(),
            planes,
            lines: stacks,
            arms,
            eave_height: part.eave_height,
            foot,
        }
    }

    fn plane(&self, face: usize) -> Plane {
        let plane = self.planes.get(face).copied();

        plane.unwrap_or_else(|| Plane::level(self.eave_height))
    }

    /// The lowest of `faces` over `at`, of those that may be the roof there.
    fn lowest(&self, faces: &[usize], at: Flat) -> Option<(usize, f64)> {
        faces
            .iter()
            .filter(|&&face| self.bounds(face).all(|bound| bound(at) <= 0.0))
            .map(|&face| (face, self.plane(face).at(at)))
            .min_by(|a, b| a.1.total_cmp(&b.1))
    }

    /// The face the roof is made of over `at`, and its height there.
    fn over(&self, at: Flat) -> Option<(usize, f64)> {
        let over = self.arms.iter().filter(|(arm, _)| arm.holds(at));

        over.filter_map(|(_, faces)| self.lowest(faces, at))
            .max_by(|a, b| a.1.total_cmp(&b.1))
    }

    fn height(&self, at: Flat) -> f64 {
        self.over(at).map_or(self.eave_height, |(_, height)| height)
    }

    /// The pieces of `zones` over which `face` is the roof, raised onto its plane.
    fn face(&self, zones: &[Zone], face: usize) -> Vec<Vec<[f64; 3]>> {
        let plane = self.plane(face);
        let raised = |piece: &Vec<Flat>| {
            let corners = piece.iter().map(|&[x, z]| [x, plane.at([x, z]), z]);

            corners.collect()
        };
        let pieces = zones.iter().flat_map(|zone| self.within(zone, face));
        // A part on a face shows only where it is not under that face.
        let pieces = pieces.map(|piece| match self.foot {
            Foot::On(host) => clip(&piece, |at| host.at(at) - plane.at(at)),
            Foot::Level(_) => piece,
        });
        // Where arms meet, a face's plane touches another arm's roof along a line: no piece.
        let joined = self.arms.len() > 1;

        pieces
            .filter(|piece| piece.len() > 2 && !(joined && area(piece) <= 1e-12))
            .map(|piece| raised(&piece))
            .collect()
    }

    /// The pieces of `zone` where `face` is the roof: the lowest plane of a arm it roofs, and
    /// no lower than any other arm's roof.
    fn within(&self, zone: &Zone, face: usize) -> Vec<Vec<Flat>> {
        let plane = self.plane(face);
        // Negative where `face` lies under `other`.
        let under = |other: usize| move |at: Flat| plane.at(at) - self.plane(other).at(at);
        let over = |other: usize| move |at: Flat| self.plane(other).at(at) - plane.at(at);
        let (with, without): (Vec<_>, Vec<_>) = self
            .roofs(zone)
            .into_iter()
            .partition(|roof| roof.contains(&face));
        // Faces one on the other part at their line, not where one plane is the lower.
        let with: Vec<Vec<usize>> = with
            .iter()
            .map(|roof| {
                let others = roof.iter().copied();

                others
                    .filter(|&other| other != face && !self.stacked(face, other))
                    .collect()
            })
            .collect();
        let bounded = self
            .bounds(face)
            .fold(zone.area.clone(), |piece, bound| clip(&piece, bound));
        let above = without.iter().fold(vec![bounded], |pieces, roof| {
            let above = |piece: &Vec<Flat>| below(piece, roof, over);

            pieces.iter().flat_map(above).collect()
        });
        let lowest = |nth: usize, others: &Vec<usize>| {
            let lowest = |piece: &Vec<Flat>| {
                others
                    .iter()
                    .fold(piece.clone(), |piece, &other| clip(&piece, under(other)))
            };
            // Less what an earlier arm's roof already gave it.
            with.iter().take(nth).fold(
                above.iter().map(lowest).collect(),
                |pieces: Vec<Vec<Flat>>, earlier| {
                    let fresh = |piece: &Vec<Flat>| below(piece, earlier, over);

                    pieces.iter().flat_map(fresh).collect()
                },
            )
        };

        with.iter()
            .enumerate()
            .flat_map(|(nth, others)| lowest(nth, others))
            .collect()
    }

    /// The roofs that count over `zone`, each the faces of a arm; none that holds all the
    /// faces of another, under which it lies everywhere.
    fn roofs(&self, zone: &Zone) -> Vec<Vec<usize>> {
        let roofs = zone.arms.iter().filter_map(|&arm| self.arms.get(arm));
        let roofs: Vec<&Vec<usize>> = roofs.map(|(_, faces)| faces).collect();
        let holds =
            |roof: &Vec<usize>, other: &Vec<usize>| other.iter().all(|face| roof.contains(face));
        let kept = roofs.iter().enumerate().filter(|&(nth, roof)| {
            !roofs.iter().enumerate().any(|(other, lesser)| {
                other != nth && holds(roof, lesser) && (lesser.len() < roof.len() || other < nth)
            })
        });

        kept.map(|(_, roof)| (*roof).clone()).collect()
    }

    /// The roof outline, or without a `reach` the wall line, in convex pieces, each with the
    /// arms it lies in.
    fn zones(&self, sides: &[Side], reach: Option<&[f64]>) -> Vec<Zone> {
        let walls: Vec<[Flat; 2]> = sides.iter().map(|side| side.1).collect();
        let wall_line: Vec<Flat> = walls.iter().map(|&[from, _]| from).collect();

        if self.arms.len() < 2 {
            let outline = reach.map_or(wall_line, |reach| widened(&walls, reach));
            let arms: Vec<usize> = (0..self.arms.len()).collect();
            let zone = |area| Zone {
                area,
                arms: arms.clone(),
            };

            return cells(&outline).into_iter().map(zone).collect();
        }

        let cuts: Vec<(Flat, Flat)> = self
            .arms
            .iter()
            .flat_map(|(arm, _)| arm.cuts.clone())
            .collect();
        let holding = |at: Flat| -> Vec<usize> {
            let arms = self.arms.iter().enumerate();

            arms.filter(|(_, (arm, _))| arm.holds(at))
                .map(|(nth, _)| nth)
                .collect()
        };
        // Inside the walls: each arm's pieces between the cuts, less those of a arm before.
        let inside = self.arms.iter().enumerate().flat_map(|(nth, (arm, _))| {
            let pieces = cells(&arm.corners)
                .into_iter()
                .flat_map(|cell| parted(cell, &cuts));
            let fresh = pieces.filter(move |piece| holding(middle(piece)).first() == Some(&nth));

            fresh.map(|area| Zone {
                arms: holding(middle(&area)),
                area,
            })
        });
        let mut zones: Vec<Zone> = inside.collect();

        for (side, eave) in reach
            .map(|reach| eaves(&walls, &widened(&walls, reach)))
            .unwrap_or_default()
        {
            for area in parted(eave, &cuts) {
                let mut arms: Vec<usize> = beside(&walls, side, &area)
                    .into_iter()
                    .flat_map(&holding)
                    .collect();

                arms.sort_unstable();
                arms.dedup();
                zones.push(Zone { area, arms });
            }
        }

        zones
    }

    /// What bounds the area `face` may be the roof of, each not positive inside it: its own
    /// level line, the line of each face that lies on it, and its side of the middle between
    /// it and a face that shares its plane.
    fn bounds(&self, face: usize) -> impl Iterator<Item = impl Fn(Flat) -> f64> {
        let limits = self.limits.get(face).map_or(&[][..], Vec::as_slice);

        limits.iter().map(|&(origin, [x, z])| {
            move |at: Flat| (at[0] - origin[0]) * x + (at[1] - origin[1]) * z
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
        let host = match &self.foot {
            Foot::On(host) => Some(host),
            Foot::Level(_) => None,
        };
        let pairs = pairs.chain(
            host.into_iter()
                .flat_map(|host| self.planes.iter().map(move |plane| (plane, host))),
        );
        let crossing = |(first, second): (&Plane, &Plane)| {
            let (start, end) = (
                first.at(from) - second.at(from),
                first.at(to) - second.at(to),
            );

            start / (start - end)
        };
        // Where a arm ends on the wall, another's roof may begin.
        let corners = self.arms.iter().flat_map(|(arm, _)| &arm.corners);
        let ended = corners.map(|at| {
            let (x, z) = (to[0] - from[0], to[1] - from[1]);

            ((at[0] - from[0]) * x + (at[1] - from[1]) * z) / (x * x + z * z)
        });
        let mut crossings: Vec<f64> = [0.0, 1.0]
            .into_iter()
            .chain(
                pairs
                    .map(crossing)
                    .chain(ended)
                    .filter(|&t| t > 0.0 && t < 1.0),
            )
            .collect();

        crossings.sort_by(f64::total_cmp);

        crossings
    }

    /// The wall under the roof from `from` to `to`, in the stretches where the roof lies over
    /// what the part stands on: each its foot, then its top back from its end.
    fn wall(&self, [from, to]: [Flat; 2]) -> Vec<Vec<[f64; 3]>> {
        let along = |t: f64| between(from, to, t);
        let crossings = self.crossings(from, to);
        let face = |a: f64, b: f64| self.over(along(f64::midpoint(a, b))).map(|(face, _)| face);
        let open = |a: f64, b: f64| {
            let at = along(f64::midpoint(a, b));

            matches!(self.foot, Foot::Level(_)) || self.height(at) > self.foot.at(at) + 1e-9
        };
        let place = |t: f64, height: f64| {
            let [x, z] = along(t);

            [x, height, z]
        };
        let (foot, top) = (
            |t: f64| place(t, self.foot.at(along(t))),
            |t: f64| place(t, self.height(along(t))),
        );
        let mut walls: Vec<Vec<[f64; 3]>> = Vec::new();
        // Where the stretch being walked began, and its top's corners since.
        let mut run: Option<(f64, Vec<f64>)> = None;

        for (nth, pair) in crossings.windows(2).enumerate() {
            let &[start, end] = pair else { continue };
            let before = nth.checked_sub(1).and_then(|nth| crossings.get(nth));

            if !open(start, end) {
                continue;
            }

            let (begun, mut corners) = run.take().unwrap_or((start, Vec::new()));

            // A crossing is a corner of the wall only where the roof passes from one face to
            // another.
            if before
                .is_some_and(|&before| begun < start && face(before, start) != face(start, end))
            {
                corners.push(start);
            }

            let last = crossings
                .get(nth + 2)
                .is_none_or(|&after| !open(end, after));

            if last {
                let tops = std::iter::once(end)
                    .chain(corners.into_iter().rev())
                    .chain([begun]);

                walls.push(
                    [foot(begun), foot(end)]
                        .into_iter()
                        .chain(tops.map(top))
                        .collect(),
                );
            } else {
                run = Some((begun, corners));
            }
        }

        walls
    }
}

/// The place this share of the way from `from` to `to`.
fn between(from: Flat, to: Flat, share: f64) -> Flat {
    [
        from[0] + share * (to[0] - from[0]),
        from[1] + share * (to[1] - from[1]),
    ]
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

/// The line that parts `face` from the face on it or under it: the face `above` rising from
/// `line` on the face below.
fn parted_at(line: &(usize, Flat, Flat), above: usize, face: usize) -> Option<(Flat, Flat)> {
    let &(below, origin, [x, z]) = line;

    if above == face {
        Some((origin, [-x, -z]))
    } else {
        (below == face).then_some((origin, [x, z]))
    }
}

/// A part's arms, each with the faces that roof it; none without a face.
fn roofed(part: &Part, sides: &[Side]) -> Vec<(Arm, Vec<usize>)> {
    let walls: Vec<[Flat; 2]> = sides.iter().map(|side| side.1).collect();
    let eave = |side: usize| {
        !eave(part, sides, side, true).is_empty() || !eave(part, sides, side, false).is_empty()
    };
    // The faces that roof a arm: those rising from the sides that bound it, the faces
    // lying on them, and every level face.
    let roofing = |arm: &Arm| -> Vec<usize> {
        let bounds = |edge: Id| {
            let side = sides.iter().position(|side| side.0 == edge);

            side.is_some_and(|side| arm.sides.contains(&side))
        };
        let faces = part.faces.iter().enumerate();

        faces
            .filter(|(_, face)| bottom(part, face).is_none_or(bounds))
            .map(|(index, _)| index)
            .collect()
    };
    arms::of(&walls, eave)
        .into_iter()
        .map(|arm| {
            let faces = roofing(&arm);

            (arm, faces)
        })
        .filter(|(_, faces)| !faces.is_empty())
        .collect()
}

/// Where `face` ends against each face that shares its plane, rising from another stretch of
/// one line, as the two stems of a cross do: midway between their base edges.
fn twins(part: &Part, sides: &[Side], planes: &[Plane], face: usize) -> Vec<(Flat, Flat)> {
    let based = |face: usize| {
        let base = part.faces.get(face)?.base_edge?;

        sides.iter().find(|side| side.0 == base).map(|side| side.1)
    };
    let Some(([from, to], plane)) = based(face).zip(planes.get(face)) else {
        return Vec::new();
    };
    let long = (to[0] - from[0]).hypot(to[1] - from[1]);
    let [x, z] = [(to[0] - from[0]) / long, (to[1] - from[1]) / long];
    let along = |at: Flat| (at[0] - from[0]) * x + (at[1] - from[1]) * z;
    let on = |along: f64| [from[0] + along * x, from[1] + along * z];
    let twin = |other: usize| {
        let ([start, end], twin) = based(other).zip(planes.get(other))?;
        let one = [start, end, [start[0] - z, start[1] + x]]
            .iter()
            .all(|&at| (plane.at(at) - twin.at(at)).abs() <= 1e-9);
        let (near, far) = (along(start).min(along(end)), along(start).max(along(end)));

        if other == face || !one {
            None
        } else if near >= long {
            Some((on(f64::midpoint(long, near)), [x, z]))
        } else if far <= 0.0 {
            Some((on(far / 2.0), [-x, -z]))
        } else {
            None
        }
    };

    (0..part.faces.len()).filter_map(twin).collect()
}

/// The edge of its part's wall line under `face`: its base edge, or that of the face at the
/// bottom of the faces it lies on. None for a level face.
fn bottom(part: &Part, face: &Face) -> Option<Id> {
    let mut face = face;

    for _ in 0..part.faces.len() {
        let Some(line) = face.level_line.as_ref() else {
            break;
        };

        face = part.faces.iter().find(|below| below.id == line.face)?;
    }

    face.base_edge
}

/// `piece` cut along every one of `cuts`.
fn parted(piece: Vec<Flat>, cuts: &[(Flat, Flat)]) -> Vec<Vec<Flat>> {
    cuts.iter().fold(vec![piece], |pieces, &(on, [x, z])| {
        let side = move |at: Flat| (at[0] - on[0]) * z - (at[1] - on[1]) * x;
        let halves = pieces
            .iter()
            .flat_map(|piece| [clip(piece, side), clip(piece, move |at| -side(at))]);

        halves.filter(|half| area(half) > 1e-12).collect()
    })
}

/// The area a polygon encloses.
fn area(polygon: &[Flat]) -> f64 {
    let corners = polygon.iter().zip(polygon.iter().cycle().skip(1));

    (corners.map(|(a, b)| a[0] * b[1] - a[1] * b[0]).sum::<f64>() / 2.0).abs()
}

fn middle(polygon: &[Flat]) -> Flat {
    #[expect(clippy::cast_precision_loss, reason = "a polygon's few corners")]
    let count = polygon.len().max(1) as f64;
    let sum = polygon
        .iter()
        .fold([0.0, 0.0], |sum, at| [sum[0] + at[0], sum[1] + at[1]]);

    [sum[0] / count, sum[1] / count]
}

/// The roof outline beyond each side of the wall line: its place, and the piece between the
/// wall and the roof's edge, where the roof reaches past it.
fn eaves(walls: &[[Flat; 2]], outline: &[Flat]) -> Vec<(usize, Vec<Flat>)> {
    let edges = outline.iter().zip(outline.iter().cycle().skip(1));
    let pieces =
        walls
            .iter()
            .zip(edges)
            .enumerate()
            .flat_map(|(side, (&[from, to], (&out, &next)))| {
                cells(&[from, out, next, to])
                    .into_iter()
                    .map(move |cell| (side, cell))
            });

    pieces.filter(|(_, cell)| area(cell) > 1e-12).collect()
}

/// Places just inside the wall line that the piece `area` of the roof beyond side `side`
/// lies beside: under its own side, and round a corner turned inward that it reaches.
fn beside(walls: &[[Flat; 2]], side: usize, area: &[Flat]) -> Vec<Flat> {
    let wall = |nth: usize| walls.get(nth % walls.len().max(1)).copied();
    // A place on a wall this share along it, a hair inside.
    let inside = |[from, to]: [Flat; 2], share: f64| {
        let [x, z] = outward(from, to);

        [
            from[0] + share * (to[0] - from[0]) - 1e-7 * x,
            from[1] + share * (to[1] - from[1]) - 1e-7 * z,
        ]
    };
    let Some([from, to]) = wall(side) else {
        return Vec::new();
    };
    let (run, at) = ([to[0] - from[0], to[1] - from[1]], middle(area));
    let long = run[0].hypot(run[1]);
    let share = ((at[0] - from[0]) * run[0] + (at[1] - from[1]) * run[1]) / long.powi(2);
    let hair = 1e-6 / long;
    let reaches = |corner: Flat| {
        area.iter()
            .any(|at| (at[0] - corner[0]).hypot(at[1] - corner[1]) <= 1e-9)
    };
    let before = wall(side + walls.len() - 1)
        .filter(|&before| reaches(from) && turn(before, [from, to]) > 0.0);
    let after = wall(side + 1).filter(|&after| reaches(to) && turn([from, to], after) > 0.0);

    std::iter::once(inside([from, to], share.clamp(hair, 1.0 - hair)))
        .chain(before.map(|before| {
            inside(
                before,
                1.0 - 1e-6 / (before[1][0] - before[0][0]).hypot(before[1][1] - before[0][1]),
            )
        }))
        .chain(after.map(|after| {
            inside(
                after,
                1e-6 / (after[1][0] - after[0][0]).hypot(after[1][1] - after[0][1]),
            )
        }))
        .collect()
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
pub fn cells(outline: &[Flat]) -> Vec<Vec<Flat>> {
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
