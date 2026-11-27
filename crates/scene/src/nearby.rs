//! What lies within snapping reach of a place (ADR 31): the snap candidates, so the editor keeps
//! no geometry and no index of its own.

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::flat::{self, Flat};
use crate::scene::{Building, Scene};
use crate::{Code, Id, Refusal, Standing};

/// A place on a level and how far around it to look.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Reach {
    /// x and z.
    pub place: Flat,
    /// What is drawn on, as a part stands: the ground, a height or a roof face.
    #[serde(default)]
    pub level: Standing,
    /// Metres, seen from above.
    pub radius: f64,
}

/// The points and edges within reach, each nearest first.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Nearby {
    pub points: Vec<NearPoint>,
    pub edges: Vec<NearEdge>,
}

/// A point's exact plan position: a line drawn there joins it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct NearPoint {
    pub id: Id,
    pub x: f64,
    pub z: f64,
}

/// Where an edge's points are, its start first.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct NearEdge {
    pub id: Id,
    pub ends: [Flat; 2],
}

/// The points and edges of `scene` within `reach` on its level, but those `left_out`. A part's
/// lie on what it stands on; a drawing's, on no part yet, lie on every level.
///
/// # Errors
/// A number that is not finite, a radius under zero, or a level on no roof face.
pub fn around(scene: &Scene, reach: &Reach, left_out: &BTreeSet<Id>) -> Result<Nearby, Refusal> {
    taken(scene, reach)?;

    let mut points: Vec<(f64, NearPoint)> = Vec::new();
    let mut edges: Vec<(f64, NearEdge)> = Vec::new();

    for building in &scene.buildings {
        let on_level = |edge: Id| on(building, edge, reach.level);

        for edge in &building.edges {
            let Some(ends) = building.ends(edge) else {
                continue;
            };
            let away = apart(reach.place, ends);

            if away <= reach.radius && !left_out.contains(&edge.id) && on_level(edge.id) {
                edges.push((away, NearEdge { id: edge.id, ends }));
            }
        }

        for point in &building.points {
            let away = flat::length(reach.place, [point.x, point.z]);
            let mut edges = building
                .edges
                .iter()
                .filter(|edge| edge.from == point.id || edge.to == point.id);
            // A point lies where one of its edges does; one of no edge lies on every level.
            let lies = building
                .edges
                .iter()
                .all(|edge| edge.from != point.id && edge.to != point.id)
                || edges.any(|edge| on_level(edge.id));

            if away <= reach.radius && !left_out.contains(&point.id) && lies {
                let (id, x, z) = (point.id, point.x, point.z);

                points.push((away, NearPoint { id, x, z }));
            }
        }
    }

    points.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.id.cmp(&b.1.id)));
    edges.sort_by(|a, b| a.0.total_cmp(&b.0).then(a.1.id.cmp(&b.1.id)));

    Ok(Nearby {
        points: points.into_iter().map(|(_, point)| point).collect(),
        edges: edges.into_iter().map(|(_, edge)| edge).collect(),
    })
}

/// Refuses a number that is not finite, a radius under zero and a level on no roof face.
fn taken(scene: &Scene, reach: &Reach) -> Result<(), Refusal> {
    let level = match reach.level {
        Standing::Height(height) => height.is_finite(),
        Standing::Ground | Standing::Face(_) => true,
    };

    if !(reach.place.iter().all(|at| at.is_finite())
        && level
        && reach.radius.is_finite()
        && reach.radius >= 0.0)
    {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    if let Standing::Face(face) = reach.level {
        let mut parts = scene.buildings.iter().flat_map(|building| &building.parts);

        if !parts.any(|part| part.roofed(face)) {
            let code = if scene.ids().contains(&face) {
                Code::WrongKind
            } else {
                Code::UnknownId
            };

            return Err(Refusal {
                code,
                ids: vec![face],
            });
        }
    }

    Ok(())
}

/// Whether the edge `edge` of `building` lies on `level`: a wall-line edge where its part
/// stands, a drawing's line everywhere.
fn on(building: &Building, edge: Id, level: Standing) -> bool {
    let mut parts = building
        .parts
        .iter()
        .filter(|part| part.wall_line.iter().any(|side| side.edge == edge))
        .peekable();

    parts.peek().is_none() || parts.any(|part| part.standing == level)
}

/// How far `at` lies from the nearest place of the side `from`–`to`.
fn apart(at: Flat, [from, to]: [Flat; 2]) -> f64 {
    let share = if flat::length(from, to) > 0.0 {
        flat::share([from, to], at).clamp(0.0, 1.0)
    } else {
        0.0
    };

    flat::length(at, flat::between(from, to, share))
}
