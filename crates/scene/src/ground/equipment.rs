//! An equipment object on the ground (ADR 34, 35, #981): a battery cabinet or a wallbox on a
//! post, its middle at a place and turned, at its kind's usual size. It names its device as one
//! on a wall does, and may not stand inside a building's wall line.

use serde::{Deserialize, Serialize};

use super::lot;
use crate::flat::{Flat, shared};
use crate::items::draw::{self, Drawing};
use crate::items::{Equipment, EquipmentKind};
use crate::scene::Scene;
use crate::{Derived, Finish, Id, Mesh};

/// Metres its label's anchor floats above its top.
const CLEAR: f64 = 1.0;

/// One standing on the ground as the scene stores it: its kind and device as on a wall, its
/// middle, and its turn in degrees clockwise from +x seen from above. Its width runs along its x
/// side, its depth along its z side.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GroundEquipment {
    pub id: Id,
    #[serde(rename = "equipment")]
    pub kind: EquipmentKind,
    pub device: u32,
    pub middle: Flat,
    pub rotation: f64,
}

impl GroundEquipment {
    pub const fn at(id: Id, equipment: Equipment, middle: Flat) -> Self {
        Self {
            id,
            kind: equipment.kind,
            device: equipment.device,
            middle,
            rotation: 0.0,
        }
    }

    pub const fn equipment(&self) -> Equipment {
        Equipment {
            kind: self.kind,
            device: self.device,
        }
    }

    /// Its width and depth on the ground.
    const fn sizes(&self) -> [f64; 2] {
        let [width, _, depth] = self.kind.size();

        [width, depth]
    }

    /// The corner its width and depth run from.
    fn corner(&self) -> Flat {
        let [width, depth] = self.sizes();

        lot::at(self.middle, self.rotation, [-width / 2.0, -depth / 2.0])
    }

    /// What it covers seen from above, counter-clockwise.
    pub fn corners(&self) -> [Flat; 4] {
        lot::corners(self.corner(), self.rotation, self.sizes())
    }

    /// Whether its place and turn are numbers.
    pub fn sound(&self) -> bool {
        lot::sound(self.middle, self.rotation, self.sizes())
    }

    /// Whether it stands inside a closed part's wall line in `scene`: sharing more than a
    /// sliver with it, so one against a wall, or under a carport's roof, stands.
    pub fn inside(&self, scene: &Scene) -> bool {
        let corners = self.corners();

        scene.buildings.iter().any(|building| {
            let mut parts = building.parts.iter().filter(|part| !part.open);

            parts.any(|part| shared(&corners, &part.corners(building)))
        })
    }

    pub fn derived(&self) -> Derived {
        let [width, height, depth] = self.kind.size();
        let [x, z] = self.middle;

        Derived::GroundEquipment {
            equipment: self.kind,
            device: self.device,
            middle: self.middle,
            rotation: self.rotation,
            width,
            height,
            depth,
            along: lot::along(self.rotation),
            label: [x, height + CLEAR, z],
        }
    }

    /// Its housing standing on the ground, as one on a wall is drawn.
    pub fn drawn(&self) -> Mesh {
        let [width, height, depth] = self.kind.size();
        let corner = self.corner();
        let mut drawing = Drawing::default();
        let sheets = draw::block_sheets(
            |[right, up, deep]| {
                let [x, z] = lot::at(corner, self.rotation, [right, deep]);

                [x, up, z]
            },
            [0.0, 0.0, 0.0],
            [width, height, depth],
        );

        for sheet in sheets {
            drawing.quad(sheet);
        }

        drawing.finish(Finish::Leaf);
        drawing.done()
    }
}
