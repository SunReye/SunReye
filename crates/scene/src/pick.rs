//! What a pointer's ray strikes (ADR 31): the engine finds it, so the editor keeps no geometry.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use parry3d_f64::math::Vector;
use parry3d_f64::partitioning::TraversalAction;
use parry3d_f64::query::Ray as Cast;

use crate::devices::{self, Kind};
use crate::flat::{self, NEAR};
use crate::kept::{Kept, Surfaces};
use crate::modules::{Side, held, railing};
use crate::scene::{Building, Part, Scene};
use crate::{Code, Id, Refusal, ac_circuits, roof};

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
    /// A roof face's id, an opening's, or a wall's: its wall-line edge's, as its mesh is keyed.
    pub id: Id,
    pub kind: Struck,
    pub building: Id,
    pub part: Id,
    /// The place struck, x, y, z.
    pub at: [f64; 3],
    /// On a wall: where.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wall_spot: Option<WallSpot>,
    /// On a module: its field.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<Id>,
    /// On a balcony: the side of its railing struck, where it struck one: what a click on a
    /// railing picks in the Module filter (ADR 35).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
    /// On a module: its optimizer, where it has one (ADR 34), drawn as a marker on it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub optimizer: Option<Id>,
    /// On a module: its micro-inverter, where it has one (ADR 34), drawn as a marker on it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub micro_inverter: Option<Id>,
    /// On a module under a micro-inverter: the AC circuit that is wired into, where it is.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ac_circuit: Option<Id>,
}

/// What kind of element a ray strikes: only these have a surface.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Struck {
    /// A roof face, a fixed one included.
    Face,
    Wall,
    /// A window or a door, drawn in front of its wall.
    Opening,
    /// A roof item of a kind, drawn on its face: a roof chimney or a roof window.
    RoofItem,
    /// Existing PV, drawn on its face: picked, read and deleted only.
    ExistingPv,
    /// A balcony, out from its wall.
    Balcony,
    /// A box, a cylinder, a tree or a hedge: its building and part are its own id, as for all
    /// on the ground.
    Obstacle,
    GroundSurface,
    CarPlace,
    Fence,
    /// A rack field on the ground (#990): its footprint, as a ground surface's; its modules are
    /// struck as modules.
    GroundRackField,
    /// A module, drawn on its face; its part its face's.
    Module,
    /// An equipment object of a kind, out from its wall (ADR 34).
    Inverter,
    Battery,
    Meter,
    Wallbox,
    /// The grid connection, on the ground (#983).
    Grid,
}

/// Where a ray struck a building's wall (GLOSSARY): what is added from the menu goes there.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WallSpot {
    pub part: Id,
    /// The wall-line edge the wall stands over.
    pub wall: Id,
    /// Metres from the edge's start, as a wall item's offset.
    pub along: f64,
    /// Metres above the wall's foot there: above what its part stands on.
    pub height: f64,
}

