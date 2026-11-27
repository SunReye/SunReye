use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::{Code, Id, Refusal};

/// Moves a group of buildings, parts and points: the offset is written into their points.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Move {
    pub ids: Vec<Id>,
    /// Along x and z.
    pub offset: Flat,
}

impl Move {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.offset;

        if !x.is_finite() || !z.is_finite() {
            return Err(Refusal::of(Code::InvalidNumber));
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
}
