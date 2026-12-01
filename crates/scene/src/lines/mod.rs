//! Flow lines (ADR 34 *The grid object and flow lines*, #984): the lines between objects power
//! runs between, derived from the document alone on every read and never stored. A line is keyed
//! by what it runs from, a string or an equipment object, which has one line at most.

mod ends;
mod route;

use std::cell::OnceCell;

use serde::Serialize;

use crate::Id;
use crate::items::EquipmentKind;
use crate::scene::Scene;
use ends::{End, Object, Roofs};
use route::Ground;

/// One flow line: what it runs from and to, its current, and its points, x, y, z, from its
/// start to its end. An answer's line without points is one that went.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub struct Line {
    pub from: Id,
    pub to: Id,
    pub current: Current,
    pub points: Vec<[f64; 3]>,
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
            lines.push(line((string.id, &from), to, Current::Dc, ground()));
        }
    }

    for object in &objects {
        let hybrid = (object.kind == EquipmentKind::Battery)
            .then(|| inverter(object.device))
            .flatten();
        let (to, current) = match object.kind {
            EquipmentKind::Grid => continue,
            EquipmentKind::Battery if hybrid.is_some() => (hybrid, Current::Dc),
            EquipmentKind::Inverter
            | EquipmentKind::Battery
            | EquipmentKind::Meter
            | EquipmentKind::Wallbox => (grid, Current::Ac),
        };

        if let Some(to) = to {
            lines.push(line((object.id, &object.end), to, current, ground()));
        }
    }

    lines.sort_by_key(|line| line.from);

    lines
}

/// The lines of `after` new or changed since `before`, and each line of `before` gone since
/// without points: what an answer carries.
pub fn between(before: &[Line], after: &[Line]) -> Vec<Line> {
    let changed = after.iter().filter(|line| !before.contains(line)).cloned();
    let gone = before
        .iter()
        .filter(|line| after.iter().all(|other| other.from != line.from))
        .map(|line| Line {
            points: Vec::new(),
            ..line.clone()
        });
    let mut lines: Vec<Line> = changed.chain(gone).collect();

    lines.sort_by_key(|line| line.from);

    lines
}

/// The line from `end` of `from` to `to`: down from it, along the ground and up to the other.
fn line((from, end): (Id, &End), to: &Object, current: Current, ground: &Ground) -> Line {
    let along = ground.route(end.ground, to.end.ground);
    let mut points: Vec<[f64; 3]> = Vec::new();
    let path = end
        .drop
        .iter()
        .copied()
        .chain(along.into_iter().map(|[x, z]| [x, route::LIFT, z]))
        .chain(to.end.drop.iter().rev().copied());

    for at in path {
        if points.last().is_none_or(|&last| apart(last, at)) {
            points.push(at);
        }
    }

    Line {
        from,
        to: to.id,
        current,
        points,
    }
}

fn apart(one: [f64; 3], other: [f64; 3]) -> bool {
    one.iter()
        .zip(other)
        .any(|(a, b)| (a - b).abs() > crate::flat::NEAR)
}