/// What `ray` strikes first in `scene`, drawn as `kept`, passing through the elements `left_out`.
///
/// # Errors
/// A ray with a number that is not finite, or with no direction.
pub fn struck(
    scene: &Scene,
    kept: &Kept,
    ray: &Ray,
    left_out: &BTreeSet<Id>,
) -> Result<Option<Hit>, Refusal> {
    let mut numbers = ray.origin.iter().chain(&ray.direction);

    if !numbers.all(|number| number.is_finite()) || ray.direction.iter().all(|&along| along == 0.0)
    {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let cast = Cast::new(
        Vector::from_array(ray.origin),
        Vector::from_array(ray.direction),
    );
    let mut nearest: Option<(f64, Hit)> = None;

    for building in &scene.buildings {
        let surfaces = kept
            .drawn(building.id)
            .and_then(|drawn| drawn.surfaces.as_ref());
        let Some(surfaces) = surfaces.filter(|_| !left_out.contains(&building.id)) else {
            continue;
        };
        let best = nearest.as_ref().map_or(f64::MAX, |(distance, _)| *distance);

        // Of hits equally near, the first building's.
        if let Some((distance, owner)) = first(surfaces, (ray, &cast), best, left_out) {
            let hit = described(scene, building, hit(building, ray, distance, owner));
            nearest = Some((distance, hit));
        }
    }

    for on in &scene.ground {
        let id = on.id();
        let surfaces = kept.drawn(id).and_then(|drawn| drawn.surfaces.as_ref());
        let Some(surfaces) = surfaces.filter(|_| !left_out.contains(&id)) else {
            continue;
        };
        // Of hits equally near on the ground, the later's: it is drawn over the earlier.
        let best = nearest
            .as_ref()
            .map_or(f64::MAX, |(distance, _)| distance.next_up());

        // A rack field's modules are struck as modules, by their own ids.
        if let Some((distance, (owner, _, kind))) = first(surfaces, (ray, &cast), best, left_out) {
            let hit = grounded((id, owner, kind), ray, distance);

            nearest = Some((distance, marked(scene, hit)));
        }
    }

    Ok(nearest.map(|(_, hit)| hit))
}

/// `hit` with what it names beside its element: a module's field and devices, a balcony's
/// railing side.
fn described(scene: &Scene, building: &Building, mut hit: Hit) -> Hit {
    hit.side = (hit.kind == Struck::Balcony)
        .then(|| railing::struck(building, (hit.part, hit.id), hit.at))
        .flatten();
    marked(scene, hit)
}

/// `hit`, where it is on a module, with its field and its devices.
fn marked(scene: &Scene, mut hit: Hit) -> Hit {
    hit.field = (hit.kind == Struck::Module)
        .then(|| held::find(scene, hit.id))
        .flatten()
        .map(|module| module.holding.holder.id());
    hit.optimizer = devices::of(scene, Kind::Optimizer, hit.id)
        .filter(|_| hit.kind == Struck::Module)
        .map(|optimizer| optimizer.id);
    hit.micro_inverter = devices::of(scene, Kind::MicroInverter, hit.id)
        .filter(|_| hit.kind == Struck::Module)
        .map(|micro| micro.id);
    hit.ac_circuit = hit
        .micro_inverter
        .and_then(|micro| ac_circuits::of(scene, micro));

    hit
}

/// The hit on `owner`, of what stands on the ground as `id`, `distance` along `ray`: its building
/// and part are the ground item's own.
fn grounded((id, owner, kind): (Id, Id, Struck), ray: &Ray, distance: f64) -> Hit {
    let ([x, y, z], [along_x, along_y, along_z]) = (ray.origin, ray.direction);

    Hit {
        id: owner,
        kind,
        building: id,
        part: id,
        at: [
            x + distance * along_x,
            y + distance * along_y,
            z + distance * along_z,
        ],
        wall_spot: None,
        field: None,
        side: None,
        optimizer: None,
        micro_inverter: None,
        ac_circuit: None,
    }
}

/// The roof face or wall of `surfaces` that `ray` strikes first, nearer than `limit`, but those
/// `left_out` and those of a part left out; of those equally near, the lowest id, and how far.
fn first(
    surfaces: &Surfaces,
    (ray, cast): (&Ray, &Cast),
    limit: f64,
    left_out: &BTreeSet<Id>,
) -> Option<(f64, (Id, Id, Struck))> {
    let mut found: Option<(f64, (Id, Id, Struck))> = None;

    surfaces.mesh.bvh().traverse(|node| {
        let best = found.map_or(limit, |(distance, _)| distance);

        let entered = node.cast_ray(cast, f64::MAX);

        // A box missed answers the largest number. Not parry's own best-first cast: it passes by
        // a box entered as far as the best hit, which may hold a hit equally near.
        if entered >= f64::MAX || entered > best + NEAR {
            return TraversalAction::Prune;
        }

        let owner = node.leaf_data().and_then(|triangle| {
            let owner = *surfaces.owners.get(usize::try_from(triangle).ok()?)?;
            let corners = surfaces.mesh.triangle(triangle);

            Some((
                owner,
                [corners.a, corners.b, corners.c].map(|at| at.to_array()),
            ))
        });
        let struck =
            owner.filter(|((id, part, _), _)| !left_out.contains(id) && !left_out.contains(part));

        if let Some((owner, distance)) =
            struck.and_then(|(owner, corners)| Some((owner, through(ray, corners)?)))
        {
            let nearer = found.map_or(distance < limit, |(best, (id, ..))| {
                distance.total_cmp(&best).then(owner.0.cmp(&id)).is_lt()
            });

            if nearer {
                found = Some((distance, owner));
            }
        }

        TraversalAction::Continue
    });

    found
}

/// The hit on the roof face or wall `id` of `part` in `building`, `distance` along `ray`.
fn hit(building: &Building, ray: &Ray, distance: f64, (id, part, kind): (Id, Id, Struck)) -> Hit {
    let ([x, y, z], [along_x, along_y, along_z]) = (ray.origin, ray.direction);
    let at = [
        x + distance * along_x,
        y + distance * along_y,
        z + distance * along_z,
    ];
    let wall_spot = match kind {
        Struck::Wall => building
            .parts
            .iter()
            .find(|own| own.id == part)
            .and_then(|own| spot(building, own, id, at)),
        Struck::Face
        | Struck::Opening
        | Struck::RoofItem
        | Struck::ExistingPv
        | Struck::Balcony
        | Struck::Inverter
        | Struck::Battery
        | Struck::Meter
        | Struck::Wallbox
        | Struck::Grid
        | Struck::Obstacle
        | Struck::GroundSurface
        | Struck::CarPlace
        | Struck::Fence
        | Struck::GroundRackField
        | Struck::Module => None,
    };
    Hit {
        id,
        kind,
        building: building.id,
        part,
        at,
        wall_spot,
        field: None,
        side: None,
        optimizer: None,
        micro_inverter: None,
        ac_circuit: None,
    }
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

#[cfg(test)]
thread_local! {
    static TESTED: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

/// How many triangles this thread has tested a ray against.
#[cfg(test)]
pub fn tested() -> usize {
    TESTED.with(std::cell::Cell::get)
}

/// How far along `ray`, in its direction's lengths, it passes through `triangle`, from either
/// side: none where it misses or the triangle lies behind it.
fn through(ray: &Ray, [corner, next, last]: [[f64; 3]; 3]) -> Option<f64> {
    #[cfg(test)]
    TESTED.with(|tested| tested.set(tested.get() + 1));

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
