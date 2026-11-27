use serde::Deserialize;

use crate::draft::Draft;
use crate::scene::{Building, Edge, Face, Part, Point};
use crate::{Code, Refusal};

/// A new building of one flat-roofed part over a rectangle square to the axes.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DrawRectangle {
    /// Two opposite corners, each x and z.
    pub corners: [[f64; 2]; 2],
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

        let (id, part) = (draft.id(), draft.id());
        let points = corners.map(|[x, z]| Point { id: draft.id(), x, z });
        let edges: Vec<Edge> = points
            .iter()
            .zip(points.iter().cycle().skip(1))
            .map(|(from, to)| Edge { id: draft.id(), from: from.id, to: to.id })
            .collect();
        let roof = Face { id: draft.id(), pitch: 0.0, height: self.eave_height };

        draft.scene.buildings.push(Building {
            id,
            points: points.into(),
            parts: vec![Part {
                id: part,
                wall_line: edges.iter().map(|edge| edge.id).collect(),
                eave_height: self.eave_height,
                faces: vec![roof],
            }],
            edges,
        });

        Ok(())
    }
}
