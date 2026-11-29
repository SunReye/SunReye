//! What roof windows and existing PV share (ADR 35): a flat rectangle on one roof face, its
//! width across the slope and its length up it on the roof, so its footprint seen from above is
//! as long up the face as the pitch foreshortens it. A pane may be turned in its face.

use super::draw::Drawing;
use crate::Code;
use crate::flat::Flat;
use crate::roof::Frame;

/// How far a drawn pane stands proud of its roof, in metres, so that a ray strikes it before the
/// roof and it never fights its face's surface: a window's bars, its glass, a field.
pub const BARS: f64 = 0.03;
pub const GLASS: f64 = 0.015;
pub const FIELD: f64 = 0.02;

/// How wide a window's frame bars are, in metres.
const BAR: f64 = 0.05;

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde hands the field by reference"
)]
pub fn unturned(turn: &f64) -> bool {
    *turn == 0.0
}

/// A rectangle of `width` and `length` on `frame`, turned `turn` degrees.
#[derive(Clone, Copy)]
pub struct Pane {
    pub width: f64,
    pub length: f64,
    pub turn: f64,
}

impl Pane {
    /// Whether it has a positive size and a turn.
    pub fn sized(&self) -> bool {
        [self.width, self.length]
            .iter()
            .all(|size| size.is_finite() && *size > 0.0)
            && self.turn.is_finite()
    }

    /// The level offset in plan of the roof offset `[across, up]` along the pane's own axes: they
    /// are turned `turn` degrees in the face, on the roof, and only the part up the slope is
    /// shorter seen from above.
    pub fn plan(&self, frame: &Frame, [across, up]: Flat) -> Flat {
        let (sin, cos) = self.turn.to_radians().sin_cos();
        let (right, high) = (
            across * cos + up * sin,
            (up * cos - across * sin) * frame.flattening(),
        );

        [
            right * frame.across[0] + high * frame.up[0],
            right * frame.across[1] + high * frame.up[1],
        ]
    }

    /// Its corners about `centre` with the half sizes `half` on the roof, from its own lower left,
    /// counter-clockwise seen from above.
    fn corners(&self, frame: &Frame, centre: Flat, half: [f64; 2]) -> [Flat; 4] {
        let [wide, long] = half;

        [[-wide, -long], [wide, -long], [wide, long], [-wide, long]].map(|own| {
            let by = self.plan(frame, own);

            [centre[0] + by[0], centre[1] + by[1]]
        })
    }

    /// Its footprint about `centre` on `frame`, seen from above.
    pub fn footprint(&self, frame: &Frame, centre: Flat) -> [Flat; 4] {
        self.corners(frame, centre, [self.width / 2.0, self.length / 2.0])
    }

    /// Its corners on the roof, `lift` metres above it.
    pub fn footing(&self, frame: &Frame, centre: Flat, lift: f64) -> [[f64; 3]; 4] {
        self.footprint(frame, centre)
            .map(|at| [at[0], frame.height(at) + lift, at[1]])
    }

    /// Why it does not lie about `centre` on `frame`; none where it does.
    pub fn broken(&self, frame: &Frame, centre: Flat) -> Option<Code> {
        if !(self.sized() && centre.iter().all(|at| at.is_finite())) {
            return Some(Code::InvalidNumber);
        }

        (!frame.holds(&self.footprint(frame, centre))).then_some(Code::OffFace)
    }

    /// A window's pane: four bars of a frame, then the glass inset in it and under them.
    pub fn framed(&self, frame: &Frame, centre: Flat, drawing: &mut Drawing) {
        let bar = BAR.min(self.width / 4.0).min(self.length / 4.0);
        let lift =
            |corners: [Flat; 4], by: f64| corners.map(|at| [at[0], frame.height(at) + by, at[1]]);
        let outer = lift(self.footprint(frame, centre), BARS);
        let inner_flat = self.corners(
            frame,
            centre,
            [self.width / 2.0 - bar, self.length / 2.0 - bar],
        );
        let inner = lift(inner_flat, BARS);

        for (side, next) in (0..4).zip((0..4).cycle().skip(1)) {
            if let (Some(&a), Some(&b), Some(&b_in), Some(&a_in)) = (
                outer.get(side),
                outer.get(next),
                inner.get(next),
                inner.get(side),
            ) {
                drawing.quad([a, b, b_in, a_in]);
            }
        }

        drawing.finish(crate::Finish::Frame);
        drawing.quad(lift(inner_flat, GLASS));
        drawing.finish(crate::Finish::Glass);
    }
}
