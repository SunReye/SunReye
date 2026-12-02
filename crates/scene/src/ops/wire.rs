use serde::Deserialize;

use crate::ac_circuits::AcCircuit;
use crate::devices::{self, Kind};
use crate::draft::Draft;
use crate::scene::Scene;
use crate::strings::PvString;
use crate::{Code, Id, Refusal, ac_circuits, modules, strings};

/// Puts placed modules after a string's last, or micro-inverters after an AC circuit's last, in
/// the order given (ADR 31, ADR 34); the first id says which.
///
/// One named twice counts once, one in another string or circuit leaves it, and one already in
/// it moves to its end. An optimizer's modules go together, where its first named stands; a
/// module under a micro-inverter is refused.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Wire {
    pub ids: Vec<Id>,
    pub into: WireInto,
}

/// What `wire` wires into: a string or an AC circuit, or a new one, which the answer names as
/// created.
///
/// A new string is of the modules' field's type, on the first free input of the first inverter
/// that lists its inputs (ADR 31); with none free, on no input, and the answer warns
/// `no_free_input` naming it.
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
        .filter(|&module| devices::of(scene, Kind::MicroInverter, module).is_some())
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
        if ac_circuits::wires(draft.scene, &self.ids) {
            return self.circuited(draft);
        }

        let modules = devices::together(draft.scene, &modules::named(draft.scene, &self.ids)?);

        under_micro_inverter(draft.scene, &modules)?;

        let module_type = self.one_type(draft.scene, &modules)?;
        let into = match self.into {
            WireInto::String(id) => id,
            WireInto::New(New::New) => {
                let id = draft.id();
                let name = strings::unused_name(draft.scene);
                let free = strings::first_free_input(draft.scene, draft.limits());

                draft.scene.strings.push(PvString {
                    device: free.and_then(|(device, input)| input.map(|_| device)),
                    input: free.and_then(|(_, input)| input),
                    ..PvString::new(id, name)
                });

                if matches!(free, Some((_, None))) {
                    draft.warn(Code::NoFreeInput, vec![id]);
                }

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

    /// Wires micro-inverters into an AC circuit, or a new one the answer names (ADR 34).
    fn circuited(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let micros = ac_circuits::named(draft.scene, &self.ids)?;
        let into = match self.into {
            WireInto::String(id) => id,
            WireInto::New(New::New) => {
                let id = draft.id();
                let name = ac_circuits::unused_name(draft.scene);

                draft.scene.ac_circuits.push(AcCircuit {
                    id,
                    name,
                    micro_inverters: Vec::new(),
                });

                id
            }
        };

        ac_circuits::wire(draft.scene, &micros, into)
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
