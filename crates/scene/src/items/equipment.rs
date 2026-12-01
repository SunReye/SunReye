//! Equipment objects (ADR 34, 35): a device's inverter, battery, meter or wallbox in the scene,
//! linked by the device's id, which the engine does not check; and the grid connection, which
//! names none (#983). What one is holds no place, so the wall and the ground
//! (#981) take it alike; on a wall it is a wall item, hung by ADR 35's rule at its kind's usual
//! size, never resized.

use serde::{Deserialize, Serialize};

use super::draw::{self, Drawing};
use super::{Change, Stood, Wall};
use crate::flat::NEAR;
use crate::ground::OnGround;
use crate::scene::{Building, Item, Scene, WallKind};
use crate::{Code, Derived, Finish, Id, Kind, Mesh, Struck, roof};

/// What kind of equipment an object is. A kind joins here with its usual size.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EquipmentKind {
    Inverter,
    Battery,
    /// What measures the grid connection.
    Meter,
    Wallbox,
    /// The grid connection (#983): on the ground only, naming no device, one in every scene
    /// with a building.
    Grid,
}

/// What an equipment object is: its kind and its device.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Equipment {
    #[serde(rename = "equipment")]
    pub kind: EquipmentKind,
    /// The plant's device it stands for: any the host hands over.
    pub device: u32,
}

/// Metres its middle hangs above its wall's foot, at most half its part's eave (ADR 35).
const HEAD: f64 = 1.5;
/// Metres its back stands out of its wall.
const OFF: f64 = 0.1;
/// Metres its label's anchor floats above its building's highest point.
const CLEAR: f64 = 1.0;

impl EquipmentKind {
    /// Its usual size, never changed: metres wide along its wall, high, and deep out of it.
    #[must_use]
    pub const fn size(self) -> [f64; 3] {
        match self {
            // A wall-hung string or hybrid inverter's housing.
            Self::Inverter => [0.5, 0.7, 0.2],
            // A wall-hung high-voltage battery's stack.
            Self::Battery => [0.6, 1.0, 0.25],
            // A smart meter in its box.
            Self::Meter => [0.3, 0.45, 0.15],
            Self::Wallbox => [0.3, 0.4, 0.15],
            // A house connection pillar.
            Self::Grid => [0.5, 1.1, 0.3],
        }
    }

    /// What kind of element one is listed as.
    #[must_use]
    pub const fn listed(self) -> Kind {
        match self {
            Self::Inverter => Kind::Inverter,
            Self::Battery => Kind::Battery,
            Self::Meter => Kind::Meter,
            Self::Wallbox => Kind::Wallbox,
            Self::Grid => Kind::Grid,
        }
    }

    /// What a ray strikes where it strikes one.
    #[must_use]
    pub const fn struck(self) -> Struck {
        match self {
            Self::Inverter => Struck::Inverter,
            Self::Battery => Struck::Battery,
            Self::Meter => Struck::Meter,
            Self::Wallbox => Struck::Wallbox,
            Self::Grid => Struck::Grid,
        }
    }

    /// What its housing is drawn as, and the panel on its front where it has one, a display, a
    /// lit panel or a door: metres across and up from its housing's lower corner, its size, and
    /// what it is drawn as.
    const fn look(self) -> (Finish, Option<([f64; 4], Finish)>) {
        match self {
            Self::Inverter => (Finish::Leaf, None),
            Self::Battery => (Finish::Frame, None),
            Self::Meter => (Finish::Leaf, Some(([0.05, 0.25, 0.2, 0.12], Finish::Glass))),
            Self::Wallbox => (Finish::Frame, Some(([0.05, 0.1, 0.2, 0.25], Finish::Glass))),
            // A clay pillar with a metal door over most of its front.
            Self::Grid => (Finish::Frame, Some(([0.06, 0.3, 0.38, 0.7], Finish::Leaf))),
        }
    }

    /// Its housing and any panel on its front, `place` turning `[right, up, out]` into x, y, z:
    /// its foot at `low`, its back `back` out. A wall's and the ground's (#981) alike.
    pub fn housing(self, place: impl Fn([f64; 3]) -> [f64; 3], low: f64, back: f64) -> Mesh {
        let [width, height, depth] = self.size();
        let (housing, panel) = self.look();
        let mut drawing = Drawing::default();
        let high = low + height;

        for sheet in draw::block_sheets(&place, [0.0, low, back], [width, high, back + depth]) {
            drawing.quad(sheet);
        }

        drawing.finish(housing);

        if let Some(([right, up, across, tall], finish)) = panel {
            // A hair before its front, so it never flickers into it.
            let front = back + depth + 0.002;
            let [from, to] = [low + up, low + up + tall];

            drawing.quad([
                place([right, from, front]),
                place([right + across, from, front]),
                place([right + across, to, front]),
                place([right, to, front]),
            ]);
            drawing.finish(finish);
        }

        drawing.done()
    }

    /// Whether one of it hangs on a wall: the grid connection stands on the ground only.
    #[must_use]
    pub const fn hangs(self) -> bool {
        !matches!(self, Self::Grid)
    }

