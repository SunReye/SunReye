use serde::Deserialize;

use super::{fixed, shape};
use crate::draft::Draft;
use crate::ground;
use crate::{Id, Refusal};

/// Takes a point out. The two edges it joins become one, the first by direction keeping its
/// id (ADR 30); faces that rose from the two merge, the larger keeping its id.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DeletePoint {
    pub point: Id,
}

impl DeletePoint {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if let Some(shaped) =
            ground::shaped(draft.scene, self.point, |fence| fence.remove(self.point))
        {
            return shaped;
        }

        fixed::unedited(draft.scene, &[self.point])?;

        let building = shape::owner(draft.scene, self.point, |building| {
            building.points.iter().any(|point| point.id == self.point)
        })?;

        let joined = shape::ending(building, &[self.point]);

        shape::remove_point(building, self.point);
        shape::uncrossed(building, &joined)?;
        shape::edited(building)?;
        shape::tidy(draft);

        Ok(())
    }
}
