//! A rack field (ADR 35 *Racks*, #987): rows of modules tilted off a flat roof face, a generator
//! that keeps its recipe. Its rectangle lies on its face as a pane does, its width along its rows
//! and its length from its front row back; its azimuth is the way its rectangle's front faces.
//! Its modules are made from the recipe, row by row from its front and column by column from its
//! left, the anchor corner, and their ids are stored by row and column.

use serde::{Deserialize, Serialize};
use sunreye_catalogue::modules::Datasheet;

use super::pane::{self, Pane};
use crate::flat::Flat;
use crate::modules::{GAP, Orientation, laid};
use crate::roof::Frame;
use crate::{Code, Id};

/// The usual tilt, in degrees.
pub const TILT: f64 = 15.0;

/// The usual rectangle, in modules: columns along a row, and rows.
const USUAL: [usize; 2] = [4, 2];

/// The most modules a rack field holds (ADR 35 *Racks*): the largest the benchmark drew within a
/// frame, 32 by 16.
pub const MOST: usize = 512;

/// Degrees a face may rise and still be flat enough to rack on: level, to the rounding.
const FLAT: f64 = 1e-6;

/// Metres two rows may overlap, or a rectangle fall short of a module, by the rounding of a size.
const TOLERANCE: f64 = 1e-6;

/// What a rack field stores beside its place as a roof item.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Rack {
    /// Metres along its rows.
    pub width: f64,
    /// Metres from its front row's front edge back, seen from above.
    pub length: f64,
    /// Degrees it is turned in its face, clockwise seen from above.
    #[serde(default, skip_serializing_if = "pane::unturned")]
    pub turn: f64,
    pub module_type: Id,
    /// Degrees its modules rise off its face.
    pub tilt: f64,
    /// Metres from one row's front edge to the next's, seen from above.
    pub spacing: f64,
    #[serde(default, skip_serializing_if = "portrait")]
    pub orientation: Orientation,
    /// Rows in pairs back to back, east and west (#988): not built yet, so never stored true.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub back_to_back: bool,
    /// Its modules' ids, row by row from its front, each from its left.
    pub modules: Vec<Vec<Id>>,
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde hands the field by reference"
)]
fn portrait(orientation: &Orientation) -> bool {
    *orientation == Orientation::Portrait
}

/// How a module of a rack stands: metres across its row, its depth seen from above and its rise.
#[derive(Clone, Copy, Debug)]
pub struct Stance {
    pub across: f64,
    pub depth: f64,
    pub rise: f64,
    /// Metres it reaches up its own slope.
    pub long: f64,
}

impl Stance {
    /// A module of `datasheet` lying `orientation`, tilted `tilt` degrees.
    pub fn of(datasheet: &Datasheet, orientation: Orientation, tilt: f64) -> Self {
        let [across, long] = laid(datasheet, orientation);
        let (sin, cos) = tilt.to_radians().sin_cos();

        Self {
            across,
            depth: long * cos,
            rise: long * sin,
            long,
        }
    }
}

/// The usual recipe of a rack of `datasheet`'s modules lying `orientation`, tilted `tilt`: its
/// rows apart by their depth and twice their rise, four columns and two rows, each length to the
/// centimetre above. Its modules are none yet.
pub fn usual(module_type: Id, datasheet: &Datasheet, orientation: Orientation, tilt: f64) -> Rack {
    let stance = Stance::of(datasheet, orientation, tilt);
    let above = |metres: f64| ((metres * 100.0) - TOLERANCE).ceil() / 100.0;
    let [columns, rows] = USUAL.map(|count| f64::from(u32::try_from(count).unwrap_or(1)));
    let spacing = above(2.0f64.mul_add(stance.rise, stance.depth));

    Rack {
        width: above(columns.mul_add(stance.across, (columns - 1.0) * GAP)),
        length: above((rows - 1.0).mul_add(spacing, stance.depth)),
        turn: 0.0,
        module_type,
        tilt,
        spacing,
        orientation,
        back_to_back: false,
        modules: Vec::new(),
    }
}

/// The turn that faces a rack on `frame` south: its rectangle's up pointing north.
pub fn southward(frame: &Frame) -> f64 {
    let north = [0.0, -1.0];
    let dot = |[x, z]: Flat| x * north[0] + z * north[1];

    dot(frame.across).atan2(dot(frame.up)).to_degrees() + 0.0
}

impl Rack {
    /// Its rectangle on its face.
    pub const fn pane(&self) -> Pane {
        Pane {
            width: self.width,
            length: self.length,
            turn: self.turn,
        }
    }

    /// The azimuth its modules face on `frame`, in degrees (ADR 17): the way its front faces.
    pub fn azimuth(&self, frame: &Frame) -> f64 {
        facing(self.pane().plan(frame, [0.0, 1.0]))
    }

    /// Whether its numbers are a rack's, wherever it lies: a rectangle, a tilt off level and short
    /// of upright, a spacing, and single rows.
    pub fn sized(&self) -> bool {
        self.pane().sized()
            && self.tilt.is_finite()
            && (0.0..90.0).contains(&self.tilt)
            && self.spacing.is_finite()
            && self.spacing > 0.0
            && !self.back_to_back
    }

