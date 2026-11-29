use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::scene::Item;
use crate::{Code, Id, Refusal};

/// A new wall item (ADR 30): only its place, no rule of its kind. It keeps a recipe, and one
/// that reaches past its edge's end is added needing a new place.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddWallItem {
    pub part: Id,
    /// An edge of the part's wall line.
    pub edge: Id,
    /// Metres from the edge's start to the item's near end.
    pub offset: f64,
    /// Metres along the edge.
    pub width: f64,
}

impl AddWallItem {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let id = draft.id();
        let known = draft.scene.ids().contains(&self.edge);
        let building = shape::owner(draft.scene, self.part, |building| {
            building.parts.iter().any(|part| part.id == self.part)
        })?;
        let lines = building.parts.iter().filter(|part| part.id == self.part);

        if !lines
            .flat_map(|part| &part.wall_line)
            .any(|side| side.edge == self.edge)
        {
            return Err(Refusal {
                code: if known {
                    Code::WrongKind
                } else {
                    Code::UnknownId
                },
                ids: vec![self.edge],
            });
        }

        let sized = self.offset.is_finite() && self.width.is_finite();

        if !(sized && self.offset >= 0.0 && self.width > 0.0) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        building.items.push(Item::Wall {
            id,
            part: self.part,
            edge: self.edge,
            offset: self.offset,
            width: self.width,
            object: None,
        });

        Ok(())
    }
}
