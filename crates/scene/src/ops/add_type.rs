use serde::Deserialize;
use sunreye_catalogue::datasheets::{unprinted_micro_inverter, unprinted_optimizer};
use sunreye_catalogue::modules::Datasheet;
use sunreye_pv::{MicroInverterType, OptimizerType};

use crate::devices::Type;
use crate::draft::Draft;
use crate::modules::ModuleType;
use crate::{Code, Refusal};

/// A type copied by value into the document (ADR 34): a module, optimizer or micro-inverter type,
/// from the core's library or the catalogue, or typed by hand.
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
    Optimizer(OptimizerType),
    MicroInverter(MicroInverterType),
}

impl AddType {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        // What a datasheet would not print is a slip in copying one.
        let printed = match &self.r#type {
            NewType::Module(datasheet) => datasheet.check().is_ok(),
            NewType::Optimizer(datasheet) => unprinted_optimizer(datasheet).is_none(),
            NewType::MicroInverter(datasheet) => unprinted_micro_inverter(datasheet).is_none(),
        };

        if !printed {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let id = draft.id();

        match &self.r#type {
            NewType::Module(datasheet) => draft.scene.module_types.push(ModuleType {
                id,
                datasheet: datasheet.clone(),
            }),
            NewType::Optimizer(datasheet) => draft.scene.optimizer_types.push(Type {
                id,
                datasheet: datasheet.clone(),
            }),
            NewType::MicroInverter(datasheet) => draft.scene.micro_inverter_types.push(Type {
                id,
                datasheet: datasheet.clone(),
            }),
        }

        Ok(())
    }
}
