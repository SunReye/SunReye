//! The stored scene (ADR 30). Walls, roof outlines and heights are derived, never stored.

use serde::{Deserialize, Serialize};

/// An element's permanent id: an integer from the scene's one counter, never reused.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Id(pub u64);

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scene {
    pub buildings: Vec<Building>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Building {
    pub id: Id,
    pub points: Vec<Point>,
    pub edges: Vec<Edge>,
    pub parts: Vec<Part>,
}

/// A plan position; its height comes from its faces' planes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Point {
    pub id: Id,
    pub x: f64,
    pub z: f64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Edge {
    pub id: Id,
    pub from: Id,
    pub to: Id,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Part {
    pub id: Id,
    /// Edge ids, counter-clockwise seen from above.
    pub wall_line: Vec<Id>,
    pub eave_height: f64,
    pub faces: Vec<Face>,
}

/// A roof face: a pitch in degrees, 0 for a flat face at `height`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Face {
    pub id: Id,
    pub pitch: f64,
    pub height: f64,
}

impl Scene {
    /// Every element's id, in document order.
    pub fn ids(&self) -> Vec<Id> {
        self.buildings.iter().flat_map(Building::ids).collect()
    }
}

impl Building {
    fn ids(&self) -> impl Iterator<Item = Id> {
        let parts = self
            .parts
            .iter()
            .flat_map(|part| std::iter::once(part.id).chain(part.faces.iter().map(|face| face.id)));

        std::iter::once(self.id)
            .chain(self.points.iter().map(|point| point.id))
            .chain(self.edges.iter().map(|edge| edge.id))
            .chain(parts)
    }

    /// The plan position an edge starts at and the one it ends at.
    pub fn ends(&self, edge: &Edge) -> Option<[[f64; 2]; 2]> {
        let at = |id| {
            let point = self.points.iter().find(|point| point.id == id)?;
            Some([point.x, point.z])
        };

        Some([at(edge.from)?, at(edge.to)?])
    }

    pub fn edge(&self, id: Id) -> Option<&Edge> {
        self.edges.iter().find(|edge| edge.id == id)
    }
}
