use serde::Deserialize;

use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground::{self, OnGround};
use crate::{Code, Id, Refusal};

/// A fence drawn on as a chain (ADR 31): a new last point, joined to the last by a new line.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExtendFence {
    pub fence: Id,
    /// x and z.
    pub to: Flat,
}

impl ExtendFence {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let known = draft.scene.ids().contains(&self.fence);
        let ids = [draft.id(), draft.id()];
        let fence = draft.scene.ground.iter_mut().find_map(|on| match on {
            OnGround::Fence { id, fence } if *id == self.fence => Some(fence),
            OnGround::Obstacle { .. }
            | OnGround::GroundSurface { .. }
            | OnGround::CarPlace { .. }
            | OnGround::Fence { .. } => None,
        });
        let Some(fence) = fence else {
            return Err(Refusal {
                code: if known {
                    Code::WrongKind
                } else {
                    Code::UnknownId
                },
                ids: vec![self.fence],
            });
        };

        fence.extend(self.to, ids);

        ground::shaped(draft.scene, self.fence, |_| Ok(()))
            .unwrap_or_else(|| Err(Refusal::of(Code::UnknownId)))
    }
}
