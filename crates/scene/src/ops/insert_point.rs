use serde::Deserialize;

use super::{fixed, shape};
use crate::draft::Draft;
use crate::flat::length;
use crate::ground;
use crate::scene::{Edge, Item, Part, Point, Scene, WallEdge};
use crate::{Code, Id, Refusal};

/// A new point on an edge, splitting it: the start piece keeps the edge's id (ADR 30).
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InsertPoint {
    pub edge: Id,
    /// Metres from the edge's start, inside the edge.
    pub offset: f64,
}

impl InsertPoint {
    /// The point inserted on a fence's line, where the edge is one; a refused offset names
    /// nothing, as a building's does.
    fn fenced(&self, scene: &mut Scene, ids: [Id; 2]) -> Option<Result<(), Refusal>> {
        let shaped = ground::shaped(scene, self.edge, |fence| {
            fence.insert(self.edge, self.offset, ids)
        })?;

        Some(shaped.map_err(|refusal| {
            if refusal.code == Code::InvalidNumber {
                Refusal::of(refusal.code)
            } else {
                refusal
            }
        }))
    }

    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        fixed::unedited(draft.scene, &[self.edge])?;

        let (point, piece) = (draft.id(), draft.id());

        if let Some(shaped) = self.fenced(draft.scene, [point, piece]) {
            return shaped;
        }
        let building = shape::owner(draft.scene, self.edge, |building| {
            building.edge(self.edge).is_some()
        })?;
        let split = building.edges.iter().position(|edge| edge.id == self.edge);
        let ends = split
            .and_then(|at| building.edges.get(at))
            .and_then(|edge| Some((edge.to, building.ends(edge)?)));
        let (Some(at), Some((end, [from, to]))) = (split, ends) else {
            return Err(Refusal::of(Code::UnknownId));
        };
        let along = self.offset / length(from, to);

        if !(along > 0.0 && along < 1.0) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        building.points.push(Point {
            id: point,
            x: from[0] + along * (to[0] - from[0]),
            z: from[1] + along * (to[1] - from[1]),
        });

        for edge in building
            .edges
            .iter_mut()
            .filter(|edge| edge.id == self.edge)
        {
            edge.to = point;
        }

        let rest = Edge {
            id: piece,
            from: point,
            to: end,
        };

        building.edges.insert(at + 1, rest);

        for part in &mut building.parts {
            lined(part, self.edge, piece);
        }

        // A wall item at or after the new point stands on the end piece; one across it stays.
        for item in &mut building.items {
            if let Item::Wall { edge, offset, .. } = item
                && *edge == self.edge
                && *offset >= self.offset
            {
                (*edge, *offset) = (piece, *offset - self.offset);
            }
        }

        shape::edited(building)
    }
}

/// Puts `piece` into the wall line of `part` after the edge it was split off, with that edge's
/// overhang.
fn lined(part: &mut Part, edge: Id, piece: Id) {
    let side = part.wall_line.iter().position(|side| side.edge == edge);
    let lined = side.and_then(|at| Some((at, part.wall_line.get(at)?.overhang)));

    if let Some((at, overhang)) = lined {
        let side = WallEdge {
            edge: piece,
            overhang,
        };

        part.wall_line.insert(at + 1, side);
    }
}
