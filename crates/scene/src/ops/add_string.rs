use serde::Deserialize;

use crate::draft::Draft;
use crate::scene;
use crate::strings::PvString;
use crate::{Code, Refusal};

/// A string on no input, of no type and with nothing typed yet (ADR 34): the Strings level's
/// form sets the rest.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddString {
    pub name: String,
}

impl AddString {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if !scene::named(&self.name) {
            return Err(Refusal::of(Code::InvalidName));
        }

        let id = draft.id();

        draft.scene.strings.push(PvString {
            id,
            name: self.name.clone(),
            device: None,
            input: None,
            loss: 0.0,
            module_type: None,
            modules: Vec::new(),
            count: None,
            tilt: None,
            azimuth: None,
        });

        Ok(())
    }
}
