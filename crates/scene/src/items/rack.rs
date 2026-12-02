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

/// The tilt a rack field takes back to back, in degrees (ADR 35).
pub const PAIRED_TILT: f64 = 10.0;

/// Metres kept between two pairs of rows to walk through, beyond their depth.
const MAINTENANCE: f64 = 0.3;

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
    /// Rows in pairs back to back, west and east (#988): its rows run from its front back, each
    /// pair's first row facing its azimuth's west, the second its east, their top edges meeting;
    /// its spacing runs from one pair's west edge to the next's.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub back_to_back: bool,
    /// Its modules' ids, row by row from its front, each from its left (back to back, from its
    /// left, each from its front); none at a place left
    /// out.
    pub modules: Vec<Vec<Option<Id>>>,
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde hands the field by reference"
)]
fn portrait(orientation: &Orientation) -> bool {
    *orientation == Orientation::Portrait
}

/// How a module of a rack stands: metres across its row, its depth seen from above and its rise.
#[derive(Clone, Copy, Debug, Default)]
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
    let [columns, rows] = USUAL.map(|count| f64::from(u32::try_from(count).unwrap_or(1)));
    let spacing = spaced(stance, false);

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

/// `metres` to the centimetre above.
fn above(metres: f64) -> f64 {
    ((metres * 100.0) - TOLERANCE).ceil() / 100.0
}

/// The usual spacing of rows of modules standing `stance`: single rows' depth and twice their
/// rise apart; back to back, a pair's depth and a maintenance gap. To the centimetre above.
pub fn spaced(stance: Stance, back_to_back: bool) -> f64 {
    above(if back_to_back {
        2.0f64.mul_add(stance.depth, MAINTENANCE)
    } else {
        2.0f64.mul_add(stance.rise, stance.depth)
    })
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

    /// The azimuth its front faces on `frame`, in degrees (ADR 17): its single rows' modules'.
    pub fn azimuth(&self, frame: &Frame) -> f64 {
        facing(self.pane().plan(frame, [0.0, 1.0]))
    }

    /// Whether its numbers are a rack's, wherever it lies: a rectangle, a tilt off level and short
    /// of upright, and a spacing.
    pub fn sized(&self) -> bool {
        self.pane().sized()
            && self.tilt.is_finite()
            && (0.0..90.0).contains(&self.tilt)
            && self.spacing.is_finite()
            && self.spacing > 0.0
    }

    /// Rows a step of its spacing holds, and metres they reach back, of modules standing
    /// `stance`: one row, or back to back a pair.
    fn step(&self, stance: Stance) -> (usize, f64) {
        if self.back_to_back {
            (2, 2.0 * stance.depth)
        } else {
            (1, stance.depth)
        }
    }

    /// Where the module in row `row` and column `column` of modules standing `stance` stands:
    /// its column's offset along its row and its low edge's from its first row's, and whether it
    /// is a pair's second row.
    pub fn place(&self, stance: Stance, [row, column]: [usize; 2]) -> (Flat, bool) {
        let count = |index: usize| f64::from(u32::try_from(index).unwrap_or(u32::MAX));
        let (each, reach) = self.step(stance);
        let back = row % each == 1;
        let low = count(row / each).mul_add(self.spacing, if back { reach } else { 0.0 });

        ([count(column) * (stance.across + GAP), low], back)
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
        let (each, reach) = self.step(stance);
        let [along, over] = if self.back_to_back {
            [self.length, self.width]
        } else {
            [self.width, self.length]
        };
        let columns = fit(along + GAP, stance.across + GAP);
        let rows = if over + TOLERANCE < reach {
            0
        } else {
            each * (fit(over - reach, self.spacing) + 1)
        };

        [columns, rows]
    }

    /// Whether its rows of modules standing `stance` touch: back to back, its pairs.
    pub fn touches(&self, stance: Stance) -> bool {
        self.spacing < self.step(stance).1 + TOLERANCE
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
        if self.touches(stance) {
            return Some(Code::RowsTouch);
        }

        if self.counts(stance).contains(&0) {
            return Some(Code::NoRoom);
        }

        self.crowded(stance).then_some(Code::TooManyModules)
    }

    /// Its rows about `centre` on `frame`, from its front left, the corner a resize keeps: along
    /// its width, each row behind the last; back to back, back along its length, each pair east
    /// of the last.
    pub fn rows(&self, frame: &Frame, centre: Flat) -> Rows {
        let pane = self.pane();
        let [anchor, ..] = pane.footprint(frame, centre);
        let (sin, cos) = self.tilt.to_radians().sin_cos();
        let axes = if self.back_to_back {
            [[0.0, 1.0], [1.0, 0.0]]
        } else {
            [[1.0, 0.0], [0.0, 1.0]]
        };
        let [across, up] = axes.map(|own| pane.plan(frame, own));

        Rows {
            anchor: [anchor[0], frame.height(anchor), anchor[1]],
            across,
            up,
            slope: [up[0] * cos, sin, up[1] * cos],
            tilt: self.tilt,
            pairs: self.back_to_back,
        }
    }
}

