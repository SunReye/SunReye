//! What an edit of the roof does to the modules on it (ADR 31, ADR 34), settled once after every
//! operation. A place counts from its face's outline's lower left, so an edit that moves that
//! corner would shift every module: where the outline changed on its sheet, each module keeps
//! where it lay on the roof instead. A building moved or turned whole keeps its outline on the
//! sheet, and its modules go along. A roof item or a part laid onto modules removes those it
//! covers (ADR 35); a field goes with its last module.

use super::fit::{Bed, TOLERANCE, area};
use super::{ModuleType, Sheet};
use crate::Id;
use crate::flat::Flat;
use crate::scene::{Building, Scene};

/// Settles the modules of `scene`, as it was `before` the operation.
pub fn settled(before: &Scene, scene: &mut Scene) {
    let Scene {
        buildings,
        module_types,
        ..
    } = scene;

    for building in buildings {
        let was = before.buildings.iter().find(|was| was.id == building.id);

        if let Some(was) = was.filter(|was| *was != building) {
            anchored(was, building);
            uncovered((was, &before.module_types), building, module_types);
        }
    }
}

/// Takes out of `building` each module that something covers now that did not cover it in
/// `was`, and each field left empty.
fn uncovered(was: (&Building, &[ModuleType]), building: &mut Building, types: &[ModuleType]) {
    let covered: Vec<Id> = building
        .fields
        .iter()
        .filter_map(|field| {
            let bed = Bed::of(building, field.face(), types, |_| false)?;
            let size = |types: &[ModuleType], id, orientation| {
                Some(super::laid(super::datasheet(types, id)?, orientation))
            };
            let old = was.0.fields.iter().find(|old| old.id == field.id);
            let old_bed = old.and_then(|old| Bed::of(was.0, old.face(), was.1, |_| false));
            let covering = move |id: Id| {
                let old = old?;
                let module = old.modules.iter().find(|module| module.id == id)?;
                let size = size(was.1, old.module_type, module.orientation)?;

                Some(old_bed.as_ref()?.covering(area(module.at, size)))
            };

            Some(
                field
                    .modules
                    .iter()
                    .filter_map(move |module| {
                        let size = size(types, field.module_type, module.orientation)?;
                        let now = bed.covering(area(module.at, size));
                        let then = covering(module.id).unwrap_or_default();

                        now.iter().any(|id| !then.contains(id)).then_some(module.id)
                    })
                    .collect::<Vec<Id>>(),
            )
        })
        .flatten()
        .collect();

    if covered.is_empty() {
        return;
    }

    for field in &mut building.fields {
        field.modules.retain(|module| !covered.contains(&module.id));
    }

    building.fields.retain(|field| !field.modules.is_empty());
}

/// Re-anchors each field of `building` whose face's outline changed on its sheet since `was`.
fn anchored(was: &Building, building: &mut Building) {
    let sheets: Vec<(Id, Option<(Sheet, Sheet)>)> = building
        .fields
        .iter()
        .map(|field| {
            let old = was.fields.iter().find(|old| old.id == field.id);
            let sheets =
                old.and_then(|old| Some((sheet(was, old.face())?, sheet(building, field.face())?)));

            (field.id, sheets)
        })
        .collect();

    for (id, sheets) in sheets {
        let Some((old, new)) = sheets.filter(|(old, new)| !alike(old, new)) else {
            continue;
        };
        let field = building.fields.iter_mut().find(|field| field.id == id);

        for module in field.into_iter().flat_map(|field| &mut field.modules) {
            module.at = rounded(new.at(old.plan(module.at)));
        }
    }
}

/// The sheet of the face `face` of `part` in `building`.
fn sheet(building: &Building, (part, face): (Id, Id)) -> Option<Sheet> {
    let part = building.parts.iter().find(|own| own.id == part)?;

    Sheet::of(building, part, face)
}

/// Whether two sheets lay the same outline.
fn alike(one: &Sheet, other: &Sheet) -> bool {
    let near =
        |a: Flat, b: Flat| (a[0] - b[0]).abs() <= TOLERANCE && (a[1] - b[1]).abs() <= TOLERANCE;

    one.outline.len() == other.outline.len()
        && one
            .outline
            .iter()
            .zip(&other.outline)
            .all(|(a, b)| near(a[0], b[0]) && near(a[1], b[1]))
}

/// A place on the micrometre, so that rounding's noise never reaches the document.
fn rounded(at: Flat) -> Flat {
    at.map(|value| (value * 1e6).round() / 1e6 + 0.0)
}
