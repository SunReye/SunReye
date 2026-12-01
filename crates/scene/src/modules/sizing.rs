//! Resize on a module field (ADR 34): a side of its extent, read from its modules on its sheet,
//! pulled out fills what it gains in the field's rows and columns, 2 cm apart from its lower
//! left on; pulled in, it deletes the modules no longer wholly inside. Every module that stays
//! keeps its id, place and orientation; the last one deleted takes the field.

use serde::Deserialize;

use super::fit::{Area, Bed, TOLERANCE, area};
use super::laying::Axis;
use super::{GAP, Module, Orientation, datasheet, laid, rounded};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::scene::Scene;
use crate::{Code, Id, Refusal};

/// Lines a gained side holds at most, so a huge pull cannot stall the engine.
const LIMIT: i32 = 200;

/// A side of a field's extent on its sheet.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Side {
    Left,
    Right,
    Bottom,
    Top,
}

/// Pulls the side `side` of the field `id` out by `value` metres, in under zero.
///
/// # Errors
/// A number that is not finite; an id that is no field.
pub fn resized(draft: &mut Draft<'_>, id: Id, side: Side, value: f64) -> Result<(), Refusal> {
    if !value.is_finite() {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let Pulled {
        building,
        gone,
        places,
        orientation,
    } = planned(draft.scene, id, side, value)?;
    let laid: Vec<Module> = places
        .into_iter()
        .map(|at| Module {
            id: draft.id(),
            at,
            orientation,
        })
        .collect();
    let building = draft
        .scene
        .buildings
        .get_mut(building)
        .ok_or(Refusal::of(Code::UnknownId))?;

    for field in building.fields.iter_mut().filter(|field| field.id == id) {
        field.modules.retain(|module| !gone.contains(&module.id));
        field.modules.extend(laid.iter().cloned());
    }

    building.fields.retain(|field| !field.modules.is_empty());

    Ok(())
}

/// What a pull of a field changes: its building by its place in the scene, the modules that go
/// and the places of those it gains, in the field's orientation.
struct Pulled {
    building: usize,
    gone: Vec<Id>,
    places: Vec<Flat>,
    orientation: Orientation,
}

/// What pulling the side `side` of the field `id` in `scene` by `value` changes.
fn planned(scene: &Scene, id: Id, side: Side, value: f64) -> Result<Pulled, Refusal> {
    let found = scene
        .buildings
        .iter()
        .enumerate()
        .find_map(|(at, building)| {
            let field = building.fields.iter().find(|field| field.id == id)?;

            Some((at, building, field))
        });
    let (at, building, field) =
        found.ok_or_else(|| Refusal::missing(scene.ids().contains(&id), id))?;

    // A railing's field is one row along its side: it takes no pull.
    if field.face().is_none() {
        return Err(Refusal {
            code: Code::WrongKind,
            ids: vec![id],
        });
    }

    let typed = datasheet(&scene.module_types, field.module_type).ok_or_else(|| Refusal {
        code: Code::NoModuleType,
        ids: vec![id],
    })?;
    let areas: Vec<(Id, Area)> = field
        .modules
        .iter()
        .map(|module| (module.id, area(module.at, laid(typed, module.orientation))))
        .collect();
    let old = extent(&areas);
    let new = pulled(old, side, value);
    let gone: Vec<Id> = areas
        .iter()
        .filter(|(_, area)| !within(*area, new))
        .map(|(id, _)| *id)
        .collect();
    let bed = Bed::on(building, field.carrier, &scene.module_types, |id| {
        !gone.contains(&id)
    });
    let new_size = laid(typed, field.orientation);

    Ok(Pulled {
        building: at,
        places: bed
            .map(|bed| gained(&bed, (old, new), new_size))
            .unwrap_or_default(),
        gone,
        orientation: field.orientation,
    })
}

/// The smallest area round `areas`.
fn extent(areas: &[(Id, Area)]) -> Area {
    let start = [[f64::INFINITY; 2], [f64::NEG_INFINITY; 2]];

    areas.iter().fold(start, |[low, high], (_, [from, to])| {
        [
            [low[0].min(from[0]), low[1].min(from[1])],
            [high[0].max(to[0]), high[1].max(to[1])],
        ]
    })
}

/// `extent` with its side `side` pulled out by `value`.
fn pulled([[left, low], [right, high]]: Area, side: Side, value: f64) -> Area {
    match side {
        Side::Left => [[left - value, low], [right, high]],
        Side::Right => [[left, low], [right + value, high]],
        Side::Bottom => [[left, low - value], [right, high]],
        Side::Top => [[left, low], [right, high + value]],
    }
}

/// Whether `area` lies wholly inside `extent`.
fn within([from, to]: Area, [low, high]: Area) -> bool {
    from[0] >= low[0] - TOLERANCE
        && from[1] >= low[1] - TOLERANCE
        && to[0] <= high[0] + TOLERANCE
        && to[1] <= high[1] + TOLERANCE
}

/// The places of the field's rows and columns, from the lower left of `old` on, inside `new`
/// but not inside `old`, where a module `size` long fits on `bed`, row by row.
fn gained(bed: &Bed, (old, new): (Area, Area), size: Flat) -> Vec<Flat> {
    let lines = |axis: Axis| {
        let (anchor, pitch) = (axis.of(old[0]), axis.of(size) + GAP);
        let (low, high) = (axis.of(new[0]), axis.of(new[1]) - axis.of(size));
        let first = ((low - anchor) / pitch - TOLERANCE)
            .ceil()
            .max(-f64::from(LIMIT));
        let last = ((high - anchor) / pitch + TOLERANCE)
            .floor()
            .min(f64::from(LIMIT));

        std::iter::successors(Some(first), |line| Some(line + 1.0))
            .take_while(move |line| *line <= last)
            .map(move |line| pitch.mul_add(line, anchor))
            .collect::<Vec<f64>>()
    };
    let (across, up) = (lines(Axis::Across), lines(Axis::Up));
    let mut taken: Vec<Flat> = Vec::new();

    for at in up
        .iter()
        .flat_map(|&up| across.iter().map(move |&across| rounded([across, up])))
    {
        let area = area(at, size);
        let apart = |other: &Flat| super::fit::overlap(area, super::fit::area(*other, size), GAP);

        if !within(area, old) && bed.clear(area, GAP, 0.0) && !taken.iter().any(apart) {
            taken.push(at);
        }
    }

    taken
}
