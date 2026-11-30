use serde::Deserialize;

use crate::draft::Draft;
use crate::micro_inverters::{self, MicroInverter};
use crate::optimizers::{self, Optimizer};
use crate::scene::Scene;
use crate::{Code, Id, Refusal, modules, strings};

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

/// Which kind of device a type is of.
#[derive(Clone, Copy)]
enum Device {
    Optimizer,
    MicroInverter,
}

impl Attach {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let scene = &*draft.scene;
        let (device, served) = self.device(scene)?;
        let modules = modules::named(scene, &self.ids)?;
        let groups = modules.chunks_exact(served);

        refuse(Code::ModulesLeftOver, groups.remainder().to_vec())?;
        refuse(
            Code::ModuleHasDevice,
            modules
                .iter()
                .copied()
                .filter(|&module| has_device(scene, module))
                .collect(),
        )?;

        let (code, misplaced) = match device {
            Device::Optimizer => (Code::AcrossStrings, across_strings(scene, groups.clone())),
            Device::MicroInverter => (Code::ModuleWired, wired(scene, &modules)),
        };

        refuse(code, misplaced)?;

        let groups: Vec<Vec<Id>> = groups.map(<[Id]>::to_vec).collect();

        for modules in groups {
            let id = draft.id();

            match device {
                Device::Optimizer => draft.scene.optimizers.push(Optimizer {
                    id,
                    r#type: self.r#type,
                    modules,
                }),
                Device::MicroInverter => draft.scene.micro_inverters.push(MicroInverter {
                    id,
                    r#type: self.r#type,
                    modules,
                }),
            }
        }

        Ok(())
    }

    /// The kind of device the type is of, and how many modules it serves.
    fn device(&self, scene: &Scene) -> Result<(Device, usize), Refusal> {
        let optimizer = optimizers::datasheet(scene, self.r#type)
            .map(|datasheet| (Device::Optimizer, usize::from(datasheet.modules_served)));
        let micro = micro_inverters::datasheet(scene, self.r#type)
            .map(|datasheet| (Device::MicroInverter, usize::from(datasheet.modules_served)));

        optimizer
            .or(micro)
            .ok_or_else(|| Refusal::missing(scene.ids().contains(&self.r#type), self.r#type))
    }
}

fn has_device(scene: &Scene, module: Id) -> bool {
    optimizers::of(scene, module).is_some() || micro_inverters::of(scene, module).is_some()
}

/// The `modules` that are in a string.
fn wired(scene: &Scene, modules: &[Id]) -> Vec<Id> {
    modules
        .iter()
        .copied()
        .filter(|&module| strings::of(scene, module).is_some())
        .collect()
}

/// The modules of the `groups` whose modules sit in different strings, or some in none.
fn across_strings<'a>(scene: &Scene, groups: impl Iterator<Item = &'a [Id]>) -> Vec<Id> {
    groups
        .filter(|group| {
            let mut held = group.iter().map(|&module| strings::of(scene, module));
            let first = held.next();

            held.any(|string| Some(string) != first)
        })
        .flatten()
        .copied()
        .collect()
}

fn refuse(code: Code, ids: Vec<Id>) -> Result<(), Refusal> {
    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal { code, ids })
    }
}
