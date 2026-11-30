//! Devices on modules (ADR 34): optimizers and micro-inverters. Each kind's types are copied by
//! value into the document, and each device is attached to one, two or four modules as its type
//! serves, with its own id; it goes when one of its modules goes. An optimizer rides on its
//! modules, all in one string or all in none; a micro-inverter's modules are in no string.

use serde::{Deserialize, Serialize};
use sunreye_pv::{MicroInverterType, OptimizerType};

use crate::scene::Scene;
use crate::{Id, strings};

/// The kinds of device a module can be under.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Optimizer,
    MicroInverter,
}

/// A device type, copied by value into the document.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Type<Sheet> {
    pub id: Id,
    pub datasheet: Sheet,
}

/// One device: its type and its modules, as many as the type serves, in the order attached.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Device {
    pub id: Id,
    pub r#type: Id,
    pub modules: Vec<Id>,
}

/// What a device type's datasheet answers, whatever its kind.
pub trait Datasheet {
    /// How many modules one device of it serves.
    fn served(&self) -> usize;
    /// The first value no device could have, by its name.
    fn unphysical(&self) -> Option<String>;
    /// Its maker and model.
    fn name(&self) -> String;
}

impl Datasheet for OptimizerType {
    fn served(&self) -> usize {
        usize::from(self.modules_served)
    }

    fn unphysical(&self) -> Option<String> {
        Self::unphysical(self)
    }

    fn name(&self) -> String {
        format!("{} {}", self.maker, self.model)
    }
}

impl Datasheet for MicroInverterType {
    fn served(&self) -> usize {
        usize::from(self.modules_served)
    }

    fn unphysical(&self) -> Option<String> {
        Self::unphysical(self)
    }

    fn name(&self) -> String {
        format!("{} {}", self.maker, self.model)
    }
}

impl Kind {
    /// Every kind, in the order the document holds them.
    pub const ALL: [Self; 2] = [Self::Optimizer, Self::MicroInverter];

    /// The devices of this kind in `scene`, in its order.
    pub fn devices(self, scene: &Scene) -> &[Device] {
        match self {
            Self::Optimizer => &scene.optimizers,
            Self::MicroInverter => &scene.micro_inverters,
        }
    }

    pub const fn devices_mut(self, scene: &mut Scene) -> &mut Vec<Device> {
        match self {
            Self::Optimizer => &mut scene.optimizers,
            Self::MicroInverter => &mut scene.micro_inverters,
        }
    }

    /// The types of this kind in `scene`, in its order, each by id with its datasheet.
    pub fn types(self, scene: &Scene) -> Vec<(Id, &dyn Datasheet)> {
        match self {
            Self::Optimizer => sheets(&scene.optimizer_types),
            Self::MicroInverter => sheets(&scene.micro_inverter_types),
        }
    }

    /// The datasheet of this kind's type `id` in `scene`.
    pub fn datasheet(self, scene: &Scene, id: Id) -> Option<&dyn Datasheet> {
        match self {
            Self::Optimizer => datasheet(&scene.optimizer_types, id).map(|sheet| sheet as _),
            Self::MicroInverter => {
                datasheet(&scene.micro_inverter_types, id).map(|sheet| sheet as _)
            }
        }
    }

    /// The modules of `group` that one device of this kind cannot serve where they are wired:
    /// for an optimizer, all of them where they lie in different strings or some in none; for a
    /// micro-inverter, those in a string.
    pub fn misplaced(self, scene: &Scene, group: &[Id]) -> Vec<Id> {
        let mut held = group.iter().map(|&module| strings::of(scene, module));

        match self {
            Self::Optimizer => {
                let first = held.next();

                if held.any(|string| Some(string) != first) {
                    group.to_vec()
                } else {
                    Vec::new()
                }
            }
            Self::MicroInverter => group
                .iter()
                .zip(held)
                .filter(|(_, string)| string.is_some())
                .map(|(&module, _)| module)
                .collect(),
        }
    }
}

fn sheets<Sheet: Datasheet>(types: &[Type<Sheet>]) -> Vec<(Id, &dyn Datasheet)> {
    types
        .iter()
        .map(|held| (held.id, &held.datasheet as &dyn Datasheet))
        .collect()
}

/// The datasheet of type `id` among `types`.
pub fn datasheet<Sheet>(types: &[Type<Sheet>], id: Id) -> Option<&Sheet> {
    types
        .iter()
        .find(|held| held.id == id)
        .map(|held| &held.datasheet)
}

/// The devices among `devices` whose type `types` holds, each with its datasheet, in order: one
/// whose type is gone is none of the plant's.
pub fn attached<'a, Sheet>(
    devices: &'a [Device],
    types: &'a [Type<Sheet>],
) -> impl Iterator<Item = (&'a Device, &'a Sheet)> {
    devices
        .iter()
        .filter_map(|device| Some((device, datasheet(types, device.r#type)?)))
}

/// The kind of type `id` in `scene` and its datasheet; none where it is no device type.
pub fn type_of(scene: &Scene, id: Id) -> Option<(Kind, &dyn Datasheet)> {
    Kind::ALL
        .into_iter()
        .find_map(|kind| Some((kind, kind.datasheet(scene, id)?)))
}

/// The device of `kind` that module `id` is under in `scene`, where it is.
pub fn of(scene: &Scene, kind: Kind, id: Id) -> Option<&Device> {
    kind.devices(scene)
        .iter()
        .find(|device| device.modules.contains(&id))
}

/// The device of any kind that module `id` is under in `scene`, where it is.
pub fn on(scene: &Scene, id: Id) -> Option<(Kind, &Device)> {
    Kind::ALL
        .into_iter()
        .find_map(|kind| Some((kind, of(scene, kind, id)?)))
}

/// Device `id` of `scene`, of any kind, where it is one.
pub fn find(scene: &Scene, id: Id) -> Option<(Kind, &Device)> {
    Kind::ALL.into_iter().find_map(|kind| {
        let device = kind.devices(scene).iter().find(|held| held.id == id)?;

        Some((kind, device))
    })
}

/// `modules` with each one's optimizer's other modules beside it, in the optimizer's order where
/// its first named stands, each once: wiring one module of an optimizer wires them all.
pub fn together(scene: &Scene, modules: &[Id]) -> Vec<Id> {
    units(scene, modules).concat()
}

/// `modules` as what is wired whole, in order: each optimizer's modules where its first named
/// stands, and each module without one alone.
pub fn units(scene: &Scene, modules: &[Id]) -> Vec<Vec<Id>> {
    let mut units: Vec<Vec<Id>> = Vec::new();

    for &module in modules {
        if units.iter().flatten().all(|held| *held != module) {
            units.push(
                of(scene, Kind::Optimizer, module)
                    .map_or_else(|| vec![module], |held| held.modules.clone()),
            );
        }
    }

    units
}

/// Takes out of `scene` each device one of whose modules it no longer holds: a device goes with
/// its module, and leaves its other modules without one (ADR 34).
pub fn forget_lost_modules(scene: &mut Scene) {
    let held: Vec<Id> = scene
        .buildings
        .iter()
        .flat_map(|building| &building.fields)
        .flat_map(|field| &field.modules)
        .map(|module| module.id)
        .collect();

    for kind in Kind::ALL {
        kind.devices_mut(scene)
            .retain(|device| device.modules.iter().all(|module| held.contains(module)));
    }
}
