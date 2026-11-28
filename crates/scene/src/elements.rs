//! The scene's elements as one list (#932, ADR 31): ids, kinds and owners, no geometry. The
//! editor looks among them for what a box may take, a part's building and what a building or
//! part is drawn with, and keeps no list of its own.

use serde::Serialize;

use crate::kept::Kept;
use crate::scene::{Building, Item, Part, Scene};
use crate::{Id, Standing};

/// One element of the scene.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Element {
    pub id: Id,
    pub kind: Kind,
    /// The building it is of; a building names itself.
    pub building: Id,
    /// The part it is of: a roof face's, a wall-line edge's (the last part over it, whose wall
    /// is drawn), its points', an item's. None for a building, a part and a drawing's lines and
    /// points.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part: Option<Id>,
    /// A part's: what it stands on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub standing: Option<Standing>,
    /// An edge's: a wall stands over it, drawn under the edge's id.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub wall: bool,
}

/// What kind of element: a building, or what `Derived` names.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Building,
    Part,
    /// A roof face, a fixed one included.
    Face,
    Edge,
    Point,
    WallItem,
    RoofItem,
}

/// Every element of `scene`, drawn as `kept`, by id.
pub fn listed(scene: &Scene, kept: &Kept) -> Vec<Element> {
    let mut elements: Vec<Element> = scene
        .buildings
        .iter()
        .flat_map(|building| of(building, kept))
        .collect();

    elements.sort_unstable_by_key(|element| element.id);

    elements
}

/// The elements of `building`.
fn of(building: &Building, kept: &Kept) -> Vec<Element> {
    let element = |id, kind, part| Element {
        id,
        kind,
        building: building.id,
        part,
        standing: None,
        wall: false,
    };
    let drawn = kept.drawn(building.id).map(|drawn| &drawn.reading.meshes);
    let walled = |id| {
        drawn
            .and_then(|meshes| meshes.get(&id))
            .is_some_and(|mesh| !mesh.indices.is_empty())
    };
    let mut elements = vec![element(building.id, Kind::Building, None)];

    for part in &building.parts {
        let faces = part.faces.iter().map(|face| face.id);
        let faces = faces.chain(part.fixed_faces.iter().map(|face| face.id));

        elements.push(Element {
            standing: Some(part.standing),
            ..element(part.id, Kind::Part, None)
        });
        elements.extend(faces.map(|face| element(face, Kind::Face, Some(part.id))));
    }

    for edge in &building.edges {
        let part = over(building, edge.id).map(|part| part.id);

        elements.push(Element {
            wall: part.is_some() && walled(edge.id),
            ..element(edge.id, Kind::Edge, part)
        });
    }

    for point in &building.points {
        let part = building.parts.iter().rev().find(|part| {
            let mut edges = part
                .wall_line
                .iter()
                .filter_map(|side| building.edge(side.edge));

            edges.any(|edge| edge.from == point.id)
        });

        elements.push(element(point.id, Kind::Point, part.map(|part| part.id)));
    }

    for item in &building.items {
        let (kind, part) = match *item {
            Item::Wall { part, .. } => (Kind::WallItem, part),
            Item::Roof { part, .. } => (Kind::RoofItem, part),
        };

        elements.push(element(item.id(), kind, Some(part)));
    }

    elements
}

/// The last part whose wall line runs over the edge `edge`, as its wall is the one drawn.
fn over(building: &Building, edge: Id) -> Option<&Part> {
    let mut parts = building.parts.iter().rev();

    parts.find(|part| part.wall_line.iter().any(|side| side.edge == edge))
}
