//! Openings (ADR 35): windows and doors in a wall. Each is a wall item (ADR 30) with a kind, a
//! height and a sill; here are its usual sizes, its rules and what it is drawn as.

use serde::{Deserialize, Serialize};

use super::draw::Drawing;
use super::{Change, Wall};
use crate::flat::NEAR;
use crate::{Code, Finish, Mesh};

/// What an opening is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OpeningKind {
    Window,
    /// A window from the floor up.
    FrenchWindow,
    FrontDoor,
    GarageDoor,
}

/// Whether a glass opening glows at night (ADR 35 *Night light per opening*).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Light {
    /// By the rule: the front door's fanlight and about three windows in five.
    #[default]
    Auto,
    On,
    Off,
}

impl Light {
    /// What the glass of an opening of `kind` whose lower corner is `at` is drawn as: lit where
    /// it glows at night. On auto a front door's fanlight glows, and a window by a hash of its
    /// place, to the centimetre: the same ones on every draw, about three in five.
    fn pane(self, kind: OpeningKind, at: [f64; 3]) -> Finish {
        let glows = match self {
            Self::On => true,
            Self::Off => false,
            Self::Auto => kind == OpeningKind::FrontDoor || chosen(at),
        };

        if glows { Finish::Lit } else { Finish::Glass }
    }

    #[expect(
        clippy::trivially_copy_pass_by_ref,
        reason = "serde hands the field by reference"
    )]
    fn auto(&self) -> bool {
        *self == Self::Auto
    }
}

/// Whether the window whose lower corner is `at` is one of the `GLOWING` in `OF` that glow.
fn chosen(at: [f64; 3]) -> bool {
    #[expect(
        clippy::cast_possible_truncation,
        reason = "a place in centimetres is far inside i64"
    )]
    let centimetres = at.map(|metres| (metres * 100.0).round() as i64);
    // FNV-1a over the centimetres, finished by splitmix64's mix so every bit counts.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;

    for byte in centimetres.iter().flat_map(|value| value.to_le_bytes()) {
        hash = (hash ^ u64::from(byte)).wrapping_mul(0x0100_0000_01b3);
    }

    hash = (hash ^ (hash >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    hash = (hash ^ (hash >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    hash ^= hash >> 31;

    hash % OF < GLOWING
}

/// What an opening stores beside its place and width as a wall item.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Opening {
    /// Which it is, stored under its own name beside its item's `kind`.
    #[serde(rename = "opening")]
    pub kind: OpeningKind,
    pub height: f64,
    /// Metres from its wall's foot to its lower side; 0 when left out.
    #[serde(default, skip_serializing_if = "grounded")]
    pub sill: f64,
    /// Its night light; auto when left out. A garage door has none to set.
    #[serde(default, skip_serializing_if = "Light::auto")]
    pub light: Light,
}

#[expect(
    clippy::trivially_copy_pass_by_ref,
    reason = "serde hands the field by reference"
)]
fn grounded(sill: &f64) -> bool {
    *sill == 0.0
}

/// The smallest width and height a drag leaves an opening, in metres.
const SMALLEST: f64 = 0.4;

/// The look (ADR 35), in metres: how far a frame stands proud of its wall, how wide its bars
/// are, and how far out of the wall its glass or leaf lies, inset in the frame.
const PROUD: f64 = 0.05;
const BAR: f64 = 0.07;
const INSET: f64 = 0.012;

/// On auto, how many windows in `OF` glow, chosen by where each sits (ADR 35 *Night*).
const GLOWING: u64 = 3;
const OF: u64 = 5;

/// The share of a front door's height its fanlight takes, above the leaf.
const FANLIGHT: f64 = 0.22;

/// A window's sill: how far it reaches past the opening, its thickness and how far out.
const SILL: [f64; 3] = [0.06, 0.04, 0.12];

/// A front door's canopy: how far it reaches past the door, its thickness, how far out, and how
/// far over the door it hangs.
const CANOPY: [f64; 4] = [0.25, 0.06, 0.8, 0.12];

/// An opening being drawn: a place on its wall from its lower corner at the edge's start side,
/// metres to the right seen from outside, up and out.
struct Laid<'wall> {
    wall: &'wall Wall,
    offset: f64,
    low: f64,
    drawing: Drawing,
}

