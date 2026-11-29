//! Roof windows (ADR 35): flat panes lying flush in one roof face, drawn as a clay frame round
//! glass. They never shade and no module may overlap one.

use serde::{Deserialize, Serialize};

use super::draw::Drawing;
use super::pane::{Pane, unturned};
use crate::flat::Flat;
use crate::roof::Frame;
use crate::{Code, Mesh};

/// What a roof window stores beside its place as a roof item.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Window {
    /// Metres across the slope.
    pub width: f64,
    /// Metres up the slope, on the roof.
    pub length: f64,
    /// Degrees it is turned in its face, clockwise seen from above with the eave below.
    #[serde(default, skip_serializing_if = "unturned")]
    pub turn: f64,
}

/// A new one's size where none is given, in metres: width and length.
pub const USUAL: [f64; 2] = [0.78, 1.18];

impl Window {
    /// Its rectangle on its face.
    pub const fn pane(&self) -> Pane {
        Pane {
            width: self.width,
            length: self.length,
            turn: self.turn,
        }
    }

    /// Whether it has a positive size and a turn: what a stored one has wherever it lies.
    pub fn sized(&self) -> bool {
        self.pane().sized()
    }

    /// Why it does not lie about `centre` on `frame`; none where it does. Other items are not
    /// looked at.
    pub fn broken(&self, frame: &Frame, centre: Flat) -> Option<Code> {
        self.pane().broken(frame, centre)
    }

    /// A clay frame round a pane of glass, lying proud of the roof.
    pub fn drawn(&self, frame: &Frame, centre: Flat) -> Mesh {
        let mut drawing = Drawing::default();

        self.pane().framed(frame, centre, &mut drawing);

        drawing.done()
    }
}
