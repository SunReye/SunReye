use serde::Deserialize;

use super::shape;
use crate::draft::Draft;
use crate::scene::Building;
use crate::{Code, Id, Refusal};

/// Takes buildings, parts, faces, edges, points and items out.
///
/// A part goes with its wall line, an edge with the parts whose wall line it leaves open, a
/// point as delete point takes it. Only a building takes its items along: one whose place goes
/// is kept (ADR 30).
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Delete {
    pub ids: Vec<Id>,
}

impl Delete {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let all = draft.scene.ids();
        let unknown: Vec<Id> = self.ids.iter().filter(|id| !all.contains(id)).copied().collect();

        if !unknown.is_empty() {
            return Err(Refusal {
                code: Code::UnknownId,
                ids: unknown,
            });
        }

        draft.scene.buildings.retain(|building| !self.ids.contains(&building.id));

        for building in &mut draft.scene.buildings {
            // An item goes alone: that is no edit of its building's shape.
            building.items.retain(|item| !self.ids.contains(&item.id()));

            if building.ids().any(|id| self.ids.contains(&id)) {
                self.from(building);
                shape::edited(building)?;
            }
        }

        shape::tidy(draft.scene);

        Ok(())
    }

    /// Takes what the ids name out of `building`: an element that went with another is gone.
    fn from(&self, building: &mut Building) {
        let named = |id: &Id| self.ids.contains(id);
        let ids = |ids: &mut dyn Iterator<Item = Id>| ids.filter(named).collect::<Vec<Id>>();
        let parts = ids(&mut building.parts.iter().map(|part| part.id));
        let edges = ids(&mut building.edges.iter().map(|edge| edge.id));
        let points = ids(&mut building.points.iter().map(|point| point.id));

        for part in parts {
            shape::remove_part(building, part);
        }

        for part in &mut building.parts {
            part.faces.retain(|face| !named(&face.id));
        }

        for edge in edges {
            shape::remove_edge(building, edge);
        }

        let left = |building: &Building, id: Id| building.points.iter().any(|point| point.id == id);

        for point in points {
            if left(building, point) {
                shape::remove_point(building, point);
            }
        }
    }
}
