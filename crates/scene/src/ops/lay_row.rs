use serde::Deserialize;

use crate::draft::Draft;
use crate::flat::Flat;
use crate::modules::fit::{Bed, area};
use crate::modules::held::{self, Holding};
use crate::modules::{self, Carrier, Module, ModuleField, Orientation, Side, laying};
use crate::scene::{Building, Item, Scene, WallKind};
use crate::{Code, Id, Refusal};

/// Lays a row of modules on a roof face (ADR 31), joining its field or making it.
///
/// The row runs along the face's across or up, whichever the drag from `start` to `end` is
/// nearer, each module 2 cm past the last; a tap, `start` its `end`, lays one.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LayRow {
    /// A roof face, or a fixed one; with `side`, a balcony.
    pub face: Id,
    /// The side of the balcony's railing the row hangs on.
    #[serde(default)]
    pub side: Option<Side>,
    /// Where the drag began and where it is, x and z, seen from above.
    pub start: Flat,
    pub end: Flat,
    /// None: the field's, else portrait.
    #[serde(default)]
    pub orientation: Option<Orientation>,
}

impl LayRow {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if !self.start.iter().chain(&self.end).all(|at| at.is_finite()) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let target = Target::of(self.face, self.side);

        joined(draft, target, self.orientation, |bed, laid, id| {
            self.laid(bed, laid, id)
        })
    }

    /// The row's modules on `bed`, each `size` long in its `orientation` and its id from `id`;
    /// refused at the first that does not fit.
    fn laid(
        &self,
        mut bed: Bed,
        (size, orientation): (Flat, Orientation),
        id: &mut dyn FnMut() -> Id,
    ) -> Result<Vec<Module>, Refusal> {
        let others: Vec<_> = bed.modules.iter().map(|&(_, area)| area).collect();
        let [start, end] = [self.start, self.end].map(|at| bed.sheet.pressed(at, size));
        let mut laid = Vec::new();

        for corner in laying::row(start, end, size, &others) {
            let id = id();
            let area = area(corner, size);

            if let Some(refusal) = bed.refusal(id, area) {
                return Err(refusal);
            }

            bed.modules.push((id, area));
            laid.push(Module {
                id,
                at: corner,
                orientation,
            });
        }

        Ok(laid)
    }
}

/// What Fill face and Lay row lay on (ADR 35): a roof face, or one side of a balcony's railing.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Target {
    Face(Id),
    Railing { balcony: Id, side: Side },
}

impl Target {
    /// The target a call names: the face `face`, or, with `side`, the balcony `face`'s railing
    /// side.
    pub const fn of(face: Id, side: Option<Side>) -> Self {
        match side {
            Some(side) => Self::Railing {
                balcony: face,
                side,
            },
            None => Self::Face(face),
        }
    }

    /// The element a refusal names for it: its face, or its balcony.
    pub(crate) const fn element(self) -> Id {
        match self {
            Self::Face(face) => face,
            Self::Railing { balcony, .. } => balcony,
        }
    }

    /// Why its bed is gone.
    pub(crate) fn gone(self) -> Refusal {
        let code = match self {
            Self::Face(_) => Code::OffFace,
            Self::Railing { .. } => Code::OffRailing,
        };

        Refusal {
            code,
            ids: vec![self.element()],
        }
    }

    /// The building holding it, by its place in the scene, and its carrier.
    pub(crate) fn located(self, scene: &Scene) -> Result<(usize, Carrier), Refusal> {
        match self {
            Self::Face(face) => {
                let (at, part) = roofed(scene, face)?;

                Ok((at, Carrier::RoofFace { part, face }))
            }
            Self::Railing { balcony, side } => scene
                .buildings
                .iter()
                .enumerate()
                .find_map(|(at, building)| {
                    let part = balcony_part(building, balcony)?;

                    Some((
                        at,
                        Carrier::BalconyRailing {
                            part,
                            balcony,
                            side,
                        },
                    ))
                })
                .ok_or_else(|| Refusal::missing(scene.ids().contains(&balcony), balcony)),
        }
    }
}

