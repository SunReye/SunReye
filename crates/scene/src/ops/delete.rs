use serde::Deserialize;

use super::{fixed, shape};
use crate::draft::Draft;
use crate::scene::{Building, Point, Scene};
use crate::{Code, Id, Refusal, micro_inverters, optimizers};

/// Takes buildings, parts, faces, edges, points, items, what stands on the ground, modules, module
/// and optimizer and micro-inverter types, optimizers, micro-inverters, strings and AC circuits
/// out.
///
/// A deleted string unwires its modules, a deleted AC circuit its micro-inverters, and a deleted
/// optimizer or micro-inverter leaves its modules; a deleted module takes its optimizer or
/// micro-inverter, and so its place in a circuit (ADR 34).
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
        let unknown: Vec<Id> = self
            .ids
            .iter()
            .filter(|id| !all.contains(id))
            .copied()
            .collect();

        if !unknown.is_empty() {
            return Err(Refusal {
                code: Code::UnknownId,
                ids: unknown,
            });
        }

        self.modules(draft.scene)?;

        draft
            .scene
            .buildings
            .retain(|building| !self.ids.contains(&building.id));

        draft.scene.ground.retain(|on| !self.ids.contains(&on.id()));

        // An item goes alone: that is no edit of its building's shape.
        for building in &mut draft.scene.buildings {
            building.items.retain(|item| !self.ids.contains(&item.id()));
        }

        let touched = |building: &Building| building.ids().any(|id| self.ids.contains(&id));
        let edited: Vec<Id> = draft
            .scene
            .buildings
            .iter()
            .filter(|building| touched(building))
            .map(|building| building.id)
            .collect();

        for building in &mut draft.scene.buildings {
            self.whole(building);
        }

        // Of what the ids name only points are left: one under a fixed face that stays.
        fixed::unedited(draft.scene, &self.ids)?;

        for building in &mut draft.scene.buildings {
            if edited.contains(&building.id) {
                let joined = shape::ending(building, &self.ids);

                self.points(building);
                shape::uncrossed(building, &joined)?;
                shape::edited(building)?;
            }
        }

        shape::tidy(draft);

        Ok(())
    }

    /// Takes the modules, fields, optimizers, strings and types the ids name out of `scene`
    /// (ADR 34): a field goes with its last module, an optimizer or micro-inverter with any
    /// of its modules, and a type in use by a field, device or string that stays is refused.
    fn modules(&self, scene: &mut Scene) -> Result<(), Refusal> {
        let named = |id: &Id| self.ids.contains(id);

        for building in &mut scene.buildings {
            building.fields.retain(|field| !named(&field.id));

            for field in &mut building.fields {
                field.modules.retain(|module| !named(&module.id));
            }

            building.fields.retain(|field| !field.modules.is_empty());
        }

        scene.strings.retain(|string| !named(&string.id));
        scene.ac_circuits.retain(|circuit| !named(&circuit.id));
        scene.optimizers.retain(|optimizer| !named(&optimizer.id));
        scene.micro_inverters.retain(|micro| !named(&micro.id));
        optimizers::forget_lost_modules(scene);
        micro_inverters::forget_lost_modules(scene);

        let fields = scene.buildings.iter().flat_map(|building| &building.fields);
        let optimized = scene
            .optimizers
            .iter()
            .filter(|optimizer| named(&optimizer.r#type))
            .map(|optimizer| optimizer.id)
            .chain(
                scene
                    .micro_inverters
                    .iter()
                    .filter(|micro| named(&micro.r#type))
                    .map(|micro| micro.id),
            );
        let strings = scene
            .strings
            .iter()
            .filter(|string| string.module_type.as_ref().is_some_and(named))
            .map(|string| string.id);
        let in_use: Vec<Id> = fields
            .filter(|field| named(&field.module_type))
            .map(|field| field.id)
            .chain(optimized)
            .chain(strings)
            .collect();

        if !in_use.is_empty() {
            return Err(Refusal {
                code: Code::TypeInUse,
                ids: in_use,
            });
        }

        scene
            .module_types
            .retain(|module_type| !named(&module_type.id));
        scene.optimizer_types.retain(|held| !named(&held.id));
        scene.micro_inverter_types.retain(|held| !named(&held.id));

        Ok(())
    }

    /// Takes the parts, faces and edges the ids name out of `building`.
    fn whole(&self, building: &mut Building) {
        let named = |id: &Id| self.ids.contains(id);
        let ids = |ids: &mut dyn Iterator<Item = Id>| ids.filter(named).collect::<Vec<Id>>();
        let parts = ids(&mut building.parts.iter().map(|part| part.id));
        let edges = ids(&mut building.edges.iter().map(|edge| edge.id));

        for part in parts {
            shape::remove_part(building, part);
        }

        for part in &mut building.parts {
            part.faces.retain(|face| !named(&face.id));
            shape::unrested(part);
            part.fixed_faces.retain(|face| !named(&face.id));
        }

        for edge in edges {
            shape::remove_edge(building, edge);
        }
    }

    /// Takes the points the ids name out of `building`: one that went with another is gone.
    fn points(&self, building: &mut Building) {
        let named = |point: &&Point| self.ids.contains(&point.id);
        let points: Vec<Id> = building
            .points
            .iter()
            .filter(named)
            .map(|point| point.id)
            .collect();
        let left = |building: &Building, id: Id| building.points.iter().any(|point| point.id == id);

        for point in points {
            if left(building, point) {
                shape::remove_point(building, point);
            }
        }
    }
}
