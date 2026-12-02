//! The scene's silhouette seen from one place (ADR 37, #1002): at every node of the shading
//! table's sky grid, how much of a module, or of a point on a face, the casters shade, for the
//! sun path diagram. It is what the table holds of a module, read for one place without the table.

use crate::perez::cos_incidence;
use crate::shade::{Casters, WHOLE};
use crate::shading::{AZIMUTHS, ELEVATIONS, sun_at};
use crate::{ModuleType, Occluder, Place, Plane, Point};

/// What a node answers where the sun stands behind the place's plane: nothing shades it, and it
/// takes no beam.
pub const BEHIND: u8 = u8::MAX;

/// Where the silhouette is seen from.
#[derive(Debug, Clone, Copy)]
pub enum Seat<'a> {
    /// A placed module.
    Module {
        kind: &'a ModuleType,
        plane: Plane,
        place: Place,
    },
    /// A point on a plane, lifted off it as a module lies.
    Point { plane: Plane, point: Point },
}

/// The silhouette under `occluders`, node by node in the grid's order.
///
/// A node is 0 where the sun is free, up to 100 for the share of a module in shade, `BEHIND` where
/// the sun stands behind the plane.
#[must_use]
pub fn silhouette(occluders: &[Occluder], seat: Seat) -> Vec<u8> {
    let plane = match seat {
        Seat::Module { plane, .. } | Seat::Point { plane, .. } => plane,
    };
    (0..ELEVATIONS * AZIMUTHS)
        .map(|node| {
            let sun = sun_at(node);
            if cos_incidence(plane, sun) <= 0.0 {
                return BEHIND;
            }
            let casters = Casters::under(sun, occluders);
            match seat {
                Seat::Point { point, .. } => 100 * u8::from(casters.block(point)),
                Seat::Module { kind, place, .. } => share(&casters, kind, plane, place),
            }
        })
        .collect()
}

/// How much of the module lies in shade, in per cent of its substrings' samples.
fn share(casters: &Casters, kind: &ModuleType, plane: Plane, at: Place) -> u8 {
    let parts = kind.bypass_diodes.max(1);
    let mut covered = vec![0; usize::from(parts)];
    casters.cover(kind, plane, at, &mut covered);
    let shaded: u32 = covered.iter().map(|&c| u32::from(c)).sum();
    let whole = u32::from(WHOLE) * u32::from(parts);
    u8::try_from((100 * shaded + whole / 2) / whole).unwrap_or(100)
}
