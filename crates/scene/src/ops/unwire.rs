use serde::Deserialize;

use crate::draft::Draft;
use crate::{Id, Refusal, ac_circuits, modules, optimizers};

/// Takes placed modules out of their strings, or micro-inverters off their AC circuits, whose
/// rest close up (ADR 31, ADR 34); one in none is passed by. An optimizer's modules go together.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Unwire {
    pub ids: Vec<Id>,
}

impl Unwire {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if ac_circuits::wires(draft.scene, &self.ids) {
            let micros = ac_circuits::named(draft.scene, &self.ids)?;

            ac_circuits::unwire(draft.scene, &micros);

            return Ok(());
        }

        let modules = optimizers::together(draft.scene, &modules::named(draft.scene, &self.ids)?);

        for string in &mut draft.scene.strings {
            string.modules.retain(|module| !modules.contains(module));
        }

        Ok(())
    }
}
