//! A face's plane, and what a part stands on.

use crate::Id;
use crate::flat::{Flat, outward};
use crate::scene::{Building, Face, Part, Standing};

pub type Side = (Id, [Flat; 2]);

/// A face's plane: `height` at `origin`, rising by `slope` per metre along x and z.
#[derive(Clone, Copy)]
pub struct Plane {
    origin: Flat,
    slope: Flat,
    height: f64,
}

/// What a part's walls stand on: a level, or the plane of the face it stands on.
#[derive(Clone, Copy)]
pub enum Foot {
    Level(f64),
    On(Plane),
}

impl Foot {
    pub fn at(&self, at: Flat) -> f64 {
        match self {
            Self::Level(height) => *height,
            Self::On(plane) => plane.at(at),
        }
    }

    /// What `part` stands on; a part whose face is not found `left` parts down stands on the
    /// ground.
    pub fn of(building: &Building, part: &Part, left: usize) -> Self {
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
    pub fn base(&self, sides: &[Side]) -> f64 {
        let corners = sides.iter().map(|&(_, [from, _])| self.at(from));

        corners.reduce(f64::min).unwrap_or_default()
    }
}

/// `part` with its heights measured from the ground, not from `base`.
pub fn lifted(part: &Part, base: f64) -> Part {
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

impl Plane {
    pub fn at(&self, [x, z]: Flat) -> f64 {
        self.height + self.slope[0] * (x - self.origin[0]) + self.slope[1] * (z - self.origin[1])
    }

    pub const fn level(height: f64) -> Self {
        Self {
            origin: [0.0, 0.0],
            slope: [0.0, 0.0],
            height,
        }
    }

    pub fn of(face: &Face, part: &Part, sides: &[Side]) -> Self {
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
pub fn line(face: &Face, part: &Part, sides: &[Side], left: usize) -> Option<(Flat, Flat, f64)> {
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
