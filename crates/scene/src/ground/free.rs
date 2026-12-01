//! The free ground nearest a point (ADR 35, #953): where a thing added from a list under the
//! screen's middle stands, clear of every building, and of what stands on the ground for what
//! stands, of what lies flat for what lies flat. Judged from above by what each is drawn with,
//! so a roof's overhang, an L's inner corner and a fence's inside count as they look. No refusal
//! comes of it: the ground spot and Move stay free.

use super::OnGround;
use crate::flat::{Flat, NEAR, length};
use crate::scene::Scene;
use crate::{Mesh, reading};

/// Metres a new thing stands from what is round it, and the steps its place is looked for in.
const APART: f64 = 0.2;
const STEP: f64 = 0.1;

/// How near two meshes' corners count as touching: meshes are drawn in single precision.
const TOUCH: f64 = 1e-5;

/// A box seen from above: its least and its most x and z.
type Bounds = [Flat; 2];

/// The middle nearest `near` where `on`, laid with its middle at `near`, stands clear: `near`
/// itself where it is. Looked for 10 cm apart, ring by ring, nearest first.
pub fn nearest(scene: &Scene, on: &OnGround, near: Flat) -> Flat {
    let Some([low, high]) = bounds(&[on.drawn()]) else {
        return near;
    };
    let reach = [
        [low[0] - near[0] - APART, low[1] - near[1] - APART],
        [high[0] - near[0] + APART, high[1] - near[1] + APART],
    ];
    let meshes: Vec<Mesh> = scene
        .buildings
        .iter()
        .flat_map(|building| reading::whole(building, scene).meshes.into_values())
        .chain(
            scene
                .ground
                .iter()
                .filter(|other| flat(other) == flat(on))
                .map(OnGround::drawn),
        )
        .collect();
    let triangles: Vec<[Flat; 3]> = meshes.iter().flat_map(triangles).collect();
    let Some(all) = bounds(&meshes) else {
        return near;
    };
    let clear = |at: Flat| {
        let placed = moved(reach, at);

        !overlap(placed, all) || !triangles.iter().any(|&triangle| crosses(placed, triangle))
    };

    found(near, rings(near, all, reach), clear)
}

/// Whether `on` lies flat on the ground: what stands is put on it, never kept off it, and it is
/// kept off only what lies flat too.
const fn flat(on: &OnGround) -> bool {
    match on {
        OnGround::GroundSurface { .. } | OnGround::CarPlace { .. } => true,
        OnGround::Obstacle { .. }
        | OnGround::Fence { .. }
        | OnGround::Equipment(_)
        | OnGround::RackField { .. } => false,
    }
}

/// How many rings reach from `near` past `all`, `reach` round each place, and one more: every
/// place further out is clear.
fn rings(near: Flat, all: Bounds, reach: Bounds) -> i32 {
    let corners = [
        all[0],
        [all[0][0], all[1][1]],
        all[1],
        [all[1][0], all[0][1]],
    ];
    let far = corners
        .map(|corner| length(near, corner))
        .into_iter()
        .fold(0.0, f64::max);
    let wide = reach
        .iter()
        .flatten()
        .map(|value| value.abs())
        .fold(0.0, f64::max);

    #[expect(
        clippy::cast_possible_truncation,
        reason = "a plot's reach in steps is a few thousand"
    )]
    let rings = ((far + wide) / STEP).ceil() as i32;

    rings + 1
}

/// The place nearest `near` that `clear` takes, ring by ring: a ring's places lie at least its
/// number of steps away, so the search ends once the best found is nearer than that.
fn found(near: Flat, rings: i32, clear: impl Fn(Flat) -> bool) -> Flat {
    let mut best: Option<(f64, Flat)> = None;

    for ring in 0..=rings {
        if best.is_some_and(|(distance, _)| distance <= f64::from(ring) * STEP + NEAR) {
            break;
        }

        for (across, up) in ring_of(ring) {
            let at = [
                f64::from(across).mul_add(STEP, near[0]),
                f64::from(up).mul_add(STEP, near[1]),
            ];
            let distance = length(near, at);
            let nearer = best.is_none_or(|(best, _)| distance < best - NEAR);

            if nearer && clear(at) {
                best = Some((distance, at));
            }
        }
    }

    best.map_or(near, |(_, at)| at)
}

