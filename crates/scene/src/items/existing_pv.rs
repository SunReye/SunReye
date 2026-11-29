//! Existing PV (ADR 35): modules already on one roof face that stay, as one rectangle. Drawn as
//! a dark module field; it never shades and produces nothing, and nothing else may overlap it.

use serde::{Deserialize, Serialize};

use super::draw::Drawing;
use super::pane::{FIELD, Pane};
use crate::flat::Flat;
use crate::roof::Frame;
use crate::{Code, Finish, Mesh};

/// What existing PV stores beside its place as a roof item. It has no turn: it lies as its
/// face does.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ExistingPv {
    /// Metres across the slope.
    pub width: f64,
    /// Metres up the slope, on the roof.
    pub length: f64,
}

impl ExistingPv {
    /// Its rectangle on its face.
    pub const fn pane(&self) -> Pane {
        Pane {
            width: self.width,
            length: self.length,
            turn: 0.0,
        }
    }

    /// Whether it has a positive size: what a stored one has wherever it lies.
    pub fn sized(&self) -> bool {
        self.pane().sized()
    }

    /// Why it does not lie about `centre` on `frame`; none where it does. Other items are not
    /// looked at.
    pub fn broken(&self, frame: &Frame, centre: Flat) -> Option<Code> {
        self.pane().broken(frame, centre)
    }

    /// A dark field, lying proud of the roof.
    pub fn drawn(&self, frame: &Frame, centre: Flat) -> Mesh {
        let mut drawing = Drawing::default();

        drawing.quad(self.pane().footing(frame, centre, FIELD));
        drawing.finish(Finish::Module);

        drawing.done()
    }
}
