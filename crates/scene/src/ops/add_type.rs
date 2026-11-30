use serde::Deserialize;
use sunreye_catalogue::modules::Datasheet;

use crate::draft::Draft;
use crate::modules::ModuleType;
use crate::{Code, Refusal};

/// A type copied by value into the document (ADR 34): a module type, from the core's library or
/// the catalogue, or typed by hand.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct AddType {
    pub r#type: NewType,
}

/// What a type is of, by its kind.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum NewType {
    Module(Datasheet),
}

impl AddType {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let NewType::Module(datasheet) = &self.r#type;

        // What a datasheet would not print is a slip in copying one.
        datasheet
            .check()
            .map_err(|_| Refusal::of(Code::InvalidNumber))?;

        let id = draft.id();

        draft.scene.module_types.push(ModuleType {
            id,
            datasheet: datasheet.clone(),
        });

        Ok(())
    }
}
