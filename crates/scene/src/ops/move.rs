use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::{Code, Id, Refusal};
use crate::{ground, items};

/// Moves a group of buildings, parts, points and what stands on the ground: the offset is
/// written into their points, corners and centres.
///
/// Or moves openings, each along its own wall as far as the offset goes that way, and `up` it
/// (ADR 35): they move alone, and never to another wall.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Move {
    pub ids: Vec<Id>,
    /// Along x and z.
    pub offset: Flat,
    /// Metres up its wall, for what stands on one; 0 without.
    #[serde(default)]
    pub up: f64,
}

impl Move {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.offset;

        if !(x.is_finite() && z.is_finite() && self.up.is_finite()) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let (stood, others): (Vec<Id>, Vec<Id>) = self
            .ids
            .iter()
            .partition(|id| items::holds(draft.scene, **id));

        // Only what stands on a wall goes up it, and it goes without what stands on the ground.
        if !stood.is_empty() || self.up != 0.0 {
            selection::known(draft.scene, &others)?;

            if !others.is_empty() {
                return Err(Refusal {
                    code: Code::WrongKind,
                    ids: others,
                });
            }

            let keeping = draft.keeping();
            let mut each = stood.iter();

            return each
                .try_for_each(|&id| items::moved(draft.scene, id, self.offset, self.up, keeping));
        }

        let (lying, ids): (Vec<Id>, Vec<Id>) = self
            .ids
            .iter()
            .partition(|id| ground::holds(draft.scene, **id));
        // A fence's points go alone, as a drawing's do; with their fence, with it.
        let (held, ids): (Vec<Id>, Vec<Id>) = ids
            .iter()
            .partition(|id| ground::holding(draft.scene, **id).is_some());

        for on in &mut draft.scene.ground {
            if lying.contains(&on.id()) {
                on.moved(self.offset);
            } else if let OnGround::Fence { fence, .. } = on {
                fence.moved(self.offset, Some(&held));
            }
        }

        let moved = selection::moved(draft.scene, &ids);
        let touching = shape::touching(draft.scene, &moved);
        let overlapping = shape::overlapping(draft.scene, &moved);

        for corner in selection::fixed(draft.scene, &ids)? {
            corner[0] += x;
            corner[2] += z;
        }

        for point in selection::points(draft.scene, &ids)? {
            point.x += x;
            point.z += z;
        }

        for centre in selection::centres(draft.scene, &ids) {
            *centre = [centre[0] + x, centre[1] + z];
        }

        selection::recipes(draft.scene, &ids, |recipe| {
            recipe.turn(|[east, south]| [east + x, south + z], 0.0);
        })?;

        shape::untouched(draft.scene, &moved, &touching)?;
        shape::unlapped(draft.scene, &moved, &overlapping)
    }
}
