use serde::Deserialize;

use crate::ac_circuits::AcCircuit;
use crate::draft::Draft;
use crate::scene;
use crate::{Code, Refusal};

/// An AC circuit of no micro-inverters yet (ADR 34): `wire` fills it.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddAcCircuit {
    pub name: String,
}

impl AddAcCircuit {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if !scene::named(&self.name) {
            return Err(Refusal::of(Code::InvalidName));
        }

        let id = draft.id();

        draft.scene.ac_circuits.push(AcCircuit {
            id,
            name: self.name.clone(),
            micro_inverters: Vec::new(),
        });

        Ok(())
    }
}
