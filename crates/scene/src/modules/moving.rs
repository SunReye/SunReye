//! Where Move takes modules (ADR 31): in their face's plane, the group on each face snapped as
//! its first module would be laid there, 2 cm off the nearest module that stays and in line
//! with it, else on whole centimetres.

use std::collections::BTreeMap;

use super::fit::{self, Bed};
use super::{datasheet, laid, laying, rounded};
use crate::flat::Flat;
use crate::scene::{Building, Scene};
use crate::{Id, Refusal};

/// Moves the modules `ids` of `scene` by the plan `offset`, x and z.
///
/// # Errors
/// The first module that would not fit, as [`fit::placed`] has it.
pub fn moved(scene: &mut Scene, ids: &[Id], offset: Flat) -> Result<(), Refusal> {
    let Scene {
        buildings,
        module_types,
        ..
    } = scene;

    for building in buildings.iter_mut() {
        for (face, shift) in shifts(building, module_types, ids, offset) {
            let fields = building
                .fields
                .iter_mut()
                .filter(|field| field.face() == face);
            let modules = fields.flat_map(|field| &mut field.modules);

            for module in modules.filter(|module| ids.contains(&module.id)) {
                module.at = rounded([module.at[0] + shift[0], module.at[1] + shift[1]]);
            }
        }

        fit::placed(building, module_types, ids)?;
    }

    Ok(())
}

/// How far each face's group of `ids` in `building` moves on its sheet.
fn shifts(
    building: &Building,
    types: &[super::ModuleType],
    ids: &[Id],
    [x, z]: Flat,
) -> BTreeMap<(Id, Id), Flat> {
    let mut first: BTreeMap<(Id, Id), (Id, Flat, Flat)> = BTreeMap::new();

    for field in &building.fields {
        let Some(datasheet) = datasheet(types, field.module_type) else {
            continue;
        };
        let named = field
            .modules
            .iter()
            .filter(|module| ids.contains(&module.id));

        for module in named {
            let size = laid(datasheet, module.orientation);
            let earliest = first
                .entry(field.face())
                .or_insert((module.id, module.at, size));

            if module.id < earliest.0 {
                *earliest = (module.id, module.at, size);
            }
        }
    }

    first
        .into_iter()
        .filter_map(|(face, (_, at, size))| {
            let bed = Bed::of(building, face, types, |id| !ids.contains(&id))?;
            let [plan_x, plan_z] = bed.sheet.plan(at);
            let wanted = bed.sheet.at([plan_x + x, plan_z + z]);
            let others: Vec<_> = bed.modules.iter().map(|&(_, area)| area).collect();
            let snapped = laying::snapped(wanted, size, &others);
            Some((face, [snapped[0] - at[0], snapped[1] - at[1]]))
        })
        .collect()
}
