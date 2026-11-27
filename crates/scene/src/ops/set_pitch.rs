use serde::Deserialize;

use super::fixed;
use super::shape;
use crate::draft::Draft;
use crate::{Code, Id, Refusal};

/// A typed pitch: the face keeps its base edge, or its level line, and the ridge moves.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetPitch {
    pub face: Id,
    /// Degrees, above level and under upright.
    pub pitch: f64,
}

impl SetPitch {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let refused = |code| Refusal {
            code,
            ids: vec![self.face],
        };

        if !(self.pitch > 0.0 && self.pitch < 90.0) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        fixed::unedited(draft.scene, &[self.face])?;

        for building in &mut draft.scene.buildings {
            let mut faces = building.parts.iter_mut().flat_map(|part| &mut part.faces);

            let Some(face) = faces.find(|face| face.id == self.face) else {
                continue;
            };

            if face.base_edge.is_none() && face.level_line.is_none() {
                return Err(refused(Code::NoBaseEdge));
            }

            face.pitch = self.pitch;
            // The recipe's top no longer tells this roof.
            shape::by_hand(building);

            return Ok(());
        }

        Err(refused(Code::UnknownId))
    }
}
