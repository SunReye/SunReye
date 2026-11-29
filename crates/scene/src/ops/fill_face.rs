use serde::Deserialize;

use super::lay_row::joined;
use crate::draft::Draft;
use crate::modules::filling::{FillRules, filled};
use crate::modules::{Module, Orientation};
use crate::{Code, Id, Refusal};

/// Fills a roof face's free roof (ADR 35), row by row from the lower left by default, joining its
/// field or making it, the field's id first. The rules are the call's, never the scene's.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FillFace {
    /// A roof face, or a fixed one.
    pub face: Id,
    #[serde(default)]
    pub rules: FillRules,
    /// None: the field's, else portrait.
    #[serde(default)]
    pub orientation: Option<Orientation>,
}

impl FillFace {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if !self.rules.sound() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        joined(
            draft,
            self.face,
            self.orientation,
            |bed, (size, orientation), id| {
                let laid: Vec<Module> = filled(&bed, size, self.rules)
                    .into_iter()
                    .map(|at| Module {
                        id: id(),
                        at,
                        orientation,
                    })
                    .collect();

                if laid.is_empty() {
                    return Err(Refusal {
                        code: Code::NoRoom,
                        ids: vec![self.face],
                    });
                }

                Ok(laid)
            },
        )
    }
}
