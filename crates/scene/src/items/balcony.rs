//! Balconies (ADR 35): a slab out from a wall at a height, its railing on its three free sides.
//! Each is a wall item (ADR 30) with a floor height, a depth and a railing height; here are its
//! usual sizes, its rules and what it is drawn as.

use serde::{Deserialize, Serialize};

use super::draw::{self, Drawing};
use super::{Change, Wall};
use crate::flat::NEAR;
use crate::{Code, Finish, Mesh};

/// What a balcony stores beside its place and width as a wall item.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Balcony {
    /// Metres from its wall's foot under it, at its highest, to its floor.
    pub floor: f64,
    /// Metres out from the wall.
    pub depth: f64,
    /// Metres its railing stands above its floor.
    pub railing: f64,
}

/// Its slab's thickness under the floor, in metres (ADR 35).
pub const SLAB: f64 = 0.2;

/// Its railing's thickness, in metres: a solid clay sheet.
const RAILING: f64 = 0.05;

/// The smallest width and depth a drag leaves it, in metres.
const SMALLEST: f64 = 0.4;

impl Balcony {
    /// The size a new one takes where none is given (ADR 35): its width, and it.
    pub const USUAL: (f64, Self) = (
        3.0,
        Self {
            floor: 2.8,
            depth: 1.2,
            railing: 1.0,
        },
    );

    /// Whether it has a floor up its wall, a depth and a railing that is none or up: what a
    /// stored one has wherever it stands.
    pub const fn sized(&self) -> bool {
        let Self {
            floor,
            depth,
            railing,
        } = *self;

        floor.is_finite()
            && depth.is_finite()
            && railing.is_finite()
            && floor > 0.0
            && depth > 0.0
            && railing >= 0.0
    }

    /// Why it does not stand over `span` of `wall`; none where it does. Other items are not
    /// looked at.
    pub fn broken(&self, wall: &Wall, span: [f64; 2]) -> Option<Code> {
        let wide = span.iter().all(|along| along.is_finite()) && span[1] > span[0];

        if !(wide && self.sized()) {
            return Some(Code::InvalidNumber);
        }

        if span[0] < -NEAR || span[1] > wall.length + NEAR {
            return Some(Code::PastWallEnd);
        }

        let floor = wall.floor(span) + self.floor;
        let under = wall.top(span).is_some_and(|edge| floor <= edge + NEAR);

        (!under).then_some(Code::AboveWallTop)
    }

    /// The heights it takes of its wall over `span`: its slab's, from underside to floor, and
    /// its whole, from the slab's underside to the railing's top.
    pub fn heights(&self, wall: &Wall, span: [f64; 2]) -> ([f64; 2], [f64; 2]) {
        let floor = wall.floor(span) + self.floor;

        ([floor - SLAB, floor], [floor - SLAB, floor + self.railing])
    }

    /// It with the floor a new one takes over `span` of `wall` where none was sent (ADR 35):
    /// the usual one where its railing stays under the wall's top edge there, else as high as
    /// keeps it under, down to the decimetre and never under its slab. A low eave wall would
    /// hide the railing in the roof.
    pub fn fitted(self, wall: &Wall, span: [f64; 2]) -> Self {
        let Some(top) = wall.top(span) else {
            return self;
        };
        let under = top - wall.floor(span) - self.railing;
        let decimetres = ((under + NEAR) * 10.0).floor() / 10.0;

        Self {
            floor: decimetres.min(Self::USUAL.1.floor).max(SLAB),
            ..self
        }
    }

    /// Where one `width` wide goes at a wall spot: its middle under the spot along the wall,
    /// kept between the wall's ends, its floor as it is. Its offset.
    pub fn at_spot(wall: &Wall, width: f64, along: f64) -> f64 {
        (along - width / 2.0).clamp(0.0, (wall.length - width).max(0.0))
    }

    /// It over `span` of `wall` after `change`; none for a change it has no handle for.
    /// `keeping`, a drag's: kept between the wall's ends, its floor up the wall and under its
    /// top edge, and no smaller than a drag may leave it.
    pub fn changed(
        &self,
        wall: &Wall,
        [offset, end]: [f64; 2],
        change: Change,
        keeping: bool,
    ) -> Option<([f64; 2], Self)> {
        let (mut offset, mut width, mut now) = (offset, end - offset, *self);

        match change {
            Change::Moved { along, up } => {
                offset += along;
                now.floor += up;
            }
            Change::Width(value) => width = value,
            Change::Depth(value) => now.depth = value,
            Change::Railing(value) => now.railing = value,
            Change::Floor(value) => now.floor = value,
            Change::Height(_) | Change::Sill(_) => return None,
        }

        if keeping {
            if matches!(change, Change::Width(_)) {
                width = width.clamp(
                    SMALLEST.min(wall.length),
                    (wall.length - offset).max(SMALLEST),
                );
            }

            offset = offset.clamp(0.0, (wall.length - width).max(0.0));

            let span = [offset, offset + width];
            let room = wall
                .top(span)
                .map_or(f64::MAX, |top| top - wall.floor(span));

            now.floor = now.floor.clamp(SLAB.min(room), room.max(SLAB));

            // Only the size dragged is held: a slide leaves the others as they were.
            if matches!(change, Change::Depth(_)) {
                now.depth = now.depth.max(SMALLEST);
            }

            if matches!(change, Change::Railing(_)) {
                now.railing = now.railing.max(0.0);
            }
        }

        Some(([offset, offset + width], now))
    }

    /// The sheets of its slab and railing over `span` of `wall`, each counter-clockwise seen from
    /// outside: drawn and shading alike (ADR 35).
    pub fn faces(&self, wall: &Wall, span: [f64; 2]) -> Vec<[[f64; 3]; 4]> {
        let width = span[1] - span[0];
        let ([low, floor], _) = self.heights(wall, span);
        let (top, depth) = (floor + self.railing, self.depth);
        let mut faces = Vec::new();
        let mut block = |from: [f64; 3], to: [f64; 3]| {
            faces.extend(draw::block_sheets(
                |[right, up, out]| wall.place(span[0] + right, up, out),
                from,
                to,
            ));
        };

        block([0.0, low, 0.0], [width, floor, depth]);

        if self.railing > 0.0 {
            block([0.0, floor, depth - RAILING], [width, top, depth]);
            block([0.0, floor, 0.0], [RAILING, top, depth - RAILING]);
            block([width - RAILING, floor, 0.0], [width, top, depth - RAILING]);
        }

        faces
    }

    /// It as it is drawn over `span` of `wall` (ADR 35 *Look*): a clay slab under its floor,
    /// hanging free, and a solid clay railing on its front and its two ends.
    pub fn drawn(&self, wall: &Wall, span: [f64; 2]) -> Mesh {
        let mut drawing = Drawing::default();

        for sheet in self.faces(wall, span) {
            drawing.quad(sheet);
        }

        drawing.finish(Finish::Frame);
        drawing.done()
    }
}
