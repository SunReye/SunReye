use serde::Deserialize;

use crate::draft::Draft;
use crate::flat::Flat;
use crate::modules::fit::{Bed, area};
use crate::modules::{self, Carrier, Module, ModuleField, Orientation, laying};
use crate::scene::{Building, Scene};
use crate::{Code, Id, Refusal};

/// Lays a row of modules on a roof face (ADR 31), joining its field or making it.
///
/// The row runs along the face's across or up, whichever the drag from `start` to `end` is
/// nearer, each module 2 cm past the last; a tap, `start` its `end`, lays one.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LayRow {
    /// A roof face, or a fixed one.
    pub face: Id,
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

        joined(draft, self.face, self.orientation, |bed, laid, id| {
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
        let (start, end) = (bed.sheet.at(self.start), bed.sheet.at(self.end));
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

/// Lays the modules `lay` makes on `bed`, the face `face`'s, each of the size and orientation it
/// is handed and its id from the draft, into the face's field, made where it has none. A new
/// field's id comes first, so that a drag's previews keep it whatever they lay.
pub(super) fn joined(
    draft: &mut Draft<'_>,
    face: Id,
    orientation: Option<Orientation>,
    lay: impl FnOnce(Bed, (Flat, Orientation), &mut dyn FnMut() -> Id) -> Result<Vec<Module>, Refusal>,
) -> Result<(), Refusal> {
    let (at, part) = roofed(draft.scene, face)?;
    let scene = &*draft.scene;
    let building = scene
        .buildings
        .get(at)
        .ok_or(Refusal::of(Code::UnknownId))?;
    let field = building
        .fields
        .iter()
        .find(|field| field.face() == (part, face));
    let (module_type, size, orientation) = typed(scene, field, orientation)?;
    let bed = Bed::of(building, (part, face), &scene.module_types, |_| true);
    let bed = bed.ok_or_else(|| Refusal {
        code: Code::OffFace,
        ids: vec![face],
    })?;
    let joined = field.map(|field| field.id);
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
            carrier: Carrier::RoofFace { part, face },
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
    field: Option<&ModuleField>,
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
fn laid_last(scene: &Scene) -> Option<Id> {
    let fields = scene.buildings.iter().flat_map(|building| &building.fields);
    let last = fields
        .flat_map(|field| {
            field
                .modules
                .iter()
                .map(|module| (module.id, field.module_type))
        })
        .max_by_key(|&(id, _)| id);

    last.map(|(_, module_type)| module_type)
        .or_else(|| scene.module_types.first().map(|module_type| module_type.id))
}
