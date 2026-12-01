use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::lying;
use crate::modules;
use crate::modules::held;
use crate::scene::Scene;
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

        held::alone(draft.scene, &self.ids)?;

        let (modules, others) = modules::spread(draft.scene, &self.ids);

        if !modules.is_empty() {
            return self.modules(draft, &modules, &others);
        }

        let lain = lying::among(draft.scene, &self.ids);

        if lain.is_empty() {
            self.placed(draft)
        } else {
            self.lain(draft, &lain)
        }
    }

    /// Moves what stands on the ground and a fence's points among the ids; answers the others.
    fn grounded(&self, scene: &mut Scene) -> Vec<Id> {
        let (grounded, ids): (Vec<Id>, Vec<Id>) =
            self.ids.iter().partition(|id| ground::holds(scene, **id));
        // A fence's points go alone, as a drawing's do; with their fence, with it.
        let (held, ids): (Vec<Id>, Vec<Id>) = ids
            .iter()
            .partition(|id| ground::holding(scene, **id).is_some());

        for on in &mut scene.ground {
            if grounded.contains(&on.id()) {
                on.moved(self.offset);
            } else if let OnGround::Fence { fence, .. } = on {
                fence.moved(self.offset, Some(&held));
            }
        }

        ids
    }

    /// Moves openings along their walls, or buildings, parts, points and what stands on the
    /// ground by the offset.
    fn placed(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.offset;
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

        let ids = self.grounded(draft.scene);

        ground::outside(draft.scene, &self.ids)?;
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

    /// Moves the modules `laid` (ADR 31), named or of a field named, in their faces' plane:
    /// alone, and up no wall.
    fn modules(&self, draft: &mut Draft<'_>, laid: &[Id], others: &[Id]) -> Result<(), Refusal> {
        selection::known(draft.scene, others)?;

        if !others.is_empty() || self.up != 0.0 {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: if others.is_empty() {
                    laid.to_vec()
                } else {
                    others.to_vec()
                },
            });
        }

        modules::moving::moved(draft.scene, laid, self.offset)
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
