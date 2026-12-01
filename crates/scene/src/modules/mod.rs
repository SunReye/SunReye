//! Modules, module fields and the types they are of (ADR 34): what the document stores of them.
//! Where a module lies is measured on its face's sheet ([`Sheet`]); whether it fits there is
//! [`fit`]'s, and where a row lays them [`laying`]'s.

pub mod filling;
pub mod fit;
pub mod free;
pub mod held;
pub mod laying;
pub mod moving;
pub mod racked;
pub mod railing;
pub mod serpentine;
pub mod settle;
pub mod sheet;
pub mod sizing;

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
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Carrier {
    /// The roof face `face` of `part`.
    RoofFace { part: Id, face: Id },
    /// One side of the railing of the balcony `balcony`, a wall item of `part`.
    BalconyRailing { part: Id, balcony: Id, side: Side },
}

/// A side of a balcony's railing, seen from outside (ADR 35): its front out from the wall, its
/// left and its right where the wall runs to the left and to the right.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Front,
    Left,
    Right,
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

impl Carrier {
    /// It with its ids renumbered by `to`.
    pub fn renumbered(self, to: impl Fn(Id) -> Id) -> Self {
        match self {
            Self::RoofFace { part, face } => Self::RoofFace {
                part: to(part),
                face: to(face),
            },
            Self::BalconyRailing {
                part,
                balcony,
                side,
            } => Self::BalconyRailing {
                part: to(part),
                balcony: to(balcony),
                side,
            },
        }
    }

    /// It on the face `larger` where it was one of the faces `merged` into it (ADR 30).
    pub fn relaid(self, merged: &[Id], larger: Id) -> Self {
        match self {
            Self::RoofFace { part, face } if merged.contains(&face) => {
                Self::RoofFace { part, face: larger }
            }
            Self::RoofFace { .. } | Self::BalconyRailing { .. } => self,
        }
    }
}

impl ModuleField {
    /// Its own id and its modules'.
    pub fn ids(&self) -> impl Iterator<Item = Id> {
        std::iter::once(self.id).chain(self.modules.iter().map(|module| module.id))
    }

    /// The part and roof face it lies on; none for a field on a railing.
    pub const fn face(&self) -> Option<(Id, Id)> {
        match self.carrier {
            Carrier::RoofFace { part, face } => Some((part, face)),
            Carrier::BalconyRailing { .. } => None,
        }
    }
}

/// The modules among `ids` in `scene`.
pub fn among(scene: &crate::scene::Scene, ids: &[Id]) -> Vec<Id> {
    let held: Vec<Id> = held::every(scene).map(|module| module.id).collect();

    ids.iter().copied().filter(|id| held.contains(id)).collect()
}

/// The modules `ids` name in `scene`, each once, in the order given.
///
/// # Errors
/// Where an id names no module: `wrong_kind`, or `unknown_id` for one the scene has not; and
/// where none is named, `unknown_id`.
pub fn named(scene: &crate::scene::Scene, ids: &[Id]) -> Result<Vec<Id>, crate::Refusal> {
    let held = among(scene, ids);

    if let Some(&other) = ids.iter().find(|id| !held.contains(id)) {
        return Err(crate::Refusal::missing(scene.ids().contains(&other), other));
    }

    let mut modules: Vec<Id> = Vec::new();

    for id in held {
        if !modules.contains(&id) {
            modules.push(id);
        }
    }

    if modules.is_empty() {
        return Err(crate::Refusal::of(crate::Code::UnknownId));
    }

    Ok(modules)
}

/// The modules `ids` name in `scene`, a field naming all its own, and the ids that name neither.
pub fn spread(scene: &crate::scene::Scene, ids: &[Id]) -> (Vec<Id>, Vec<Id>) {
    let holdings: Vec<held::Holding> = held::holdings(scene).collect();
    let mut modules = Vec::new();
    let mut others = Vec::new();

    for &id in ids {
        let field = holdings.iter().find(|holding| match holding.holder {
            held::Holder::Field { id: field, .. } => field == id,
            // A rack field is a roof item: it is never its modules.
            held::Holder::Rack { .. } => false,
        });

        if let Some(holding) = field {
            modules.extend(holding.modules().map(|module| module.id));
        } else if holdings
            .iter()
            .any(|holding| holding.holder.id() != id && holding.holds(id))
        {
            modules.push(id);
        } else {
            others.push(id);
        }
    }

    (modules, others)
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

/// Where a module of `datasheet` at `at` lying `orientation` lies turned a quarter about its own
/// centre: its new lower left.
pub fn quarter(datasheet: &Datasheet, at: Flat, orientation: Orientation) -> Flat {
    let [across, up] = laid(datasheet, orientation);
    let half = (across - up) / 2.0;

    rounded([at[0] + half, at[1] - half])
}

/// Turns each of the modules `ids` in `scene` to what `to` makes of its orientation, a quarter
/// about its own centre where that changes it.
pub fn turned(
    scene: &mut crate::scene::Scene,
    ids: &[Id],
    to: impl Fn(Orientation) -> Orientation,
) {
    let crate::scene::Scene {
        buildings,
        module_types,
        ..
    } = scene;
    let fields = buildings
        .iter_mut()
        .flat_map(|building| &mut building.fields);
    let modules = fields.flat_map(|field| {
        let datasheet = datasheet(module_types, field.module_type);

        field
            .modules
            .iter_mut()
            .map(move |module| (datasheet, module))
    });
    let named = modules.filter(|(_, module)| {
        ids.contains(&module.id) && to(module.orientation) != module.orientation
    });

    for (datasheet, module) in named {
        module.at = datasheet.map_or(module.at, |datasheet| {
            quarter(datasheet, module.at, module.orientation)
        });
        module.orientation = to(module.orientation);
    }
}

/// A place on the micrometre, so that rounding's noise never reaches the document.
pub fn rounded(at: Flat) -> Flat {
    at.map(|value| (value * 1e6).round() / 1e6 + 0.0)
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
