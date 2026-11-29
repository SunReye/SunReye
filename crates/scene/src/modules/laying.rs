//! Where Lay row lays modules (ADR 31): a row along its face's across or up, whichever the drag
//! is nearer, each module 2 cm past the last; its first module under the press, snapped 2 cm off
//! the nearest module's edges and in line with it.

use super::GAP;
use super::fit::{Area, area, overlap};
use crate::flat::Flat;

/// Metres: a module this near another takes its place from it.
const REACH: f64 = 0.2;
/// Metres: the steps a module lies in away from every other module.
const STEP: f64 = 0.01;
/// Modules a row holds at most, so a huge drag cannot stall the engine.
const LIMIT: u32 = 200;

/// Which way along a sheet.
#[derive(Clone, Copy)]
pub enum Axis {
    Across,
    Up,
}

impl Axis {
    pub const fn of(self, [across, up]: Flat) -> f64 {
        match self {
            Self::Across => across,
            Self::Up => up,
        }
    }

    const fn moved(self, [across, up]: Flat, to: f64) -> Flat {
        match self {
            Self::Across => [to, up],
            Self::Up => [across, to],
        }
    }
}

/// The lower left corners of a row of modules `size` long across and up, pressed at `pressed`
/// and dragged to `to` on the sheet, near the modules `others`.
pub fn row(pressed: Flat, to: Flat, size: Flat, others: &[Area]) -> Vec<Flat> {
    let corner = [pressed[0] - size[0] / 2.0, pressed[1] - size[1] / 2.0];
    let start = snapped(corner, size, others);
    let drag = [to[0] - pressed[0], to[1] - pressed[1]];
    let axis = if drag[1].abs() > drag[0].abs() {
        Axis::Up
    } else {
        Axis::Across
    };
    let pitch = axis.of(size) + GAP;
    let reach = axis.of(drag);

    (0..LIMIT)
        .map(f64::from)
        .take_while(|step| step * pitch <= reach.abs())
        .map(|step| {
            let along = axis.of(start) + reach.signum() * step * pitch;

            axis.moved(start, snap(along, 1e-6))
        })
        .collect()
}

/// A module's corner near `wanted`: each way on its own, 2 cm off the edges of the modules within
/// reach or in line with them; else on whole centimetres.
pub fn snapped(wanted: Flat, size: Flat, others: &[Area]) -> Flat {
    let near: Vec<&Area> = others
        .iter()
        .filter(|other| overlap(area(wanted, size), **other, REACH))
        .collect();
    let along = |axis: Axis| {
        let (want, extent) = (axis.of(wanted), axis.of(size));
        let lines = near.iter().flat_map(|[low, high]| {
            let (low, high) = (axis.of(*low), axis.of(*high));

            [high + GAP, low - GAP - extent, low, high - extent]
        });

        lines
            .map(|line| ((line - want).abs(), line))
            .filter(|(off, _)| *off <= REACH)
            .min_by(|(one, _), (other, _)| one.total_cmp(other))
            .map_or_else(|| snap(want, STEP), |(_, line)| snap(line, 1e-6))
    };

    [along(Axis::Across), along(Axis::Up)]
}

/// `value` on the nearest `step`, rounding's noise off and never −0.
fn snap(value: f64, step: f64) -> f64 {
    (value / step).round() * step + 0.0
}
