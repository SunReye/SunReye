//! An equipment object on the ground (ADR 34, 35, #981): a battery cabinet or a wallbox on a
//! post, its middle at a place and turned, at its kind's usual size. It names its device as one
//! on a wall does, and may not stand inside a building's wall line.

use serde::{Deserialize, Serialize};

use super::lot;
use crate::flat::{Flat, shared};
use crate::items::{Equipment, EquipmentKind};
use crate::scene::Scene;
use crate::{Derived, Id, Mesh};

/// The grid object's id: always the same, so that one the engine stands needs nothing stored.
pub const GRID: Id = Id(0);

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
    /// The plant's device it stands for; the grid object names none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
    pub middle: Flat,
    pub rotation: f64,
    /// The engine stood it and nothing stores it: the grid object until it is moved or turned
    /// (#983). Never saved.
    #[serde(skip)]
    pub unmoved: bool,
}

impl GroundEquipment {
    pub const fn at(id: Id, equipment: Equipment, middle: Flat) -> Self {
        Self {
            id,
            kind: equipment.kind,
            device: Some(equipment.device),
            middle,
            rotation: 0.0,
            unmoved: false,
        }
    }

    /// The grid object the engine stands with its middle at `middle`, stored nowhere.
    pub const fn grid(middle: Flat) -> Self {
        Self {
            id: GRID,
            kind: EquipmentKind::Grid,
            device: None,
            middle,
            rotation: 0.0,
            unmoved: true,
        }
    }

    /// What it is, for one per device and kind; none for the grid object, which names none.
    pub fn equipment(&self) -> Option<Equipment> {
        self.device.map(|device| Equipment {
            kind: self.kind,
            device,
        })
    }

    pub const fn is_grid(&self) -> bool {
        matches!(self.kind, EquipmentKind::Grid)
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

    /// Whether it stands inside a part's wall line in `scene`, an open part's too: sharing more
    /// than a sliver with it, so one against a wall stands.
    pub fn inside(&self, scene: &Scene) -> bool {
        let corners = self.corners();

        scene.buildings.iter().any(|building| {
            let mut parts = building.parts.iter();

            parts.any(|part| shared(&corners, &part.corners(building)))
        })
    }

    /// What the engine reads of it alone: whether it needs a new place is `placed`'s, which reads
    /// the scene.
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
            needs_new_place: false,
        }
    }

    /// Its housing standing on the ground, as one on a wall is drawn: its front on its far z
    /// side.
    pub fn drawn(&self) -> Mesh {
        let corner = self.corner();

        self.kind.housing(
            |[right, up, deep]| {
                let [x, z] = lot::at(corner, self.rotation, [right, deep]);

                [x, up, z]
            },
            0.0,
            0.0,
        )
    }
}

/// `value`, of `id` in `scene`, with whether it needs a new place where it is an equipment
/// object on the ground: inside a building's outline, as a building moved onto it or a document
/// leaves it (#982). Nothing refuses that, and Save goes on.
pub(super) fn placed(scene: &Scene, id: Id, value: &mut Derived) {
    let Derived::GroundEquipment {
        needs_new_place, ..
    } = value
    else {
        return;
    };
    let standing = scene.ground.iter().find_map(|on| {
        if let super::OnGround::Equipment(standing) = on {
            (standing.id == id).then_some(standing)
        } else {
            None
        }
    });

    *needs_new_place = standing.is_some_and(|standing| standing.inside(scene));
}