impl Laid<'_> {
    fn at(&self, [right, up, out]: [f64; 3]) -> [f64; 3] {
        self.wall.place(self.offset + right, self.low + up, out)
    }

    /// A box on the wall from `[right, up]`, `across` wide, `high` and `deep` out: its front and
    /// its four sides.
    fn bar(&mut self, [r, u]: [f64; 2], [across, high, deep]: [f64; 3]) {
        let (right, top) = (r + across, u + high);
        let quads = [
            [
                [r, u, deep],
                [right, u, deep],
                [right, top, deep],
                [r, top, deep],
            ],
            [
                [r, top, 0.0],
                [r, top, deep],
                [right, top, deep],
                [right, top, 0.0],
            ],
            [[r, u, 0.0], [right, u, 0.0], [right, u, deep], [r, u, deep]],
            [[r, u, 0.0], [r, u, deep], [r, top, deep], [r, top, 0.0]],
            [
                [right, u, deep],
                [right, u, 0.0],
                [right, top, 0.0],
                [right, top, deep],
            ],
        ];

        for quad in quads {
            let corners = quad.map(|corner| self.at(corner));

            self.drawing.quad(corners);
        }
    }

    /// A flat sheet in the frame, a little out of the wall: glass, or a leaf.
    fn sheet(&mut self, [r, u]: [f64; 2], [across, high]: [f64; 2]) {
        let (right, top) = (r + across, u + high);
        let corners = [[r, u], [right, u], [right, top], [r, top]];

        self.drawing
            .quad(corners.map(|[right, up]| self.at([right, up, INSET])));
    }
}

/// A size: along the wall, up it, and the sill under it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Size {
    pub width: f64,
    pub height: f64,
    pub sill: f64,
}

impl OpeningKind {
    /// Whether it has glass, and so a night light: all but a garage door.
    #[must_use]
    pub const fn glazed(self) -> bool {
        !matches!(self, Self::GarageDoor)
    }

    /// A door stands on the ground; a window, a French one too, anywhere up its wall.
    #[must_use]
    pub const fn door(self) -> bool {
        matches!(self, Self::FrontDoor | Self::GarageDoor)
    }

    /// The size a new one takes where none is given (ADR 35).
    #[must_use]
    pub const fn usual(self) -> Size {
        let [width, height, sill] = match self {
            Self::Window => [1.2, 1.4, 0.9],
            Self::FrenchWindow => [1.8, 2.2, 0.0],
            Self::FrontDoor => [1.0, 2.1, 0.0],
            Self::GarageDoor => [2.5, 2.1, 0.0],
        };

        Size {
            width,
            height,
            sill,
        }
    }
}

impl Opening {
    /// Whether it has a height, and a sill that is none or up its wall: what a stored one has
    /// wherever it stands.
    pub const fn sized(&self) -> bool {
        self.height.is_finite() && self.sill.is_finite() && self.height > 0.0 && self.sill >= 0.0
    }

    /// Why it does not stand over `span` of `wall`, metres along from where to where; none
    /// where it does. Other openings are not looked at.
    pub fn broken(&self, wall: &Wall, span: [f64; 2]) -> Option<Code> {
        let Self { kind, sill, .. } = *self;
        let wide = span.iter().all(|along| along.is_finite()) && span[1] > span[0];

        if !(wide && self.sized()) {
            return Some(Code::InvalidNumber);
        }

        if span[0] < -NEAR || span[1] > wall.length + NEAR {
            return Some(Code::PastWallEnd);
        }

        if kind.door() && !(sill == 0.0 && wall.grounded) {
            return Some(Code::DoorOffGround);
        }

        let [_, top] = self.heights(wall, span);
        let under = wall.top(span).is_some_and(|edge| top <= edge + NEAR);

        (!under).then_some(Code::AboveWallTop)
    }

    /// The heights of its lower and its upper side over `span` of `wall`: its sill is measured
    /// from the wall's foot where that is highest under it.
    pub fn heights(&self, wall: &Wall, span: [f64; 2]) -> [f64; 2] {
        let low = wall.floor(span) + self.sill;

        [low, low + self.height]
    }

