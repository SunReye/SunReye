use serde::Deserialize;

use crate::draft::Draft;
use crate::scene::Scene;
use crate::strings::PvString;
use crate::{Code, Id, Refusal, micro_inverters, modules, optimizers, strings};

/// Puts placed modules after a string's last, in the order given (ADR 31, ADR 34).
///
/// One named twice counts once, one in another string leaves it, and one already in the string
/// moves to its end. An optimizer's modules go together, where its first named stands; a module
/// under a micro-inverter is refused.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Wire {
    pub ids: Vec<Id>,
    pub into: WireInto,
}

/// What `wire` wires into: a string, or a new one of the modules' field's type on no input,
/// which the answer names as created.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(untagged)]
pub enum WireInto {
    String(Id),
    New(New),
}

/// Refuses, naming them, the `modules` that are under a micro-inverter: a micro-inverter's modules
/// are in no string (ADR 34).
fn under_micro_inverter(scene: &Scene, modules: &[Id]) -> Result<(), Refusal> {
    let under: Vec<Id> = modules
        .iter()
        .copied()
        .filter(|&module| micro_inverters::of(scene, module).is_some())
        .collect();

    if under.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::ModuleHasMicroInverter,
            ids: under,
        })
    }
}

/// `"new"` on the wire.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum New {
    New,
}

impl Wire {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let modules = optimizers::together(draft.scene, &modules::named(draft.scene, &self.ids)?);

        under_micro_inverter(draft.scene, &modules)?;

        let module_type = self.one_type(draft.scene, &modules)?;
        let into = match self.into {
            WireInto::String(id) => id,
            WireInto::New(New::New) => {
                let id = draft.id();
                let name = strings::unused_name(draft.scene);

                draft.scene.strings.push(PvString::new(id, name));

                id
            }
        };

        for string in &mut draft.scene.strings {
            string.modules.retain(|module| !modules.contains(module));

            if string.id == into {
                string.modules.extend(&modules);
                // Scene-wired, its count, plane and type are its modules' (ADR 34).
                string.module_type = module_type;
                (string.count, string.tilt, string.azimuth) = (None, None, None);
            }
        }

        Ok(())
    }

    /// The one module type `modules` and the string wired into are of: its own modules' where it
    /// keeps any, else its typed type, else the first's (ADR 35).
    fn one_type(&self, scene: &Scene, modules: &[Id]) -> Result<Option<Id>, Refusal> {
        let of = |module: &Id| strings::type_of(scene, *module);
        let first = || modules.first().and_then(of);
        let module_type = match self.into {
            WireInto::String(id) => {
                let string = scene.strings.iter().find(|string| string.id == id);
                let string =
                    string.ok_or_else(|| Refusal::missing(scene.ids().contains(&id), id))?;
                let kept = string.modules.iter().find(|held| !modules.contains(held));

                kept.map_or_else(|| string.module_type.or_else(first), of)
            }
            WireInto::New(New::New) => first(),
        };
        let other: Vec<Id> = modules
            .iter()
            .copied()
            .filter(|module| of(module) != module_type)
            .collect();

        if other.is_empty() {
            Ok(module_type)
        } else {
            Err(Refusal {
                code: Code::MixedModuleType,
                ids: other,
            })
        }
    }
}
