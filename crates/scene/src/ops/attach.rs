use serde::Deserialize;

use crate::devices::{self, Device, Kind};
use crate::draft::Draft;
use crate::{Code, Id, Refusal, modules};

/// Groups modules in the order given into optimizers or micro-inverters of as many as their type
/// serves (ADR 34).
///
/// Each device has its own id. Refused whole on modules left over and a module that has a device;
/// for an optimizer, on one optimizer's modules in different strings, and for a micro-inverter,
/// on a module in a string.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Attach {
    pub ids: Vec<Id>,
    pub r#type: Id,
}

impl Attach {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let scene = &*draft.scene;
        let (kind, datasheet) = devices::type_of(scene, self.r#type)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&self.r#type), self.r#type))?;
        let modules = modules::named(scene, &self.ids)?;
        let groups = modules.chunks_exact(datasheet.served());

        refuse(Code::ModulesLeftOver, groups.remainder().to_vec())?;
        refuse(
            Code::ModuleHasDevice,
            modules
                .iter()
                .copied()
                .filter(|&module| devices::on(scene, module).is_some())
                .collect(),
        )?;

        let code = match kind {
            Kind::Optimizer => Code::AcrossStrings,
            Kind::MicroInverter => Code::ModuleWired,
        };

        refuse(
            code,
            groups
                .clone()
                .flat_map(|group| kind.misplaced(scene, group))
                .collect(),
        )?;

        let groups: Vec<Vec<Id>> = groups.map(<[Id]>::to_vec).collect();

        for modules in groups {
            let id = draft.id();

            kind.devices_mut(draft.scene).push(Device {
                id,
                r#type: self.r#type,
                modules,
            });
        }

        Ok(())
    }
}

fn refuse(code: Code, ids: Vec<Id>) -> Result<(), Refusal> {
    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal { code, ids })
    }
}