/// The part of `building` the balcony `balcony` stands on.
fn balcony_part(building: &Building, balcony: Id) -> Option<Id> {
    building.items.iter().find_map(|item| match item {
        Item::Wall {
            id,
            part,
            object: Some(WallKind::Balcony(_)),
            ..
        } if *id == balcony => Some(*part),
        Item::Wall { .. } | Item::Roof { .. } => None,
    })
}

/// Lays the modules `lay` makes on `bed`, `target`'s, each of the size and orientation it is
/// handed and its id from the draft, into the target's field, made where it has none. A new
/// field's id comes first, so that a drag's previews keep it whatever they lay.
pub(super) fn joined(
    draft: &mut Draft<'_>,
    target: Target,
    orientation: Option<Orientation>,
    lay: impl FnOnce(Bed, (Flat, Orientation), &mut dyn FnMut() -> Id) -> Result<Vec<Module>, Refusal>,
) -> Result<(), Refusal> {
    let (at, carrier) = target.located(draft.scene)?;
    let scene = &*draft.scene;
    let building = scene
        .buildings
        .get(at)
        .ok_or(Refusal::of(Code::UnknownId))?;
    let field = held::of(building, &scene.module_types).find(|holding| holding.lies_on(carrier));
    let (module_type, size, orientation) = typed(scene, field, orientation)?;
    let bed = Bed::on(building, carrier, &scene.module_types, |_| true);
    let bed = bed.ok_or_else(|| target.gone())?;
    let joined = field.map(|holding| holding.holder.id());
    let field = joined.unwrap_or_else(|| draft.id());
    let laid = lay(bed, (size, orientation), &mut || draft.id())?;
    let building = draft
        .scene
        .buildings
        .get_mut(at)
        .ok_or(Refusal::of(Code::UnknownId))?;

    if let Some(joined) = building.fields.iter_mut().find(|own| own.id == field) {
        joined.modules.extend(laid);
    } else {
        building.fields.push(ModuleField {
            id: field,
            carrier,
            module_type,
            orientation,
            modules: laid,
        });
    }

    Ok(())
}

/// The type laid on a face, each module's size on the roof and its orientation: the field's,
/// else the type laid last and portrait, unless `orientation` is named.
pub fn typed(
    scene: &Scene,
    field: Option<Holding<'_>>,
    orientation: Option<Orientation>,
) -> Result<(Id, Flat, Orientation), Refusal> {
    let module_type = field
        .map_or_else(|| laid_last(scene), |field| Some(field.module_type))
        .ok_or(Refusal::of(Code::NoModuleType))?;
    let datasheet = modules::datasheet(&scene.module_types, module_type);
    let orientation = orientation
        .or_else(|| field.map(|field| field.orientation))
        .unwrap_or_default();
    let size = modules::laid(
        datasheet.ok_or(Refusal::of(Code::NoModuleType))?,
        orientation,
    );

    Ok((module_type, size, orientation))
}

/// The building holding the face `face`, by its place in the scene, and the face's part.
pub fn roofed(scene: &Scene, face: Id) -> Result<(usize, Id), Refusal> {
    let part_of = |building: &Building| {
        let mut parts = building.parts.iter();

        parts.find(|part| part.roofed(face)).map(|part| part.id)
    };

    scene
        .buildings
        .iter()
        .enumerate()
        .find_map(|(at, building)| Some((at, part_of(building)?)))
        .ok_or_else(|| Refusal::missing(scene.ids().contains(&face), face))
}

/// The module type a face without a field lays: the type of the module laid last, else the
/// document's first.
pub fn laid_last(scene: &Scene) -> Option<Id> {
    let last = held::every(scene).max_by_key(|module| module.id);

    last.map(|module| module.holding.module_type)
        .or_else(|| scene.module_types.first().map(|module_type| module_type.id))
}
