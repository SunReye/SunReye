use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::scene::Item;
use crate::{Code, Id, Refusal};

/// A new roof item (ADR 30): only its place, no rule of its kind. It keeps a recipe.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddRoofItem {
    pub part: Id,
    /// A roof face of the part, or a fixed one.
    pub face: Id,
    /// x and z; its height is its face's there.
    pub centre: Flat,
}

impl AddRoofItem {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let id = draft.id();
        let known = draft.scene.ids().contains(&self.face);
        let building = shape::owner(draft.scene, self.part, |building| {
            building.parts.iter().any(|part| part.id == self.part)
        })?;
        let mut roofs = building.parts.iter().filter(|part| part.id == self.part);

        if !roofs.any(|part| part.roofed(self.face)) {
            return Err(Refusal {
                code: if known {
                    Code::WrongKind
                } else {
                    Code::UnknownId
                },
                ids: vec![self.face],
            });
        }

        if !self.centre.iter().all(|at| at.is_finite()) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        building.items.push(Item::Roof {
            id,
            part: self.part,
            face: self.face,
            centre: self.centre,
            object: None,
        });

        Ok(())
    }
}
