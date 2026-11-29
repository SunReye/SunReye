//! Roof chimneys (ADR 35): upright boxes on one roof face. A chimney's footprint is a level
//! rectangle about its centre, its width across the slope and its depth along the fall line,
//! turned in its face's frame clockwise seen from above; its top lies level, its height above
//! the roof where its upper side meets it.

use serde::{Deserialize, Serialize};

use super::draw::Drawing;
use crate::flat::Flat;
use crate::roof::Frame;
use crate::{Code, Finish, Mesh};

/// What a roof chimney stores beside its place as a roof item.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Chimney {
    pub width: f64,
    pub depth: f64,
    pub height: f64,
    /// Degrees it is turned in its face, clockwise seen from above with the eave below.
    #[serde(default, skip_serializing_if = "unturned")]
    pub turn: f64,
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde hands the field by reference"
)]
fn unturned(turn: &f64) -> bool {
    *turn == 0.0
}

/// A new one's size where none is given, in metres: width, depth and height.
pub const USUAL: [f64; 3] = [0.6, 0.6, 1.0];

/// The smallest size a drag leaves it, in metres.
pub const SMALLEST: f64 = 0.1;

/// The across and up of `frame` turned `turn` degrees clockwise seen from above, level and one
/// long: what a roof item turned in its face measures by.
pub fn axes(frame: &Frame, turn: f64) -> [Flat; 2] {
    let (sin, cos) = turn.to_radians().sin_cos();
    let ([ax, az], [ux, uz]) = (frame.across, frame.up);

    [
        [cos * ax - sin * ux, cos * az - sin * uz],
        [sin * ax + cos * ux, sin * az + cos * uz],
    ]
}

impl Chimney {
    /// Whether it has a positive size and a turn: what a stored one has wherever it lies.
    pub fn sized(&self) -> bool {
        let sizes = [self.width, self.depth, self.height];

        sizes.iter().all(|size| size.is_finite() && *size > 0.0) && self.turn.is_finite()
    }

    /// Its own across and up on `frame`, level and one long: its face's, turned.
    pub fn axes(&self, frame: &Frame) -> [Flat; 2] {
        axes(frame, self.turn)
    }

    /// Its footprint about `centre` on `frame`: from its own lower left, counter-clockwise seen
    /// from above.
    pub fn footprint(&self, frame: &Frame, centre: Flat) -> [Flat; 4] {
        let [across, up] = self.axes(frame);
        let (wide, deep) = (self.width / 2.0, self.depth / 2.0);

        [[-wide, -deep], [wide, -deep], [wide, deep], [-wide, deep]].map(|[a, u]| {
            [
                centre[0] + a * across[0] + u * up[0],
                centre[1] + a * across[1] + u * up[1],
            ]
        })
    }

    /// Its foot on the roof, the footprint's corners at the face's height, and its level top's
    /// height.
    pub fn footing(&self, frame: &Frame, centre: Flat) -> ([[f64; 3]; 4], f64) {
        let foot = self
            .footprint(frame, centre)
            .map(|at| [at[0], frame.height(at), at[1]]);
        let highest = foot.iter().map(|at| at[1]).fold(f64::MIN, f64::max);

        (foot, highest + self.height)
    }

    /// Why it does not lie about `centre` on `frame`; none where it does. Other items are not
    /// looked at: chimneys may overlap each other.
    pub fn broken(&self, frame: &Frame, centre: Flat) -> Option<Code> {
        if !(self.sized() && centre.iter().all(|at| at.is_finite())) {
            return Some(Code::InvalidNumber);
        }

        (!frame.holds(&self.footprint(frame, centre))).then_some(Code::OffFace)
    }

    /// Its four sides and its lid, each counter-clockwise seen from outside: drawn and shading
    /// alike (ADR 35).
    pub fn faces(&self, frame: &Frame, centre: Flat) -> [[[f64; 3]; 4]; 5] {
        let (foot, top) = self.footing(frame, centre);
        let lid = foot.map(|[x, _, z]| [x, top, z]);

        [
            [foot[0], foot[1], lid[1], lid[0]],
            [foot[1], foot[2], lid[2], lid[1]],
            [foot[2], foot[3], lid[3], lid[2]],
            [foot[3], foot[0], lid[0], lid[3]],
            lid,
        ]
    }

    /// Its four sides and its top, drawn off-white as clay.
    pub fn drawn(&self, frame: &Frame, centre: Flat) -> Mesh {
        let mut drawing = Drawing::default();

        for sheet in self.faces(frame, centre) {
            drawing.quad(sheet);
        }

        drawing.finish(Finish::Frame);

        drawing.done()
    }
}
