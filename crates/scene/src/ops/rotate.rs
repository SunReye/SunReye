use serde::Deserialize;

use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::{self, Flat};
use crate::ground;
use crate::items::lying;
use crate::modules::held;
use crate::modules::{self, Orientation, fit};
use crate::{Code, Id, Refusal};

/// Turns a group of buildings, parts, points and what stands on the ground about a centre:
/// written into their points, corners and centres, and a box's or a hedge's rotation.
///
/// Or turns roof items (ADR 35), each in its own face about its own centre: they turn alone.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Rotate {
    pub ids: Vec<Id>,
    /// x and z.
    pub centre: Flat,
    /// Degrees, clockwise seen from above.
    pub angle: f64,
}

impl Rotate {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [x, z] = self.centre;

        if !x.is_finite() || !z.is_finite() || !self.angle.is_finite() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        held::alone(draft.scene, &self.ids)?;

        let modules = modules::among(draft.scene, &self.ids);

        if !modules.is_empty() {
            return self.modules(draft, &modules);
        }

        let lain = lying::among(draft.scene, &self.ids);

        if !lain.is_empty() {
            return self.lain(draft, &lain);
        }

        let turned = about(self.centre, self.angle);
        let (grounded, ids): (Vec<Id>, Vec<Id>) = self
            .ids
            .iter()
            .partition(|id| ground::holds(draft.scene, **id));

        for on in &mut draft.scene.ground {
            if grounded.contains(&on.id()) {
                on.turned(&turned, self.angle);
            }
        }

        ground::outside(draft.scene, &grounded)?;

        let moved = selection::moved(draft.scene, &ids);
        let touching = shape::touching(draft.scene, &moved);
        let overlapping = shape::overlapping(draft.scene, &moved);

        for corner in selection::fixed(draft.scene, &ids)? {
            [corner[0], corner[2]] = turned([corner[0], corner[2]]);
        }

        for point in selection::points(draft.scene, &ids)? {
            [point.x, point.z] = turned([point.x, point.z]);
        }

        for centre in selection::centres(draft.scene, &ids) {
            *centre = turned(*centre);
        }

        selection::recipes(draft.scene, &ids, |recipe| {
            recipe.turn(&turned, self.angle);
        })?;

        shape::untouched(draft.scene, &moved, &touching)?;
        shape::unlapped(draft.scene, &moved, &overlapping)
    }

    /// Turns the modules `laid` (ADR 31): each a quarter about its own centre, for every odd
    /// number of whole quarters the turn rounds to, alone.
    fn modules(&self, draft: &mut Draft<'_>, laid: &[Id]) -> Result<(), Refusal> {
        let others: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| !laid.contains(id))
            .collect();

        selection::known(draft.scene, &others)?;

        if !others.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: others,
            });
        }

        if (self.angle / 90.0).round().rem_euclid(2.0) == 0.0 {
            return Ok(());
        }

        modules::turned(draft.scene, laid, |orientation| match orientation {
            Orientation::Portrait => Orientation::Landscape,
            Orientation::Landscape => Orientation::Portrait,
        });

        draft
            .scene
            .buildings
            .iter()
            .try_for_each(|building| fit::placed(building, &draft.scene.module_types, laid))
    }

    /// Turns the roof items `lain` in their faces, alone.
    fn lain(&self, draft: &mut Draft<'_>, lain: &[Id]) -> Result<(), Refusal> {
        let others: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| !lain.contains(id))
            .collect();

        selection::known(draft.scene, &others)?;

        if !others.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: others,
            });
        }

        let keeping = draft.keeping();

        lain.iter().try_for_each(|&id| {
            lying::change(draft.scene, id, lying::Change::Turned(self.angle), keeping)
        })
    }
}

/// Where a plan position lands, turned `angle` degrees clockwise seen from above about `centre`.
pub(super) fn about([x, z]: Flat, angle: f64) -> impl Fn(Flat) -> Flat {
    let (sin, cos) = flat::turn(angle);

    move |[at_x, at_z]| {
        // North, -z, turns to east, +x.
        let (east, south) = (at_x - x, at_z - z);

        [
            x + (east * cos - south * sin),
            z + (east * sin + south * cos),
        ]
    }
}
