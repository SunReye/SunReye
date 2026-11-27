//! Meshes and derived values, worked out from the stored scene.

use std::collections::BTreeSet;

use crate::scene::{Building, Edge, Face, Part, Scene};
use crate::{Answer, Code, Derived, Id, Mesh, Reading, Refusal};

/// What turned `before` into `after`: the meshes and values that differ, building by building.
pub fn between(before: &Scene, after: &Scene) -> Answer {
    let old: BTreeSet<Id> = before.ids().into_iter().collect();
    let new: BTreeSet<Id> = after.ids().into_iter().collect();
    let mut changed = Reading::default();

    for building in &after.buildings {
        let was = before.buildings.iter().find(|was| was.id == building.id);

        if was != Some(building) {
            let then = was.map(whole).unwrap_or_default();
            let now = whole(building);

            changed.meshes.extend(
                now.meshes
                    .into_iter()
                    .filter(|(id, mesh)| then.meshes.get(id) != Some(mesh)),
            );
            changed.derived.extend(
                now.derived
                    .into_iter()
                    .filter(|(id, value)| then.derived.get(id) != Some(value)),
            );
        }
    }

    Answer {
        created: new.difference(&old).copied().collect(),
        deleted: old.difference(&new).copied().collect(),
        changed,
        warnings: Vec::new(),
    }
}

/// Everything in the scene, as a host draws it from nothing.
pub fn all(scene: &Scene) -> Reading {
    let mut reading = Reading::default();

    for building in &scene.buildings {
        reading.building(building);
    }

    reading
}

/// The meshes and values of `ids` and of what they are made of.
pub fn of(scene: &Scene, ids: &[Id]) -> Result<Reading, Refusal> {
    let mut reading = Reading::default();
    let unknown: Vec<Id> = ids
        .iter()
        .filter(|&&id| {
            !scene
                .buildings
                .iter()
                .any(|building| reading.element(building, id))
        })
        .copied()
        .collect();

    if unknown.is_empty() {
        Ok(reading)
    } else {
        Err(Refusal {
            code: Code::UnknownId,
            ids: unknown,
        })
    }
}

fn whole(building: &Building) -> Reading {
    let mut reading = Reading::default();

    reading.building(building);

    reading
}

impl Reading {
    /// Reads element `id` of `building`; false where it has none.
    fn element(&mut self, building: &Building, id: Id) -> bool {
        if building.id == id {
            self.building(building);
        } else if let Some(part) = building.parts.iter().find(|part| part.id == id) {
            self.part(building, part);
        } else if let Some((part, face)) = roof_face(building, id) {
            self.face(building, part, face);
        } else if let Some(edge) = building.edge(id) {
            self.edge(building, edge);
        } else {
            return building.points.iter().any(|point| point.id == id);
        }

        true
    }

    fn building(&mut self, building: &Building) {
        for part in &building.parts {
            self.part(building, part);
        }

        for edge in &building.edges {
            self.edge(building, edge);
        }
    }

    fn part(&mut self, building: &Building, part: &Part) {
        let ridge_height = part
            .faces
            .iter()
            .map(|face| face.height)
            .fold(part.eave_height, f64::max);

        self.derived.insert(
            part.id,
            Derived::Part {
                eave_height: part.eave_height,
                ridge_height,
            },
        );

        for face in &part.faces {
            self.face(building, part, face);
        }

        for edge in part.wall_line.iter().filter_map(|&id| building.edge(id)) {
            self.edge(building, edge);
        }
    }

    /// A flat face: its part's wall line at the face's height.
    fn face(&mut self, building: &Building, part: &Part, face: &Face) {
        let outline: Vec<[f64; 2]> = part
            .wall_line
            .iter()
            .filter_map(|&id| building.ends(building.edge(id)?))
            .map(|[from, _]| from)
            .collect();
        let corners: Vec<[f64; 3]> = outline.iter().map(|&[x, z]| [x, face.height, z]).collect();

        self.derived.insert(
            face.id,
            Derived::Face {
                pitch: face.pitch,
                area: area(&outline),
            },
        );
        self.meshes.insert(face.id, fan(&corners));
    }

    fn edge(&mut self, building: &Building, edge: &Edge) {
        let Some([from, to]) = building.ends(edge) else {
            return;
        };

        self.derived.insert(
            edge.id,
            Derived::Edge {
                length: (to[0] - from[0]).hypot(to[1] - from[1]),
            },
        );

        if let Some(part) = building
            .parts
            .iter()
            .find(|part| part.wall_line.contains(&edge.id))
        {
            let top = part.eave_height;

            // Seen from outside a wall-line edge runs left to right, so this faces out.
            self.meshes.insert(
                edge.id,
                fan(&[
                    [from[0], 0.0, from[1]],
                    [to[0], 0.0, to[1]],
                    [to[0], top, to[1]],
                    [from[0], top, from[1]],
                ]),
            );
        }
    }
}

fn roof_face(building: &Building, id: Id) -> Option<(&Part, &Face)> {
    building
        .parts
        .iter()
        .find_map(|part| Some((part, part.faces.iter().find(|face| face.id == id)?)))
}

/// The area a plan outline encloses.
#[expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]
fn area(outline: &[[f64; 2]]) -> f64 {
    let twice: f64 = outline
        .iter()
        .zip(outline.iter().cycle().skip(1))
        .map(|(from, to)| from[0] * to[1] - to[0] * from[1])
        .sum();

    twice.abs() / 2.0
}

/// A convex outline as triangles about its first corner, wound as the outline is.
fn fan(corners: &[[f64; 3]]) -> Mesh {
    #[expect(
        clippy::cast_possible_truncation,
        reason = "meshes are drawn in single precision"
    )]
    let positions = corners.iter().flatten().map(|&at| at as f32).collect();
    let indices = (1..)
        .zip(2..)
        .take(corners.len().saturating_sub(2))
        .flat_map(|(b, c)| [0, b, c])
        .collect();

    Mesh { positions, indices }
}