    /// Where one `width` wide goes at a wall spot (ADR 35), `along` metres from the edge's
    /// start and `height` above the wall's foot there: its middle under the spot along the
    /// wall, kept between the wall's ends; a window's middle at the spot's height too, or at the
    /// sill it has where the wall does not take it there. Its offset, and it with that sill.
    pub fn at_spot(&self, wall: &Wall, width: f64, [along, height]: [f64; 2]) -> (f64, Self) {
        let offset = (along - width / 2.0).clamp(0.0, (wall.length - width).max(0.0));
        let span = [offset, offset + width];
        let low = wall.foot(along) + height - self.height / 2.0 - wall.floor(span);
        let raised = Self {
            sill: low.max(0.0),
            ..*self
        };
        let taken = self.kind == OpeningKind::Window && raised.broken(wall, span).is_none();

        (offset, if taken { raised } else { *self })
    }

    /// It over `span` of `wall` after `change`, as asked; none for a change it has no handle
    /// for. `keeping`, a drag's: kept between the
    /// wall's ends and under its top edge, a door on the ground, and no smaller than a drag
    /// may leave it.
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
                now.sill += up;
            }
            Change::Width(value) => width = value,
            Change::Height(value) => now.height = value,
            Change::Sill(value) => now.sill = value,
            Change::Depth(_) | Change::Railing(_) | Change::Floor(_) => return None,
        }

        if keeping {
            // A width first, then the place it leaves room for.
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

            if matches!(change, Change::Height(_)) {
                now.height = now
                    .height
                    .clamp(SMALLEST.min(room), (room - now.sill).max(SMALLEST));
            }

            now.sill = if self.kind.door() {
                0.0
            } else {
                now.sill.clamp(0.0, (room - now.height).max(0.0))
            };
        }

        Some(([offset, offset + width], now))
    }

    /// It as it is drawn over `span` of `wall` (ADR 35 *Look*): a clay frame proud of the wall
    /// round glass or a leaf. A window's glass lies behind a mullion, on a sill; a front door is
    /// a leaf under a fanlight and a canopy; a garage door a leaf. The wall behind is not cut.
    pub fn drawn(&self, wall: &Wall, span: [f64; 2]) -> Mesh {
        let (width, height) = (span[1] - span[0], self.height);
        let [across, up] = [width - 2.0 * BAR, height - 2.0 * BAR];
        let transom = height * (1.0 - FANLIGHT);
        let low = self.heights(wall, span)[0];
        let pane = self.light.pane(self.kind, wall.place(span[0], low, 0.0));
        let mut laid = Laid {
            wall,
            offset: span[0],
            low,
            drawing: Drawing::default(),
        };

        // The frame's four bars.
        laid.bar([0.0, 0.0], [BAR, height, PROUD]);
        laid.bar([width - BAR, 0.0], [BAR, height, PROUD]);
        laid.bar([BAR, height - BAR], [across, BAR, PROUD]);
        laid.bar([BAR, 0.0], [across, BAR, PROUD]);

        match self.kind {
            OpeningKind::Window | OpeningKind::FrenchWindow => {
                let [past, thick, deep] = SILL;

                laid.bar([(width - BAR) / 2.0, BAR], [BAR, up, PROUD]);
                laid.bar([-past, -thick], [width + 2.0 * past, thick, deep]);
                laid.drawing.finish(Finish::Frame);
                laid.sheet([BAR, BAR], [across, up]);
                laid.drawing.finish(pane);
            }
            OpeningKind::FrontDoor => {
                let [past, thick, deep, over] = CANOPY;

                laid.bar([BAR, transom], [across, BAR, PROUD]);
                laid.bar([-past, height + over], [width + 2.0 * past, thick, deep]);
                laid.drawing.finish(Finish::Frame);
                laid.sheet([BAR, transom + BAR], [across, height - transom - 2.0 * BAR]);
                laid.drawing.finish(pane);
                laid.sheet([BAR, 0.0], [across, transom]);
                laid.drawing.finish(Finish::Leaf);
            }
            OpeningKind::GarageDoor => {
                laid.drawing.finish(Finish::Frame);
                laid.sheet([BAR, 0.0], [across, height - BAR]);
                laid.drawing.finish(Finish::Leaf);
            }
        }

        laid.drawing.done()
    }
}