    /// Whether one of it names a device: the grid connection names none.
    #[must_use]
    pub const fn named(self) -> bool {
        !matches!(self, Self::Grid)
    }
}

impl Equipment {
    /// Metres wide along its wall: its kind's.
    pub const fn width(self) -> f64 {
        self.kind.size()[0]
    }

    /// Why it does not hang over `span` of `wall`; none where it does. Other items are not
    /// looked at: it is judged alone.
    pub fn broken(wall: &Wall, span: [f64; 2]) -> Option<Code> {
        if !span.iter().all(|along| along.is_finite()) {
            return Some(Code::InvalidNumber);
        }

        (span[0] < -NEAR || span[1] > wall.length + NEAR).then_some(Code::PastWallEnd)
    }

    /// Its span after `change` on `wall`: slid along it, never up it, and none for any other
    /// change, as it is never sized. `keeping`, a drag's: it stops at the wall's ends.
    pub fn changed(
        wall: &Wall,
        [start, end]: [f64; 2],
        change: Change,
        keeping: bool,
    ) -> Option<[f64; 2]> {
        let Change::Moved { along, .. } = change else {
            return None;
        };
        let width = end - start;
        let start = if keeping {
            (start + along).clamp(0.0, (wall.length - width).max(0.0))
        } else {
            start + along
        };

        Some([start, start + width])
    }

    /// The heights its housing takes over `span` of `wall`: its middle 1.5 m above the wall's
    /// foot, at most half the eave.
    pub fn heights(self, wall: &Wall, span: [f64; 2]) -> [f64; 2] {
        let height = self.kind.size()[1];
        let middle = wall.floor(span) + HEAD.min(wall.eave / 2.0);

        [middle - height / 2.0, middle + height / 2.0]
    }

    /// Its back's lower corner at the edge's start side, x, y, z.
    pub fn at(self, wall: &Wall, span: [f64; 2]) -> [f64; 3] {
        wall.place(span[0], self.heights(wall, span)[0], OFF)
    }

    /// Where a flow line leaves it (#984): its underside's middle, x, y, z.
    pub fn bottom(self, wall: &Wall, span: [f64; 2]) -> [f64; 3] {
        let [width, _, depth] = self.kind.size();

        wall.place(
            span[0] + width / 2.0,
            self.heights(wall, span)[0],
            OFF + depth / 2.0,
        )
    }

    /// Its label's anchor: over its middle, 1 m above `building`'s highest point.
    pub fn label(self, building: &Building, wall: &Wall, span: [f64; 2]) -> [f64; 3] {
        let [width, _, depth] = self.kind.size();
        let [x, _, z] = wall.place(span[0] + width / 2.0, 0.0, OFF + depth / 2.0);

        [x, roof::highest(building) + CLEAR, z]
    }

    /// What the engine reads of it standing as `stood` on `wall` of `building`, where its wall
    /// still stands.
    pub fn derived(
        self,
        building: &Building,
        wall: Option<&Wall>,
        stood: &Stood,
        needs_new_place: bool,
    ) -> Derived {
        let [_, height, depth] = self.kind.size();
        let span = stood.span();

        Derived::Equipment {
            equipment: self.kind,
            device: self.device,
            part: stood.part,
            edge: stood.edge,
            offset: stood.offset,
            width: stood.width,
            height,
            depth,
            at: wall.map(|wall| self.at(wall, span)),
            along: wall.map(|wall| wall.along),
            out: wall.map(|wall| wall.out),
            label: wall.map(|wall| self.label(building, wall, span)),
            needs_new_place,
        }
    }

    /// It as it is drawn over `span` of `wall`: a housing standing off the wall, a metal-grey
    /// inverter, a clay battery, a metal-grey meter with its display and a clay wallbox with its
    /// panel, each glass on its front.
    pub fn drawn(self, wall: &Wall, span: [f64; 2]) -> Mesh {
        let [low, _] = self.heights(wall, span);

        self.kind.housing(
            |[right, up, out]| wall.place(span[0] + right, up, out),
            low,
            OFF,
        )
    }
}

/// The equipment object in `scene` of `equipment`'s kind for its device, other than `id`, on a
/// wall or the ground: one per device and kind (ADR 34). The first by id.
pub fn placed(scene: &Scene, equipment: Equipment, id: Id) -> Option<Id> {
    let items = scene.buildings.iter().flat_map(|building| &building.items);
    let grounded = scene.ground.iter().filter_map(|on| match on {
        OnGround::Equipment(standing)
            if standing.id != id && standing.equipment() == Some(equipment) =>
        {
            Some(standing.id)
        }
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. }
        | OnGround::Equipment(_) => None,
    });
    let hung = items.filter_map(|item| match *item {
        Item::Wall {
            id: other,
            object: Some(WallKind::Equipment(standing)),
            ..
        } if other != id
            && standing.kind == equipment.kind
            && standing.device == equipment.device =>
        {
            Some(other)
        }
        Item::Wall { .. } | Item::Roof { .. } => None,
    });

    hung.chain(grounded).min()
}
