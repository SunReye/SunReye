use serde::Deserialize;

use super::selection;
use crate::draft::Draft;
use crate::{Code, Id, Refusal};

/// Turns a group of buildings, parts and points about a centre: written into their points.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Rotate {
    pub ids: Vec<Id>,
    /// x and z.
    pub centre: [f64; 2],
    /// Degrees, clockwise seen from above.
    pub angle: f64,
}

impl Rotate {
    #[expect(
        clippy::suboptimal_flops,
        reason = "a fused multiply is a library call in WASM"
    )]
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.centre;

        if !x.is_finite() || !z.is_finite() || !self.angle.is_finite() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let (sin, cos) = turn(self.angle);

        for point in selection::points(draft.scene, &self.ids)? {
            // North, -z, turns to east, +x.
            let (east, south) = (point.x - x, point.z - z);

            point.x = x + (east * cos - south * sin);
            point.z = z + (east * sin + south * cos);
        }

        Ok(())
    }
}

/// The sine and cosine of `angle` degrees. A quarter turn's are whole, so that a building turned
/// square keeps exact coordinates.
#[expect(clippy::float_cmp, reason = "a whole quarter turn or not one")]
fn turn(angle: f64) -> (f64, f64) {
    let quarters = angle.rem_euclid(360.0) / 90.0;

    if quarters == 0.0 {
        (0.0, 1.0)
    } else if quarters == 1.0 {
        (1.0, 0.0)
    } else if quarters == 2.0 {
        (0.0, -1.0)
    } else if quarters == 3.0 {
        (-1.0, 0.0)
    } else {
        angle.to_radians().sin_cos()
    }
}
