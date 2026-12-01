//! A part's roof, worked out from its faces' planes (ADR 30): the roof outline, each face's
//! area of it, the walls' tops and the ridge height. Nothing here is stored.

mod frame;
mod plane;
mod surface;

pub use frame::{Frame, overlaps};

use plane::line;
use surface::Surface;

use std::collections::BTreeMap;

use crate::Id;
use crate::flat::{Flat, NEAR, cells, cross, length, outward};
use crate::scene::{Building, Face, Part, Standing};

/// The roofs of the parts a reader looks at, each worked out once.
#[derive(Default)]
pub struct Roofs(BTreeMap<Id, Roof>);

impl Roofs {
    /// The roof of `part` of `building`.
    pub fn of(&mut self, building: &Building, part: &Part) -> &Roof {
        self.0.entry(part.id).or_insert_with(|| of(building, part))
    }
}

pub struct Roof {
    /// Each face's convex pieces: corners x, y, z, counter-clockwise seen from above.
    pub faces: Vec<(Id, Vec<Vec<[f64; 3]>>)>,
    /// Each wall-line edge's wall, in pieces where its part stands on a face that rises through
    /// its roof: each from its foot at its start, round by its top.
    pub walls: Vec<(Id, Vec<Vec<[f64; 3]>>)>,
    /// The roof's highest point over the wall line, above what the part stands on.
    pub ridge_height: f64,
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
            .all(|(a, b)| cross(a, b, at) <= NEAR * length(a, b))
    })
}

/// Whether a wall line round `walls` lies wholly on the roof face `face` of `building`, seen from
/// above: each corner and the middle of each side, as a dormer must (ADR 35).
pub fn bears(building: &Building, face: Id, walls: &[Flat]) -> bool {
    let sides = walls.iter().zip(walls.iter().cycle().skip(1));

    sides.into_iter().all(|(&from, &to)| {
        let between = [f64::midpoint(from[0], to[0]), f64::midpoint(from[1], to[1])];

        covers(building, face, from) && covers(building, face, between)
    })
}

/// The area of the face `face`, drawn as `pieces`, that the wall lines of the parts standing
/// on it take: no module lies there (ADR 35).
pub fn stood_on(building: &Building, face: Id, pieces: &[Vec<[f64; 3]>]) -> f64 {
    let stood = building
        .parts
        .iter()
        .filter(|part| part.standing == Standing::Face(face));
    let walls = stood.flat_map(|part| cells(&part.corners(building)));
    // What no wall stands on: each wall's cell taken out of what the walls before it left, so
    // ground two parts share is taken once.
    let free = walls.fold(pieces.to_vec(), |pieces, wall| {
        pieces
            .iter()
            .flat_map(|piece| beside(piece, &wall))
            .collect()
    });
    let area = |pieces: &[Vec<[f64; 3]>]| -> f64 {
        pieces.iter().map(|piece| crate::polygon::area(piece)).sum()
    };

    area(pieces) - area(&free)
}

/// The convex `piece` in space less what lies, seen from above, in the convex `wall`: for each
/// of the wall's sides, what is inside those before it and outside it.
fn beside(piece: &[[f64; 3]], wall: &[Flat]) -> Vec<Vec<[f64; 3]>> {
    let sides: Vec<(Flat, Flat)> = wall
        .iter()
        .copied()
        .zip(wall.iter().copied().cycle().skip(1))
        .collect();
    let outside = sides.iter().enumerate().map(|(nth, &(from, to))| {
        let within = sides
            .iter()
            .take(nth)
            .fold(piece.to_vec(), |piece, &(from, to)| {
                behind(&piece, from, to)
            });

        behind(&within, to, from)
    });

    outside.filter(|piece| piece.len() > 2).collect()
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

            lowest.is_some_and(|(_, lowest)| (lowest - height).abs() <= NEAR)
        })
        .flat_map(|(_, faces)| faces)
        .copied()
        .filter(|&face| surface.bounds(face).all(|bound| bound(at) <= 0.0))
        .filter(|&face| (surface.plane(face).at(at) - height).abs() <= NEAR)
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

/// Whether `face` rises from a line the roof can work out: a base edge of its part's wall line
/// under it, however many faces down.
pub fn pitched(building: &Building, part: &Part, face: &Face) -> bool {
    line(face, part, &part.sides(building), part.faces.len()).is_some()
}

/// The height, above the ground, of what `part` stands on under `at`: its walls' foot there.
pub fn foot(building: &Building, part: &Part, at: Flat) -> f64 {
    plane::Foot::of(building, part, building.parts.len()).at(at)
}

/// The height of `building`'s highest point: its roof faces' corners, its fixed faces' and its
/// walls' tops.
pub fn highest(building: &Building) -> f64 {
    let heights = building.parts.iter().flat_map(|part| {
        let roof = of(building, part);
        let faces = roof.faces.into_iter().flat_map(|(_, pieces)| pieces);
        let walls = roof.walls.into_iter().flat_map(|(_, pieces)| pieces);
        let fixed = part.fixed_faces.iter().flat_map(|face| &face.polygon);
        let fixed: Vec<[f64; 3]> = fixed.copied().collect();

        faces
            .chain(walls)
            .flatten()
            .chain(fixed)
            .map(|corner| corner[1])
            .collect::<Vec<_>>()
    });

    heights.fold(0.0, f64::max)
}
