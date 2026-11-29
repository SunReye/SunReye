use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::items::lying;
use crate::{Code, Id, Refusal};

/// Turns a group of buildings, parts and points about a centre: written into their points.
///
/// Or turns roof items (ADR 35), each in its own face about its own centre: they turn alone.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Rotate {
    pub ids: Vec<Id>,
    /// x and z.
    pub centre: Flat,
    /// Degrees, clockwise seen from above.
    pub angle: f64,
}

impl Rotate {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.centre;

        if !x.is_finite() || !z.is_finite() || !self.angle.is_finite() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let lain = lying::among(draft.scene, &self.ids);

        if !lain.is_empty() {
            return self.lain(draft, &lain);
        }

        let turned = about(self.centre, self.angle);
        let moved = selection::moved(draft.scene, &self.ids);
        let touching = shape::touching(draft.scene, &moved);

        for corner in selection::fixed(draft.scene, &self.ids)? {
            [corner[0], corner[2]] = turned([corner[0], corner[2]]);
        }

        for point in selection::points(draft.scene, &self.ids)? {
            [point.x, point.z] = turned([point.x, point.z]);
        }

        for centre in selection::centres(draft.scene, &self.ids) {
            *centre = turned(*centre);
        }

        selection::recipes(draft.scene, &self.ids, |recipe| {
            recipe.turn(&turned, self.angle);
        })?;

        shape::untouched(draft.scene, &moved, &touching)
    }

    /// Turns the roof items `lain` in their faces, alone.
    fn lain(&self, draft: &mut Draft<'_>, lain: &[Id]) -> Result<(), Refusal> {
        let others: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| !lain.contains(id))
            .collect();

        selection::known(draft.scene, &others)?;

        if !others.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: others,
            });
        }

        let keeping = draft.keeping();

        lain.iter().try_for_each(|&id| {
            lying::change(draft.scene, id, lying::Change::Turned(self.angle), keeping)
        })
    }
}

/// Where a plan position lands, turned `angle` degrees clockwise seen from above about `centre`.
pub(super) fn about([x, z]: Flat, angle: f64) -> impl Fn(Flat) -> Flat {
    let (sin, cos) = turn(angle);

    move |[at_x, at_z]| {
        // North, -z, turns to east, +x.
        let (east, south) = (at_x - x, at_z - z);

        [
            x + (east * cos - south * sin),
            z + (east * sin + south * cos),
        ]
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
