use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::{self, Flat};
use crate::ground;
use crate::{Code, Id, Refusal};

/// Turns a group of buildings, parts, points and what stands on the ground about a centre:
/// written into their points, corners and centres, and a box's or a hedge's rotation.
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

        let turned = about(self.centre, self.angle);
        let (lying, ids): (Vec<Id>, Vec<Id>) = self
            .ids
            .iter()
            .partition(|id| ground::holds(draft.scene, **id));

        for on in &mut draft.scene.ground {
            if lying.contains(&on.id()) {
                on.turned(&turned, self.angle);
            }
        }

        let moved = selection::moved(draft.scene, &ids);
        let touching = shape::touching(draft.scene, &moved);

        for corner in selection::fixed(draft.scene, &ids)? {
            [corner[0], corner[2]] = turned([corner[0], corner[2]]);
        }

        for point in selection::points(draft.scene, &ids)? {
            [point.x, point.z] = turned([point.x, point.z]);
        }

        for centre in selection::centres(draft.scene, &ids) {
            *centre = turned(*centre);
        }

        selection::recipes(draft.scene, &ids, |recipe| {
            recipe.turn(&turned, self.angle);
        })?;

        shape::untouched(draft.scene, &moved, &touching)
    }
}

/// Where a plan position lands, turned `angle` degrees clockwise seen from above about `centre`.
pub(super) fn about([x, z]: Flat, angle: f64) -> impl Fn(Flat) -> Flat {
    let (sin, cos) = flat::turn(angle);

    move |[at_x, at_z]| {
        // North, -z, turns to east, +x.
        let (east, south) = (at_x - x, at_z - z);

        [
            x + (east * cos - south * sin),
            z + (east * sin + south * cos),
        ]
    }
}
