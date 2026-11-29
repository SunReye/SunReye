//! Strings (ADR 34): the document is their one writer, and the core derives its string rows from
//! them. A string is scene-wired, its modules placed and in wiring order, or typed, a count and
//! a plane entered on the Strings level; never both.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sunreye_catalogue::modules::Datasheet;
use sunreye_pv::{BatteryType, InverterType, MpptInput};

use crate::modules;
use crate::roof::{self, Frame};
use crate::scene::{Building, Scene};
use crate::Id;

/// The most modules a typed string counts: the core stores a count in 16 bits.
const MOST: u32 = 65_535;

/// Modules in series, wired to an MPPT input of an inverter (ADR 17, 34).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PvString {
    pub id: Id,
    pub name: String,
    /// The inverter's device id, which the engine does not check.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
    /// The MPPT input, from 1, which the engine does not check against the inverter.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input: Option<u32>,
    /// Wiring, soiling and mismatch, in %.
    pub loss: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub module_type: Option<Id>,
    /// Its placed modules in wiring order; none for a typed string.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub modules: Vec<Id>,
    /// A typed string's module count.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u32>,
    /// A typed string's degrees from horizontal.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tilt: Option<f64>,
    /// A typed string's degrees: 0 south, −90 east, 90 west.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub azimuth: Option<f64>,
}

impl PvString {
    /// Whether its values lie within their ranges: what `set` would refuse is not.
    pub fn sound(&self) -> bool {
        self.input.is_none_or(|input| input >= 1)
            && loss(self.loss)
            && self.count.is_none_or(count)
            && self.tilt.is_none_or(tilt)
            && self.azimuth.is_none_or(azimuth)
    }

    /// Whether it holds placed modules: its count and plane are then theirs.
    #[must_use]
    pub const fn wired(&self) -> bool {
        !self.modules.is_empty()
    }

    /// Whether it holds a typed count or plane.
    #[must_use]
    pub const fn typed(&self) -> bool {
        self.count.is_some() || self.tilt.is_some() || self.azimuth.is_some()
    }
}

pub fn loss(loss: f64) -> bool {
    (0.0..100.0).contains(&loss)
}

pub const fn count(count: u32) -> bool {
    count <= MOST
}

pub fn tilt(tilt: f64) -> bool {
    (0.0..=90.0).contains(&tilt)
}

pub fn azimuth(azimuth: f64) -> bool {
    (-180.0..=180.0).contains(&azimuth)
}

/// The devices' inverter and battery types by device id, copied by value (ADR 27), as the
/// document carries them.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct DeviceTypes {
    pub inverter_types: BTreeMap<u32, InverterType>,
    pub battery_types: BTreeMap<u32, BatteryType>,
}

/// Whether every device type of `scene` would print on a datasheet.
pub fn physical(scene: &Scene) -> bool {
    let inverters = scene.inverter_types.values();
    let batteries = scene.battery_types.values();

    inverters.clone().all(|typed| typed.unphysical().is_none())
        && batteries.clone().all(|typed| typed.unphysical().is_none())
}

/// A string as the core reads it (ADR 17): its count and plane typed, or derived from its placed
/// modules. What it lacks is none; the core stores no row for it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wired {
    pub id: Id,
    pub name: String,
    pub device: Option<u32>,
    pub input: Option<u32>,
    pub loss: f64,
    pub module_type: Option<Datasheet>,
    pub count: u32,
    pub tilt: Option<f64>,
    pub azimuth: Option<f64>,
}

/// Every string of `scene` as the core reads it.
pub fn wired(scene: &Scene) -> Vec<Wired> {
    scene
        .strings
        .iter()
        .map(|string| {
            let placed = string.modules.first().and_then(|&id| placed(scene, id));
            let typed = string
                .module_type
                .and_then(|id| modules::datasheet(&scene.module_types, id));

            let (module_type, count, plane) = if string.wired() {
                let count = u32::try_from(string.modules.len()).unwrap_or(u32::MAX);

                (
                    placed.as_ref().map(|placed| placed.0.clone()),
                    count,
                    placed.map(|placed| placed.1),
                )
            } else {
                let plane = string.tilt.zip(string.azimuth);

                (typed.cloned(), string.count.unwrap_or(0), plane)
            };

            Wired {
                id: string.id,
                name: string.name.clone(),
                device: string.device,
                input: string.input,
                loss: string.loss,
                module_type,
                count,
                tilt: plane.map(|plane| plane.0),
                azimuth: plane.map(|plane| plane.1),
            }
        })
        .collect()
}

/// The datasheet of placed module `id` and its face's plane: tilt and azimuth in degrees.
fn placed(scene: &Scene, id: Id) -> Option<(Datasheet, (f64, f64))> {
    scene.buildings.iter().find_map(|building| {
        let field = building
            .fields
            .iter()
            .find(|field| field.modules.iter().any(|module| module.id == id))?;
        let datasheet = modules::datasheet(&scene.module_types, field.module_type)?;
        let (part, face) = field.face();

        Some((datasheet.clone(), plane(building, part, face)?))
    })
}

/// The tilt and azimuth of the roof face `face` of `part`.
fn plane(building: &Building, part: Id, face: Id) -> Option<(f64, f64)> {
    let part = building.parts.iter().find(|held| held.id == part)?;

    Frame::on(part, &roof::of(building, part), face).map(|frame| frame.plane())
}

/// The string module `id` is wired into in `scene`, where it is.
pub fn of(scene: &Scene, id: Id) -> Option<Id> {
    scene
        .strings
        .iter()
        .find(|string| string.modules.contains(&id))
        .map(|string| string.id)
}

/// Each module of `building` wired into a string of `scene`, with that string.
pub fn wiring(scene: &Scene, building: &Building) -> Vec<(Id, Id)> {
    let modules = building
        .fields
        .iter()
        .flat_map(|field| &field.modules)
        .map(|module| module.id);

    modules
        .filter_map(|module| Some((module, of(scene, module)?)))
        .collect()
}

/// Takes out of the strings the modules `scene` no longer holds: wiring goes with its module.
pub fn forget_lost_modules(scene: &mut Scene) {
    let held: Vec<Id> = scene
        .buildings
        .iter()
        .flat_map(|building| &building.fields)
        .flat_map(|field| &field.modules)
        .map(|module| module.id)
        .collect();

    for string in &mut scene.strings {
        string.modules.retain(|module| held.contains(module));
    }
}

/// An inverter's limits from its profile (ADR 5), which the host hands the engine for an inverter
/// without a type (ADR 34). They are not stored.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Limits {
    /// Volts.
    pub max_input_voltage: f64,
    /// Watts of AC output; none where the profile declares none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ac_rating: Option<f64>,
    /// The MPPT inputs from 1, in order.
    pub inputs: Vec<MpptInput>,
}

/// How many MPPT inputs inverter `device` has: its type's in `scene`, else its profile's in
/// `profiles`; none where neither lists them.
pub fn inputs(scene: &Scene, profiles: &BTreeMap<u32, Limits>, device: u32) -> Option<usize> {
    scene
        .inverter_types
        .get(&device)
        .map(|typed| typed.inputs.len())
        .or_else(|| profiles.get(&device).map(|limits| limits.inputs.len()))
}
