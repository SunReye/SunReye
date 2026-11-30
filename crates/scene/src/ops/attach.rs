use serde::Deserialize;

use crate::draft::Draft;
use crate::optimizers::{self, Optimizer};
use crate::{Code, Id, Refusal, modules, strings};

/// Groups modules in the order given into optimizers of as many as their type serves (ADR 34).
///
/// Each optimizer has its own id. Refused whole on modules left over, a module that has a
/// device, and one optimizer's modules in different strings.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Attach {
    pub ids: Vec<Id>,
    pub r#type: Id,
}

impl Attach {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let scene = &*draft.scene;
        let datasheet = optimizers::datasheet(scene, self.r#type)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&self.r#type), self.r#type))?;
        let modules = modules::named(scene, &self.ids)?;
        let served = usize::from(datasheet.modules_served);
        let groups = modules.chunks_exact(served);

        refuse(Code::ModulesLeftOver, groups.remainder().to_vec())?;
        refuse(
            Code::ModuleHasDevice,
            modules
                .iter()
                .copied()
                .filter(|&module| optimizers::of(scene, module).is_some())
                .collect(),
        )?;
        refuse(
            Code::AcrossStrings,
            groups
                .clone()
                .filter(|group| {
                    let mut held = group.iter().map(|&module| strings::of(scene, module));
                    let first = held.next();

                    held.any(|string| Some(string) != first)
                })
                .flatten()
                .copied()
                .collect(),
        )?;

        let groups: Vec<Vec<Id>> = groups.map(<[Id]>::to_vec).collect();

        for modules in groups {
            let id = draft.id();

            draft.scene.optimizers.push(Optimizer {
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