/// The steps across and up on ring `ring` round the middle, in a fixed order.
fn ring_of(ring: i32) -> impl Iterator<Item = (i32, i32)> {
    (-ring..=ring)
        .flat_map(move |up| (-ring..=ring).map(move |across| (across, up)))
        .filter(move |&(across, up)| across.abs().max(up.abs()) == ring)
}

/// `reach` round `at`.
fn moved([low, high]: Bounds, at: Flat) -> Bounds {
    [
        [low[0] + at[0], low[1] + at[1]],
        [high[0] + at[0], high[1] + at[1]],
    ]
}

/// The box round every corner of `meshes`, seen from above; none without a corner.
fn bounds(meshes: &[Mesh]) -> Option<Bounds> {
    let corners = meshes.iter().flat_map(|mesh| {
        mesh.positions
            .as_chunks::<3>()
            .0
            .iter()
            .map(|&[x, _, z]| [f64::from(x), f64::from(z)])
    });

    corners.fold(None, |bounds: Option<Bounds>, [x, z]| {
        let [low, high] = bounds.unwrap_or([[x, z], [x, z]]);

        Some([
            [low[0].min(x), low[1].min(z)],
            [high[0].max(x), high[1].max(z)],
        ])
    })
}

/// Each triangle of `mesh`, seen from above: a wall's is a line.
fn triangles(mesh: &Mesh) -> impl Iterator<Item = [Flat; 3]> + '_ {
    let corner = |index: u32| {
        let at = usize::try_from(index).ok()? * 3;

        Some([
            f64::from(*mesh.positions.get(at)?),
            f64::from(*mesh.positions.get(at + 2)?),
        ])
    };

    mesh.indices
        .as_chunks::<3>()
        .0
        .iter()
        .filter_map(move |&[a, b, c]| Some([corner(a)?, corner(b)?, corner(c)?]))
}

/// Whether two boxes share ground; touching they do not.
fn overlap([a_low, a_high]: Bounds, [b_low, b_high]: Bounds) -> bool {
    let across = a_low[0] < b_high[0] - TOUCH && b_low[0] < a_high[0] - TOUCH;

    across && a_low[1] < b_high[1] - TOUCH && b_low[1] < a_high[1] - TOUCH
}

/// Whether `triangle` shares ground with `bounds`, by separating axes: the box's own and each
/// edge's normal. Touching it does not.
fn crosses(bounds: Bounds, triangle: [Flat; 3]) -> bool {
    let around = triangle
        .iter()
        .fold([triangle[0], triangle[0]], |[low, high], &[x, z]| {
            [
                [low[0].min(x), low[1].min(z)],
                [high[0].max(x), high[1].max(z)],
            ]
        });

    if !overlap(bounds, around) {
        return false;
    }

    let [low, high] = bounds;
    let corners = [low, [low[0], high[1]], high, [high[0], low[1]]];
    let [a, b, c] = triangle;

    [(a, b), (b, c), (c, a)].into_iter().all(|(from, to)| {
        let normal = [from[1] - to[1], to[0] - from[0]];

        // A corner on a corner tells no side.
        if normal[0].hypot(normal[1]) < NEAR {
            return true;
        }

        let along = |[x, z]: Flat| normal[0].mul_add(x, normal[1] * z);
        let spread = |points: &[Flat]| {
            points.iter().map(|&point| along(point)).fold(
                (f64::INFINITY, f64::NEG_INFINITY),
                |(least, most), value| (least.min(value), most.max(value)),
            )
        };
        let (box_least, box_most) = spread(&corners);
        let (least, most) = spread(&triangle);
        let scale = normal[0].hypot(normal[1]) * TOUCH;

        box_least < most - scale && least < box_most - scale
    })
}
