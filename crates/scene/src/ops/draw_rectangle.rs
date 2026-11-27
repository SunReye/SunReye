use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::scene::{Building, Face};
use crate::{Code, Refusal};

/// A new building of one flat-roofed part over a rectangle square to the axes.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DrawRectangle {
    /// Two opposite corners, each x and z.
    pub corners: [Flat; 2],
    /// The walls' top above the ground.
    pub eave_height: f64,
}

impl DrawRectangle {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [[ax, az], [cx, cz]] = self.corners;
        // Twice the area of first corner, the corner along x, the far corner, the corner along z;
        // negative where that order runs counter-clockwise seen from above, north being -z.
        let turn = (cx - ax) * (cz - az);

        if !turn.is_finite() || !self.eave_height.is_finite() || self.eave_height <= 0.0 {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let corners = if turn < 0.0 {
            [[ax, az], [cx, az], [cx, cz], [ax, cz]]
        } else if turn > 0.0 {
            [[ax, az], [ax, cz], [cx, cz], [cx, az]]
        } else {
            return Err(Refusal::of(Code::CollapsingFace));
        };

        shape::alone(draft.scene, &[], &[corners.to_vec()])?;

        let mut building = Building::walled(&corners, self.eave_height, || draft.id());
        let roof = Face {
            id: draft.id(),
            pitch: 0.0,
            base_edge: None,
            height: Some(self.eave_height),
            level_line: None,
        };

        building
            .parts
            .iter_mut()
            .for_each(|part| part.faces.push(roof.clone()));
        draft.scene.buildings.push(building);

        Ok(())
    }
}
