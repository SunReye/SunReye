//! A rectangle on the ground (ADR 35): a corner, a size along x and one along z before its
//! rotation, in degrees clockwise from +x seen from above. Ground surfaces and car places are
//! laid out by it.

use crate::flat::{Flat, turn};
use crate::items::draw::Drawing;

/// The level direction its x side runs, one long, after `rotation`.
pub fn along(rotation: f64) -> Flat {
    let (sin, cos) = turn(rotation);

    // Clockwise seen from above: +x turns to +z.
    [cos, sin]
}

/// The plan position `run` along its x side and `deep` along its z side from `corner`.
pub fn at(corner: Flat, rotation: f64, [run, deep]: [f64; 2]) -> Flat {
    let [along_x, along_z] = along(rotation);

    [
        corner[0] + along_x * run - along_z * deep,
        corner[1] + along_z * run + along_x * deep,
    ]
}

/// Its corners, counter-clockwise seen from above, from `corner`.
pub fn corners(corner: Flat, rotation: f64, [across, deep]: [f64; 2]) -> [Flat; 4] {
    [[0.0, 0.0], [0.0, deep], [across, deep], [across, 0.0]].map(|run| at(corner, rotation, run))
}

/// Whether a lot from `corner`, turned `rotation`, with `sizes` along its x and z sides, is
/// numbers that make one: a place and a turn that are numbers, and positive sizes.
pub fn sound(corner: Flat, rotation: f64, sizes: [f64; 2]) -> bool {
    let finite = corner.iter().chain(&[rotation]).all(|n| n.is_finite());

    finite && sizes.iter().all(|size| size.is_finite() && *size > 0.0)
}

/// Its rotation turned `angle` degrees further, kept from 0 to under 360.
pub fn turned(rotation: f64, angle: f64) -> f64 {
    // A negative zero is no rotation the engine writes.
    (rotation + angle).rem_euclid(360.0) + 0.0
}

/// How far west and east `corners` reach.
pub fn reach(corners: &[Flat]) -> [f64; 2] {
    corners
        .iter()
        .fold([f64::MAX, f64::MIN], |[west, east], at| {
            [west.min(at[0]), east.max(at[0])]
        })
}

/// A level quad over `corners`, counter-clockwise seen from above, at `height`, facing up.
pub fn level(drawing: &mut Drawing, corners: &[Flat; 4], height: f64) {
    drawing.quad(corners.map(|[x, z]| [x, height, z]));
}
