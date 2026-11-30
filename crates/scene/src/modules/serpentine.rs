//! The order auto-stringing wires a field's modules in (ADR 35): a serpentine, row by row from
//! the lower left, so the cable between two rows stays short.

use super::{ModuleField, ModuleType, datasheet, laid};
use crate::Id;

/// Metres up its face a module's centre may lie over a row's lowest and still be in that row.
const BAND: f64 = 0.4;

/// The modules of `field` that `takes` lets through, in a serpentine over their centres on the
/// face's sheet: rows from the lowest, alternately left to right and right to left.
pub fn serpentine(
    field: &ModuleField,
    types: &[ModuleType],
    takes: impl Fn(Id) -> bool,
) -> Vec<Id> {
    let sheet = datasheet(types, field.module_type);
    let mut centres: Vec<(Id, [f64; 2])> = field
        .modules
        .iter()
        .filter(|module| takes(module.id))
        .map(|module| {
            let [across, up] = sheet.map_or([0.0; 2], |sheet| laid(sheet, module.orientation));

            (
                module.id,
                [module.at[0] + across / 2.0, module.at[1] + up / 2.0],
            )
        })
        .collect();

    centres.sort_by(|(_, a), (_, b)| a[1].total_cmp(&b[1]));

    let mut rows: Vec<Vec<(Id, [f64; 2])>> = Vec::new();

    for module in centres {
        let lowest = rows.last().and_then(|row| row.first()).map(|(_, at)| at[1]);

        match rows.last_mut() {
            Some(row) if lowest.is_some_and(|lowest| module.1[1] - lowest <= BAND) => {
                row.push(module);
            }
            _ => rows.push(vec![module]),
        }
    }

    let mut order = Vec::new();

    for (number, mut row) in rows.into_iter().enumerate() {
        row.sort_by(|(_, a), (_, b)| a[0].total_cmp(&b[0]));

        if number % 2 == 1 {
            row.reverse();
        }

        order.extend(row.into_iter().map(|(id, _)| id));
    }

    order
}
