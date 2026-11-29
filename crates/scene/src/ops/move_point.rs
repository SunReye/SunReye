use serde::Deserialize;

use super::{fixed, shape};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::ground;
use crate::scene::{Building, Part};
use crate::{Code, Id, Refusal, roof};

/// Edit shape's moved point (ADR 30).
///
/// A point on a base edge moves that edge and the faces keep their pitch. A point on a computed
/// line keeps its height, and the faces meeting there take the pitch that reaches it.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MovePoint {
    pub point: Id,
    /// x and z.
    pub to: Flat,
}

impl MovePoint {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        if !self.to.iter().all(|at| at.is_finite()) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        if let Some(shaped) = ground::shaped(draft.scene, self.point, |fence| {
            fence.put(self.point, self.to);

            Ok(())
        }) {
            return shaped;
        }

        fixed::unedited(draft.scene, &[self.point])?;

        let building = shape::owner(draft.scene, self.point, |building| {
            building.points.iter().any(|point| point.id == self.point)
        })?;

        let solved = self.solved(building);

        for point in building
            .points
            .iter_mut()
            .filter(|point| point.id == self.point)
        {
            [point.x, point.z] = self.to;
        }

        let faces = building.parts.iter_mut().flat_map(|part| &mut part.faces);

        for face in faces {
            let Some(&(_, pitch)) = solved.iter().find(|solved| solved.0 == face.id) else {
                continue;
            };

            if !(pitch > 0.0 && pitch < 90.0) {
                return Err(Refusal {
                    code: Code::CollapsingFace,
                    ids: vec![face.id],
                });
            }

            face.pitch = pitch;
        }

        shape::edited(building)
    }
}

impl MovePoint {
    /// The pitches the move solves, by face: none for a point on a base edge or under one face.
    fn solved(&self, building: &Building) -> Vec<(Id, f64)> {
        let ends = |id: Id| {
            building
                .edge(id)
                .is_some_and(|edge| [edge.from, edge.to].contains(&self.point))
        };
        let based = |part: &Part| {
            part.faces
                .iter()
                .filter_map(|face| face.base_edge)
                .any(ends)
        };
        let Some(at) = building.points.iter().find(|point| point.id == self.point) else {
            return Vec::new();
        };

        if building.parts.iter().any(based) {
            return Vec::new();
        }

        let lined = |part: &&Part| part.wall_line.iter().any(|side| ends(side.edge));

        building
            .parts
            .iter()
            .filter(lined)
            .flat_map(|part| {
                let (height, faces) = roof::meeting(building, part, [at.x, at.z]);
                let met = faces.len() > 1;
                let faces = part
                    .faces
                    .iter()
                    .filter(move |face| met && faces.contains(&face.id));

                faces.filter_map(move |face| {
                    let pitch =
                        roof::pitch_through(building, part, face.base_edge?, self.to, height);

                    Some((face.id, pitch))
                })
            })
            .collect()
    }
}
