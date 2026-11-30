//! Equipment objects (ADR 34, 35): a device's inverter in the scene, linked by the device's id,
//! which the engine does not check. What one is holds no place, so the wall and the ground
//! (#981) take it alike; on a wall it is a wall item, hung by ADR 35's rule at its kind's usual
//! size, never resized.

use serde::{Deserialize, Serialize};

use super::draw::{self, Drawing};
use super::{Change, Stood, Wall};
use crate::flat::NEAR;
use crate::scene::{Building, Item, Scene, WallKind};
use crate::{Code, Derived, Finish, Id, Kind, Mesh, Struck, roof};

/// What kind of equipment an object is. A kind joins here with its usual size.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EquipmentKind {
    Inverter,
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
        }
    }

    /// What kind of element one is listed as.
    #[must_use]
    pub const fn listed(self) -> Kind {
        match self {
            Self::Inverter => Kind::Inverter,
        }
    }

    /// What a ray strikes where it strikes one.
    #[must_use]
    pub const fn struck(self) -> Struck {
        match self {
            Self::Inverter => Struck::Inverter,
        }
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
        self,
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

    /// It as it is drawn over `span` of `wall`: a grey housing standing off the wall.
    pub fn drawn(self, wall: &Wall, span: [f64; 2]) -> Mesh {
        let [width, _, depth] = self.kind.size();
        let [low, high] = self.heights(wall, span);
        let mut drawing = Drawing::default();
        let sheets = draw::block_sheets(
            |[right, up, out]| wall.place(span[0] + right, up, out),
            [0.0, low, OFF],
            [width, high, OFF + depth],
        );

        for sheet in sheets {
            drawing.quad(sheet);
        }

        drawing.finish(Finish::Leaf);
        drawing.done()
    }
}

/// The equipment object in `scene` of `equipment`'s kind for its device, other than `id`: one
/// per device and kind (ADR 34).
pub fn placed(scene: &Scene, equipment: Equipment, id: Id) -> Option<Id> {
    let mut items = scene.buildings.iter().flat_map(|building| &building.items);

    items.find_map(|item| match *item {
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
    })
}