    /// How many columns and rows its recipe makes of modules standing `stance`.
    pub fn counts(&self, stance: Stance) -> [usize; 2] {
        let fit = |room: f64, each: f64| {
            let count = (room / each + TOLERANCE).floor();

            #[expect(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "a count of modules, never under zero"
            )]
            let count = count.max(0.0) as usize;

            count
        };
        let columns = fit(self.width + GAP, stance.across + GAP);
        let rows = if self.length + TOLERANCE < stance.depth {
            0
        } else {
            fit(self.length - stance.depth, self.spacing) + 1
        };

        [columns, rows]
    }

    /// Whether its recipe makes more modules standing `stance` than a rack field holds: read
    /// before its grid is made, so that no ids are drawn for one.
    pub fn crowded(&self, stance: Stance) -> bool {
        let [columns, rows] = self.counts(stance);

        columns.saturating_mul(rows) > MOST
    }

    /// Why it does not stand about `centre` on `frame` with modules standing `stance`; none where
    /// it does. Nothing else on the face is looked at.
    pub fn broken(&self, frame: &Frame, centre: Flat, stance: Stance) -> Option<Code> {
        if !(self.sized() && centre.iter().all(|at| at.is_finite())) {
            return Some(Code::InvalidNumber);
        }

        if frame.plane().0 > FLAT {
            return Some(Code::PitchedFace);
        }

        self.crowding(stance)
            .or_else(|| self.pane().broken(frame, centre))
    }

    /// Why its recipe does not stand on level ground about `centre` with modules standing
    /// `stance`: a ground rack has no face to keep inside and no setback.
    pub fn broken_on_ground(&self, centre: Flat, stance: Stance) -> Option<Code> {
        if !(self.sized() && centre.iter().all(|at| at.is_finite())) {
            return Some(Code::InvalidNumber);
        }

        self.crowding(stance)
    }

    /// Why its rows touch, its rectangle holds no module, or it holds too many.
    fn crowding(&self, stance: Stance) -> Option<Code> {
        if self.spacing < stance.depth + TOLERANCE {
            return Some(Code::RowsTouch);
        }

        if self.counts(stance).contains(&0) {
            return Some(Code::NoRoom);
        }

        self.crowded(stance).then_some(Code::TooManyModules)
    }

    /// Its rows about `centre` on `frame`, of modules standing `stance`.
    pub fn rows(&self, frame: &Frame, centre: Flat, stance: Stance) -> Rows {
        let pane = self.pane();
        let [anchor, ..] = pane.footprint(frame, centre);
        let (sin, cos) = self.tilt.to_radians().sin_cos();
        let [across, up] = [[1.0, 0.0], [0.0, 1.0]].map(|own| pane.plan(frame, own));

        Rows {
            anchor: [anchor[0], frame.height(anchor), anchor[1]],
            across,
            up,
            slope: [up[0] * cos, sin, up[1] * cos],
            pitch: [stance.across + GAP, self.spacing],
            tilt: self.tilt,
        }
    }
}

/// Where a rack's modules stand: each module's place on the rack, its column's and its row's
/// offset from the anchor corner along the rack's rows and back, stands on its face level there
/// and rises along the slope.
#[derive(Clone, Copy, Debug)]
pub struct Rows {
    /// The anchor corner on the face: x, y, z.
    anchor: [f64; 3],
    /// Level, one long: along the rows, and back from the front.
    across: Flat,
    up: Flat,
    /// A metre up a module's slope: x, y, z.
    slope: [f64; 3],
    /// Metres from one column's left to the next's, and from one row's front to the next's.
    pitch: Flat,
    tilt: f64,
}

impl Rows {
    /// The place on the rack of the module in row `row` and column `column`.
    pub fn at(&self, [row, column]: [usize; 2]) -> Flat {
        let count = |index: usize| f64::from(u32::try_from(index).unwrap_or(u32::MAX));

        [count(column) * self.pitch[0], count(row) * self.pitch[1]]
    }

    /// The point of the place `at` on the rack, `up` metres up its module's slope and `lift`
    /// above: x, y, z.
    pub fn point(&self, at: Flat, up: f64, lift: f64) -> [f64; 3] {
        let [x, y, z] = self.anchor;
        let [across, back] = at;

        [
            x + across * self.across[0] + back * self.up[0] + up * self.slope[0],
            y + lift + up * self.slope[1],
            z + across * self.across[1] + back * self.up[1] + up * self.slope[2],
        ]
    }

    /// A module's sides from its lower left, across its row and up its slope, `size` long each:
    /// x, y, z each.
    pub fn sides(&self, size: Flat) -> [[f64; 3]; 2] {
        [
            [self.across[0] * size[0], 0.0, self.across[1] * size[0]],
            self.slope.map(|at| at * size[1]),
        ]
    }

    /// Its modules' tilt and azimuth in degrees (ADR 17): they face the way its front does.
    pub fn plane(&self) -> (f64, f64) {
        (self.tilt, facing(self.up))
    }
}

/// The azimuth in degrees (ADR 17) of what faces away from the level way `up`: 0 south, −90
/// east, 90 west.
fn facing(up: Flat) -> f64 {
    let [x, z] = [-up[0], -up[1]];

    (-x).atan2(z).to_degrees() + 0.0
}
