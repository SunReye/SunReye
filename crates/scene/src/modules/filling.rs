//! Where Fill face lays modules (ADR 35): the free roof row by row from the setback's lower
//! left, or centred in it, by fill rules passed with each call and never stored. A face traced a
//! few millimetres off square can leave its first column or row crossing the setback all along:
//! moved in a centimetre at a time, five times at most, it is kept only where it lays more.

use serde::Deserialize;

use super::fit::{Bed, area};
use super::laying::Axis;
use super::{GAP, rounded};
use crate::flat::Flat;

/// Lines a filled side holds at most, so a huge face cannot stall the engine.
const LIMIT: u32 = 200;
/// Centimetre steps a first column or row that holds no module moves in at most.
const SKEW: u32 = 5;
/// Metres of one such step.
const STEP: f64 = 0.01;

/// How Fill face lays the free roof; the default is the builder's own.
#[derive(Clone, Copy, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", default, deny_unknown_fields)]
pub struct FillRules {
    /// Metres between two modules; under 2 cm, 2 cm.
    pub gap: f64,
    pub alignment: Alignment,
    /// Metres kept free round each roof item and each part's wall line on the face.
    pub keep_out: f64,
}

impl Default for FillRules {
    fn default() -> Self {
        Self {
            gap: GAP,
            alignment: Alignment::LowerLeft,
            keep_out: 0.0,
        }
    }
}

impl FillRules {
    /// Whether every number is one a rule may be: finite and not under zero.
    pub fn sound(&self) -> bool {
        [self.gap, self.keep_out]
            .iter()
            .all(|value| value.is_finite() && *value >= 0.0)
    }
}

/// Where the filled rows and columns start.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Alignment {
    /// At the setback's lower left.
    #[default]
    LowerLeft,
    /// The roof the rows and columns leave inside the setback shared out on both sides.
    Centred,
}

/// The lower left corners `rules` fill `bed` with, of modules `size` across and up, row by row.
pub fn filled(bed: &Bed, size: Flat, rules: FillRules) -> Vec<Flat> {
    let gap = rules.gap.max(GAP);
    // A railing side holds one row, from its floor.
    let upright = bed.sheet.upright_of().is_some();
    let lines = |start: f64, axis: Axis| {
        let (extent, (_, high)) = (axis.of(size), span(bed, axis));
        let most = if upright && matches!(axis, Axis::Up) {
            1
        } else {
            LIMIT
        };

        (0..most)
            .map(move |line| (extent + gap).mul_add(f64::from(line), start))
            .take_while(move |near| near + extent <= high)
    };
    let fits = |at: Flat| bed.clear(area(at, size), gap, rules.keep_out);
    let lay = |[across, up]: Flat| -> Vec<Flat> {
        lines(up, Axis::Up)
            .flat_map(|up| lines(across, Axis::Across).map(move |across| rounded([across, up])))
            .filter(|&at| fits(at))
            .collect()
    };
    let square = [Axis::Across, Axis::Up].map(|axis| {
        let extent = axis.of(size);

        match axis {
            Axis::Up if upright => span(bed, axis).0,
            Axis::Across | Axis::Up => {
                first(rules.alignment, bed.setback, [extent, gap], span(bed, axis))
            }
        }
    });
    let laid = lay(square);
    let column = |[across, up]: Flat| lines(up, Axis::Up).any(|up| fits(rounded([across, up])));
    let row =
        |[across, up]: Flat| lines(across, Axis::Across).any(|across| fits(rounded([across, up])));

    nudged(square, column, row)
        .map(lay)
        .filter(|shifted| shifted.len() > laid.len())
        .unwrap_or(laid)
}

/// The lowest and highest the face's outline reaches along `axis` of its sheet.
fn span(bed: &Bed, axis: Axis) -> (f64, f64) {
    let along = bed.sheet.outline.iter().flatten().map(|&at| axis.of(at));

    along.fold((f64::INFINITY, f64::NEG_INFINITY), |(low, high), at| {
        (low.min(at), high.max(at))
    })
}

/// Where the first column or row lies under `alignment`, of modules `extent` long and `gap`
/// apart that way, on an outline from `low` to `high`.
fn first(alignment: Alignment, setback: f64, [extent, gap]: Flat, (low, high): (f64, f64)) -> f64 {
    match alignment {
        Alignment::LowerLeft => low + setback,
        Alignment::Centred => {
            let pitch = extent + gap;
            let free = 2.0f64.mul_add(-setback, high - low);
            let count = ((free + gap) / pitch).floor().clamp(0.0, f64::from(LIMIT));
            let spare = pitch.mul_add(-count, free + gap).max(0.0);

            low + setback + spare / 2.0
        }
    }
}

/// `start` with its column, its row or both a centimetre further in for each step that holds no
/// module, five at most; none where neither moves.
fn nudged(start: Flat, column: impl Fn(Flat) -> bool, row: impl Fn(Flat) -> bool) -> Option<Flat> {
    let step = |at: f64, holds: bool| if holds { at } else { at + STEP };
    let mut at = start;
    let mut moved = false;

    for _ in 0..SKEW {
        let (column, row) = (column(at), row(at));

        if column && row {
            break;
        }

        at = rounded([step(at[0], column), step(at[1], row)]);
        moved = true;
    }

    moved.then_some(at)
}
