//! Flow lines (ADR 34 *The grid object and flow lines*, #984): the lines between objects power
//! runs between, derived from the document alone on every read and never stored. A line is keyed
//! by what it runs from, a string or an equipment object, which has one line at most.

mod ends;
mod route;

use std::cell::OnceCell;

use serde::Serialize;

use crate::Id;
use crate::items::EquipmentKind;
use crate::roof::Roofs;
use crate::scene::Scene;
use ends::{End, Object};
use route::Ground;

/// One flow line: what it runs from and to, its current, and its points, x, y, z, from its
/// start to its end. An answer's line without points is one that went.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub from: Id,
    pub to: Id,
    /// What it runs from, and that one's device: what the host reads its live power by (#985).
    pub kind: Source,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
    pub current: Current,
    pub points: Vec<[f64; 3]>,
}

/// What a flow line runs from: a string, or an equipment object of a kind but the grid object.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Source {
    String,
    Inverter,
    Battery,
    Meter,
    Wallbox,
}

/// Direct current, from modules and a hybrid's battery to their inverter, or alternating, from
/// what feeds the house's AC side to the grid connection.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Current {
    Dc,
    Ac,
}

/// Every flow line of `scene`, by what it runs from.
pub fn of(scene: &Scene) -> Vec<Line> {
    let mut roofs = Roofs::default();
    let objects = ends::objects(scene, &mut roofs);

    if objects.is_empty() {
        return Vec::new();
    }

    // Worked out only where a line runs: a scene of many buildings and no lines pays nothing.
    let ground = OnceCell::new();
    let ground = || ground.get_or_init(|| Ground::of(scene));
    let inverter = |device: Option<u32>| {
        objects
            .iter()
            .find(|object| object.kind == EquipmentKind::Inverter && object.device == device)
    };
    let grid = objects
        .iter()
        .find(|object| object.kind == EquipmentKind::Grid);
    let mut lines = Vec::new();

    for string in &scene.strings {
        let to = string.device.and_then(|device| inverter(Some(device)));
        let from = to.and_then(|_| ends::module(scene, &string.modules, &mut roofs));

        if let Some((to, from)) = to.zip(from) {
            let source = (string.id, Source::String, string.device);

            lines.push(line(source, &from, (to, Current::Dc), ground()));
        }
    }

    for object in &objects {
        let hybrid = (object.kind == EquipmentKind::Battery)
            .then(|| inverter(object.device))
            .flatten();
        let (to, current, kind) = match object.kind {
            EquipmentKind::Grid => continue,
            EquipmentKind::Battery if hybrid.is_some() => (hybrid, Current::Dc, Source::Battery),
            EquipmentKind::Battery => (grid, Current::Ac, Source::Battery),
            EquipmentKind::Inverter => (grid, Current::Ac, Source::Inverter),
            EquipmentKind::Meter => (grid, Current::Ac, Source::Meter),
            EquipmentKind::Wallbox => (grid, Current::Ac, Source::Wallbox),
        };

        if let Some(to) = to {
            let source = (object.id, kind, object.device);

            lines.push(line(source, &object.end, (to, current), ground()));
        }
    }

    lines.sort_by_key(|line| line.from);

    lines
}

/// Every line of `after`, and each line of `before` gone since without points: what a load's
/// answer carries, as it draws everything anew.
pub fn anew(before: &[Line], after: &[Line]) -> Vec<Line> {
    sorted(after.iter().cloned().chain(gone(before, after)))
}

/// The lines of `after` new or changed since `before`, and each line of `before` gone since
/// without points: what an answer carries.
pub fn between(before: &[Line], after: &[Line]) -> Vec<Line> {
    let changed = after.iter().filter(|line| !before.contains(line)).cloned();

    sorted(changed.chain(gone(before, after)))
}

/// Each line of `before` whose object `after` has no line from, without points.
fn gone<'a>(before: &'a [Line], after: &'a [Line]) -> impl Iterator<Item = Line> + 'a {
    before
        .iter()
        .filter(|line| after.iter().all(|other| other.from != line.from))
        .map(|line| Line {
            points: Vec::new(),
            ..line.clone()
        })
}

fn sorted(lines: impl Iterator<Item = Line>) -> Vec<Line> {
    let mut lines: Vec<Line> = lines.collect();

    lines.sort_by_key(|line| line.from);

    lines
}

/// The line from `end` of what `source` names, its id, kind and device, to `to`: down from it,
/// along the ground and up to the other.
fn line(
    (from, kind, device): (Id, Source, Option<u32>),
    end: &End,
    (to, current): (&Object, Current),
    ground: &Ground,
) -> Line {
    let (start, finish) = (stepped(end, ground), stepped(&to.end, ground));
    let along = ground.route(start.ground, finish.ground);
    let mut points: Vec<[f64; 3]> = Vec::new();
    let path = start
        .drop
        .into_iter()
        .chain(along.into_iter().map(|[x, z]| [x, route::LIFT, z]))
        .chain(finish.drop.into_iter().rev());

    for at in path {
        if points.last().is_none_or(|&last| apart(last, at)) {
            points.push(at);
        }
    }

    Line {
        from,
        to: to.id,
        kind,
        device,
        current,
        points,
    }
}

/// `end` where its ground lies outside every outline; else one that runs level from where it
/// leaves its object to just outside the nearest outline's side, then down: as from a dormer's
/// wall, or where a fall line stops short of the eave.
fn stepped(end: &End, ground: &Ground) -> End {
    let Some(out) = ground.outside(end.ground) else {
        return End {
            drop: end.drop.clone(),
            ground: end.ground,
        };
    };
    // All but its last point, on the ground; one on the ground keeps its place there.
    let mut left: Vec<[f64; 3]> = end.drop.clone();

    left.pop();

    if left.is_empty() {
        left.push([end.ground[0], route::LIFT, end.ground[1]]);
    }

    let high = left.last().map_or(route::LIFT, |at| at[1]);

    End {
        drop: [
            left,
            vec![[out[0], high, out[1]], [out[0], route::LIFT, out[1]]],
        ]
        .concat(),
        ground: out,
    }
}

fn apart(one: [f64; 3], other: [f64; 3]) -> bool {
    one.iter()
        .zip(other)
        .any(|(a, b)| (a - b).abs() > crate::flat::NEAR)
}
