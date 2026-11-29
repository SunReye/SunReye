//! Modules, module fields and the types they are of (ADR 34): what the document stores of them.
//! Where a module lies is measured on its face's sheet ([`Sheet`]); whether it fits there is
//! [`fit`]'s, and where a row lays them [`laying`]'s.

pub mod fit;
pub mod free;
pub mod laying;
pub mod settle;
mod sheet;

pub use sheet::Sheet;

use serde::{Deserialize, Serialize};
use sunreye_catalogue::modules::Datasheet;

use crate::Id;
use crate::flat::Flat;

/// Metres the builder keeps between two modules, so that clamps fit (ADR 35).
pub const GAP: f64 = 0.02;

/// Metres a roof face keeps free along its edges until `set` changes it (ADR 35).
pub const SETBACK: f64 = 0.3;

/// Whether `setback` may be a face's: finite and not under zero.
pub fn setback(setback: f64) -> bool {
    setback.is_finite() && setback >= 0.0
}

/// A module type, copied by value into the document (ADR 34).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ModuleType {
    pub id: Id,
    pub datasheet: Datasheet,
}

/// Which way a module lies: portrait with its long side up the slope, landscape across it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Orientation {
    #[default]
    Portrait,
    Landscape,
}

/// What a module field lies on (ADR 34): a tagged member from the first stored field on, so a
/// balcony's side joins without a migration.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Carrier {
    /// The roof face `face` of `part`.
    RoofFace { part: Id, face: Id },
}

/// A plain group of modules of one type on one carrier (ADR 34). It stores no rectangle, gap or
/// fill rule, and exists only while it holds modules.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ModuleField {
    pub id: Id,
    pub carrier: Carrier,
    pub module_type: Id,
    /// The orientation a new module takes.
    pub orientation: Orientation,
    pub modules: Vec<Module>,
}

/// One module: its lower left corner across and up its face's sheet, in metres on the roof, seen
/// from the front, and its orientation.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Module {
    pub id: Id,
    pub at: Flat,
    pub orientation: Orientation,
}

impl ModuleField {
    /// Its own id and its modules'.
    pub fn ids(&self) -> impl Iterator<Item = Id> {
        std::iter::once(self.id).chain(self.modules.iter().map(|module| module.id))
    }

    /// The part and face it lies on.
    pub const fn face(&self) -> (Id, Id) {
        match self.carrier {
            Carrier::RoofFace { part, face } => (part, face),
        }
    }
}

/// Metres a module of `datasheet` reaches across its face and up it, lying `orientation`.
pub const fn laid(datasheet: &Datasheet, orientation: Orientation) -> Flat {
    let (short, long) = if datasheet.width <= datasheet.height {
        (datasheet.width, datasheet.height)
    } else {
        (datasheet.height, datasheet.width)
    };

    match orientation {
        Orientation::Portrait => [short, long],
        Orientation::Landscape => [long, short],
    }
}

/// The datasheet of the module type `id` among `types`.
pub fn datasheet(types: &[ModuleType], id: Id) -> Option<&Datasheet> {
    types
        .iter()
        .find(|module_type| module_type.id == id)
        .map(|module_type| &module_type.datasheet)
}

/// The roof of the roof face `face` in `scene` no module may lie on, as [`free::kept`] has it;
/// none on a face that stands upright.
///
/// # Errors
/// Where `face` is no roof face.
pub fn kept_free(
    scene: &crate::scene::Scene,
    face: Id,
) -> Result<Vec<[[f64; 3]; 3]>, crate::Refusal> {
    let found = scene.buildings.iter().find_map(|building| {
        let part = building.parts.iter().find(|part| part.roofed(face))?;

        Some((building, part.id))
    });
    let (building, part) =
        found.ok_or_else(|| crate::Refusal::missing(scene.ids().contains(&face), face))?;
    let bed = fit::Bed::of(building, (part, face), &scene.module_types, |_| false);

    Ok(bed.as_ref().map(free::kept).unwrap_or_default())
}
