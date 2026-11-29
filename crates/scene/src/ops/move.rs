use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::items::{self, lying};
use crate::{Code, Id, Refusal};

/// Moves a group of buildings, parts and points: the offset is written into their points.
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

        let lain = lying::among(draft.scene, &self.ids);

        if !lain.is_empty() {
            return self.lain(draft, &lain);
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

        let moved = selection::moved(draft.scene, &self.ids);
        let touching = shape::touching(draft.scene, &moved);
        let overlapping = shape::overlapping(draft.scene, &moved);

        for corner in selection::fixed(draft.scene, &self.ids)? {
            corner[0] += x;
            corner[2] += z;
        }

        for point in selection::points(draft.scene, &self.ids)? {
            point.x += x;
            point.z += z;
        }

        for centre in selection::centres(draft.scene, &self.ids) {
            *centre = [centre[0] + x, centre[1] + z];
        }

        selection::recipes(draft.scene, &self.ids, |recipe| {
            recipe.turn(|[east, south]| [east + x, south + z], 0.0);
        })?;

        shape::untouched(draft.scene, &moved, &touching)?;
        shape::unlapped(draft.scene, &moved, &overlapping)
    }

    /// Moves the roof items `lain` (ADR 35), each in its own face: alone, and up no wall.
    fn lain(&self, draft: &mut Draft<'_>, lain: &[Id]) -> Result<(), Refusal> {
        let others: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| !lain.contains(id))
            .collect();

        selection::known(draft.scene, &others)?;

        if !others.is_empty() || self.up != 0.0 {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: if others.is_empty() {
                    lain.to_vec()
                } else {
                    others
                },
            });
        }

        let keeping = draft.keeping();

        lain.iter().try_for_each(|&id| {
            lying::change(draft.scene, id, lying::Change::Moved(self.offset), keeping)
        })
    }
}
