//! What a pointer's ray strikes (ADR 31): the engine finds it, so the editor keeps no geometry.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::flat::{self, NEAR};
use crate::scene::{Building, Part, Scene};
use crate::{Code, Id, Mesh, Refusal, reading, roof};

/// A ray in the scene: where it starts and the way it runs, x, y, z.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Ray {
    pub origin: [f64; 3],
    /// Any length but none.
    pub direction: [f64; 3],
}

/// The nearest element a ray strikes.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    /// A roof face's id, or a wall's: its wall-line edge's, as its mesh is keyed.
    pub id: Id,
    pub kind: Struck,
    pub building: Id,
    pub part: Id,
    /// The place struck, x, y, z.
    pub at: [f64; 3],
    /// On a wall: where.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wall_spot: Option<WallSpot>,
}

/// What kind of element a ray strikes: only these have a surface.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Struck {
    /// A roof face, a fixed one included.
    Face,
    Wall,
}

/// Where a ray struck a building's wall (GLOSSARY): what is added from the menu goes there.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WallSpot {
    pub part: Id,
    /// The wall-line edge the wall stands over.
    pub wall: Id,
    /// Metres from the edge's start, as a wall item's offset.
    pub along: f64,
    /// Metres above the wall's foot there: above what its part stands on.
    pub height: f64,
}

/// What `ray` strikes first in `scene`, passing through the elements `left_out`.
///
/// # Errors
/// A ray with a number that is not finite, or with no direction.
pub fn struck(scene: &Scene, ray: &Ray, left_out: &BTreeSet<Id>) -> Result<Option<Hit>, Refusal> {
    let mut numbers = ray.origin.iter().chain(&ray.direction);

    if !numbers.all(|number| number.is_finite()) || ray.direction.iter().all(|&along| along == 0.0)
    {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let buildings = scene.buildings.iter();
    let hits = buildings
        .filter(|building| !left_out.contains(&building.id))
        .flat_map(|building| hits(building, ray, left_out));

    // Of hits equally near, the first.
    Ok(hits
        .min_by(|one, other| one.0.total_cmp(&other.0))
        .map(|(_, hit)| hit))
}

/// Each roof face and wall of `building` that `ray` strikes, but those `left_out`, and how far
/// along the ray.
fn hits(building: &Building, ray: &Ray, left_out: &BTreeSet<Id>) -> Vec<(f64, Hit)> {
    let drawn = reading::whole(building);

    drawn
        .meshes
        .iter()
        .filter_map(|(&id, mesh)| {
            let (part, kind) = owner(building, id)?;

            if left_out.contains(&id) || left_out.contains(&part.id) {
                return None;
            }

            let distance = triangles(mesh)
                .filter_map(|triangle| through(ray, triangle))
                .reduce(f64::min)?;
            let ([x, y, z], [along_x, along_y, along_z]) = (ray.origin, ray.direction);
            let at = [
                x + distance * along_x,
                y + distance * along_y,
                z + distance * along_z,
            ];
            let wall_spot = match kind {
                Struck::Wall => spot(building, part, id, at),
                Struck::Face => None,
            };

            Some((
                distance,
                Hit {
                    id,
                    kind,
                    building: building.id,
                    part: part.id,
                    at,
                    wall_spot,
                },
            ))
        })
        .collect()
}

/// A mesh's triangles, as it is drawn.
fn triangles(mesh: &Mesh) -> impl Iterator<Item = [[f64; 3]; 3]> + '_ {
    let corner = |index: u32| -> Option<[f64; 3]> {
        let at = usize::try_from(index).ok()?.checked_mul(3)?;

        match *mesh.positions.get(at..at.checked_add(3)?)? {
            [x, y, z] => Some([x, y, z].map(f64::from)),
            _ => None,
        }
    };

    mesh.indices
        .as_chunks::<3>()
        .0
        .iter()
        .filter_map(move |&[first, second, third]| {
            Some([corner(first)?, corner(second)?, corner(third)?])
        })
}

/// The part whose roof face or wall the mesh `id` is, and which of the two.
fn owner(building: &Building, id: Id) -> Option<(&Part, Struck)> {
    // The last part over an edge, as its wall is the one drawn.
    building.parts.iter().rev().find_map(|part| {
        let faces = part.faces.iter().map(|face| face.id);
        let mut faces = faces.chain(part.fixed_faces.iter().map(|face| face.id));

        if faces.any(|face| face == id) {
            Some((part, Struck::Face))
        } else if part.wall_line.iter().any(|side| side.edge == id) {
            Some((part, Struck::Wall))
        } else {
            None
        }
    })
}

/// The wall spot at `at` on the wall over the edge `wall` of `part`.
fn spot(building: &Building, part: &Part, wall: Id, [x, y, z]: [f64; 3]) -> Option<WallSpot> {
    let [from, to] = building.ends(building.edge(wall)?)?;
    let [along_x, along_z] = flat::unit(from, to);

    Some(WallSpot {
        part: part.id,
        wall,
        along: (x - from[0]) * along_x + (z - from[1]) * along_z,
        height: y - roof::foot(building, part, [x, z]),
    })
}

/// How far along `ray`, in its direction's lengths, it passes through `triangle`, from either
/// side: none where it misses or the triangle lies behind it.
fn through(ray: &Ray, [corner, next, last]: [[f64; 3]; 3]) -> Option<f64> {
    let minus = |p: [f64; 3], q: [f64; 3]| [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    let cross = |p: [f64; 3], q: [f64; 3]| {
        [
            p[1] * q[2] - p[2] * q[1],
            p[2] * q[0] - p[0] * q[2],
            p[0] * q[1] - p[1] * q[0],
        ]
    };
    let dot = |p: [f64; 3], q: [f64; 3]| p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    let (one, other) = (minus(next, corner), minus(last, corner));
    let across = cross(ray.direction, other);
    let determinant = dot(one, across);

    // Along the triangle's plane: it shows no surface to the ray.
    if determinant.abs() <= NEAR * NEAR {
        return None;
    }

    // Where it meets the plane, as shares of the two sides from the first corner.
    let from = minus(ray.origin, corner);
    let by_one = dot(from, across) / determinant;
    let up = cross(from, one);
    let by_other = dot(ray.direction, up) / determinant;
    let distance = dot(other, up) / determinant;

    (by_one >= 0.0 && by_other >= 0.0 && by_one + by_other <= 1.0 && distance > 0.0)
        .then_some(distance)
}