/// Where a rack's modules stand: each module's place on the rack, its column's offset from the
/// anchor corner along the rack's rows and its low edge's back, stands on its face level there
/// and rises along its slope: away from where its row faces, which a pair's second row turns.
#[derive(Clone, Copy, Debug)]
pub struct Rows {
    /// The anchor corner on the face: x, y, z.
    anchor: [f64; 3],
    /// Level, one long: along the rows, and back from the front.
    across: Flat,
    up: Flat,
    /// A metre up a front row module's slope: x, y, z.
    slope: [f64; 3],
    tilt: f64,
    /// Back to back: its rows run back from its front, so a pair's first row is drawn from its
    /// far end to keep its face up.
    pairs: bool,
}

impl Rows {
    /// Whether a module of a pair's second row where `back`, else its first, runs against the
    /// rows' way seen from its face: its lower left at its row's far end.
    pub const fn mirrored(&self, back: bool) -> bool {
        back != self.pairs
    }

    /// A metre up the slope of a module facing its pair's second row where `back`, else its first.
    const fn slope(&self, back: bool) -> [f64; 3] {
        let [x, y, z] = self.slope;

        if back { [-x, y, -z] } else { [x, y, z] }
    }

    /// The footprint seen from above of a module `size` long across its row and up its slope at
    /// the place `at`, of a pair's second row where `back`: its corners round.
    pub fn footprint(&self, at: Flat, size: Flat, back: bool) -> [Flat; 4] {
        let depth = size[1] * self.tilt.to_radians().cos();
        let [across, low] = at;
        let [front, rear] = if back {
            [low - depth, low]
        } else {
            [low, low + depth]
        };
        let plan = |[along, from]: Flat| {
            [
                self.anchor[0] + along * self.across[0] + from * self.up[0],
                self.anchor[2] + along * self.across[1] + from * self.up[1],
            ]
        };

        [
            [across, front],
            [across + size[0], front],
            [across + size[0], rear],
            [across, rear],
        ]
        .map(plan)
    }

    /// The point of the place `at` on the rack, `up` metres up the slope of a module facing its
    /// back where `back`, and `lift` above: x, y, z.
    pub fn point(&self, at: Flat, up: f64, lift: f64, back: bool) -> [f64; 3] {
        let [x, y, z] = self.anchor;
        let [across, low] = at;
        let slope = self.slope(back);

        [
            x + across * self.across[0] + low * self.up[0] + up * slope[0],
            y + lift + up * slope[1],
            z + across * self.across[1] + low * self.up[1] + up * slope[2],
        ]
    }

    /// The sides of a module of a pair's second row where `back`, from its lower left seen from
    /// its face, across its row and up its slope, `size` long each: x, y, z each.
    pub fn sides(&self, size: Flat, back: bool) -> [[f64; 3]; 2] {
        let across = if self.mirrored(back) {
            -size[0]
        } else {
            size[0]
        };

        [
            [self.across[0] * across, 0.0, self.across[1] * across],
            self.slope(back).map(|at| at * size[1]),
        ]
    }

    /// The tilt and azimuth in degrees (ADR 17) of a module of a pair's second row where `back`,
    /// else its front.
    pub fn plane(&self, back: bool) -> (f64, f64) {
        let front = facing(self.up);
        let azimuth = if !back {
            front
        } else if front > 0.0 {
            front - 180.0
        } else {
            front + 180.0
        };

        (self.tilt, azimuth + 0.0)
    }
}

/// The azimuth in degrees (ADR 17) of what faces away from the level way `up`: 0 south, −90
/// east, 90 west.
fn facing(up: Flat) -> f64 {
    let [x, z] = [-up[0], -up[1]];

    (-x).atan2(z).to_degrees() + 0.0
}
