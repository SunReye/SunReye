//! A ground surface (ADR 35 *Surroundings*): a rectangle on the plot with one finish. Drawn and
//! never shading; its rule is its size alone.

use serde::{Deserialize, Serialize};

use super::{Size, lot};
use crate::flat::Flat;
use crate::items::draw::Drawing;
use crate::{Code, Finish, Mesh};

/// A ground surface as the scene stores it: from its corner, its width along x and its depth
/// along z before its rotation, in degrees clockwise from +x seen from above.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Surface {
    pub corner: Flat,
    pub width: f64,
    pub depth: f64,
    pub rotation: f64,
    pub finish: SurfaceFinish,
}

/// What a ground surface is.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SurfaceFinish {
    #[default]
    Lawn,
    Paving,
    Driveway,
    Gravel,
    Path,
}

/// What `add` adds: a ground surface's size and finish, each left out its usual one.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Sized {
    pub width: Option<f64>,
    pub depth: Option<f64>,
    pub finish: Option<SurfaceFinish>,
}

/// How far above the ground a surface is laid, metres: over the studio floor.
const LIFT: f64 = 0.01;

impl Sized {
    /// The surface these values make, its middle at `middle`: usually a lawn 5 × 5 m, unturned.
    pub fn at(self, [x, z]: Flat) -> Surface {
        let (width, depth) = (self.width.unwrap_or(5.0), self.depth.unwrap_or(5.0));

        Surface {
            corner: [x - width / 2.0, z - depth / 2.0],
            width,
            depth,
            rotation: 0.0,
            finish: self.finish.unwrap_or_default(),
        }
    }
}

impl Surface {
    /// Why it may not lie: a size that is no positive number, or a place that is no number.
    pub fn broken(&self) -> Option<Code> {
        let sound = lot::sound(self.corner, self.rotation, [self.width, self.depth]);

        (!sound).then_some(Code::InvalidNumber)
    }

    /// Sized to `size`, its corner kept: its width along its x side, its depth along its z side.
    /// False for a size it has not.
    pub const fn sized(&mut self, size: Size) -> bool {
        match size {
            Size::Width(value) => self.width = value,
            Size::Depth(value) => self.depth = value,
            Size::Height(_) | Size::Radius(_) | Size::Length(_) => return false,
        }

        true
    }

    pub fn corners(&self) -> [Flat; 4] {
        lot::corners(self.corner, self.rotation, [self.width, self.depth])
    }

    /// Drawn flat a centimetre over the ground in its finish's grey.
    pub fn drawn(&self) -> Mesh {
        let mut drawing = Drawing::default();

        lot::level(&mut drawing, &self.corners(), LIFT);
        drawing.finish(match self.finish {
            SurfaceFinish::Lawn => Finish::Lawn,
            SurfaceFinish::Paving => Finish::Paving,
            SurfaceFinish::Driveway => Finish::Driveway,
            SurfaceFinish::Gravel => Finish::Gravel,
            SurfaceFinish::Path => Finish::Path,
        });

        drawing.done()
    }
}
