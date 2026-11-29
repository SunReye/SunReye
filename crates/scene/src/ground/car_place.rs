//! A car place (ADR 35 *Car places*): a parking footprint on the ground, linked to an EVCC
//! loadpoint device the engine does not check, with a colour and an uploaded body by digest. The
//! engine stands its car; the car shows while one is connected, which the host knows.

use serde::{Deserialize, Serialize};

use super::{Size, lot};
use crate::flat::Flat;
use crate::items::draw::Drawing;
use crate::scene::coloured;
use crate::{Code, Finish, Mesh};

/// A car place as the scene stores it: from its corner, its width along x and its length along z
/// before its rotation, in degrees clockwise from +x seen from above.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct CarPlace {
    pub corner: Flat,
    pub width: f64,
    pub length: f64,
    pub rotation: f64,
    /// The core's id of its loadpoint device: a name the engine does not check.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
    /// Its car's paint, `#rrggbb`; the host's default without.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub colour: Option<String>,
    /// An uploaded body's SHA-256, lowercase hex; the default body without.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub body: Option<String>,
}

/// What `add` adds: a car place's values, each size left out its usual one.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Sized {
    pub width: Option<f64>,
    pub length: Option<f64>,
    pub device: Option<u32>,
    pub colour: Option<String>,
    pub body: Option<String>,
}

/// Where its car stands: on the ground at its centre, its nose along its −z, its label's anchor
/// 2.5 m up.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(Deserialize))]
pub struct Car {
    pub at: [f64; 3],
    pub forward: Flat,
    pub label: [f64; 3],
}

/// How far above the ground a place is laid, metres: over the ground surfaces.
const LIFT: f64 = 0.02;
/// How high a car's label's anchor floats.
const LABEL: f64 = 2.5;

impl Sized {
    /// The place these values make, its middle at `middle`: usually 2.5 × 5 m, unturned.
    pub fn at(self, [x, z]: Flat) -> CarPlace {
        let (width, length) = (self.width.unwrap_or(2.5), self.length.unwrap_or(5.0));

        CarPlace {
            corner: [x - width / 2.0, z - length / 2.0],
            width,
            length,
            rotation: 0.0,
            device: self.device,
            colour: self.colour,
            body: self.body,
        }
    }
}

/// Whether `body` is an id the core names a body by: a SHA-256 in lowercase hex.
pub fn digest(body: &str) -> bool {
    body.len() == 64
        && body
            .bytes()
            .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
}

impl CarPlace {
    /// Why it may not lie: a size that is no positive number, a place that is no number, a colour
    /// that is not `#rrggbb`, or a body that is no digest.
    pub fn broken(&self) -> Option<Code> {
        if !lot::sound(self.corner, self.rotation, [self.width, self.length]) {
            Some(Code::InvalidNumber)
        } else if self
            .colour
            .as_deref()
            .is_some_and(|colour| !coloured(colour))
        {
            Some(Code::InvalidColour)
        } else if self.body.as_deref().is_some_and(|body| !digest(body)) {
            Some(Code::InvalidBody)
        } else {
            None
        }
    }

    pub fn corners(&self) -> [Flat; 4] {
        lot::corners(self.corner, self.rotation, [self.width, self.length])
    }

    /// Sized to `size`, its corner kept: its width along its x side, its length, a car's, along
    /// its z side. False for a size it has not.
    pub const fn sized(&mut self, size: Size) -> bool {
        match size {
            Size::Width(value) => self.width = value,
            Size::Length(value) => self.length = value,
            Size::Height(_) | Size::Radius(_) | Size::Depth(_) => return false,
        }

        true
    }

    /// Where its car stands.
    pub fn car(&self) -> Car {
        let [x, z] = lot::at(
            self.corner,
            self.rotation,
            [self.width / 2.0, self.length / 2.0],
        );
        let [along_x, along_z] = lot::along(self.rotation);

        Car {
            at: [x, 0.0, z],
            // Its −z: its z side runs square to its x side, clockwise seen from above.
            forward: [along_z, -along_x].map(|run| run + 0.0),
            label: [x, LABEL, z],
        }
    }

    /// Drawn flat two centimetres over the ground, over any ground surface.
    pub fn drawn(&self) -> Mesh {
        let mut drawing = Drawing::default();

        lot::level(&mut drawing, &self.corners(), LIFT);
        drawing.finish(Finish::Parking);

        drawing.done()
    }
}
