use serde::Deserialize;

use crate::draft::Draft;
use crate::{Code, Id, Refusal};

/// How far the roof reaches past the wall under one roof-outline edge. Its face's plane goes on
/// out and down: no pitch and no ridge changes.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SetOverhang {
    /// The wall-line edge the roof-outline edge lies over.
    pub edge: Id,
    /// Metres, measured level.
    pub overhang: f64,
}

impl SetOverhang {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let refused = |code| Refusal {
            code,
            ids: vec![self.edge],
        };

        if !self.overhang.is_finite() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        if self.overhang < 0.0 {
            return Err(refused(Code::NegativeOverhang));
        }

        let parts = draft
            .scene
            .buildings
            .iter_mut()
            .flat_map(|building| &mut building.parts);
        let mut sides = parts
            .flat_map(|part| &mut part.wall_line)
            .filter(|side| side.edge == self.edge)
            .peekable();

        if sides.peek().is_none() {
            return Err(refused(Code::UnknownId));
        }

        sides.for_each(|side| side.overhang = self.overhang);

        Ok(())
    }
}
