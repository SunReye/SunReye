//! Meshes and derived values, worked out from the stored scene.

use std::collections::BTreeSet;

use crate::flat::{self, Flat, NEAR};
use crate::polygon;
use crate::roof::{self, Roof};
use crate::scene::{Building, Edge, FixedFace, Item, Part, Point, Scene};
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

            // An element that stays while its mesh goes, as an edge whose wall does, is drawn
            // again as nothing.
            let gone = then.meshes.keys().filter(|id| new.contains(id));
            let gone = gone.filter(|id| !now.meshes.contains_key(id));

            changed.meshes.extend(gone.map(|&id| (id, Mesh::default())));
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

/// Everything of `building`, as it is drawn.
pub fn whole(building: &Building) -> Reading {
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
        } else if let Some(part) = roofed(building, id) {
            self.face(building, part, &roof::of(building, part), id);
        } else if let Some(face) = fixed(building, id) {
            self.fixed(face);
        } else if let Some(edge) = building.edge(id) {
            self.edge(building, edge);
        } else if let Some(item) = building.items.iter().find(|item| item.id() == id) {
            self.item(building, item);
        } else if let Some(point) = building.points.iter().find(|point| point.id == id) {
            self.point(point);
        } else {
            return false;
        }

        true
    }

    fn building(&mut self, building: &Building) {
        for part in &building.parts {
            self.part(building, part);
        }

        for point in &building.points {
            self.point(point);
        }

        for edge in &building.edges {
            self.length(building, edge.id);
        }

        for item in &building.items {
            self.item(building, item);
        }
    }

    /// An item needs a new place where its part, edge or face is gone, or it reaches past its
    /// edge's end (ADR 30): judged here alone, so no edit can leave it wrong.
    fn item(&mut self, building: &Building, item: &Item) {
        let own = |part: Id| building.parts.iter().find(|own| own.id == part);

        match *item {
            Item::Wall {
                id,
                part,
                edge,
                offset,
                width,
            } => {
                let lined = own(part)
                    .is_some_and(|part| part.wall_line.iter().any(|side| side.edge == edge));
                let fits =
                    long(building, edge).is_some_and(|length| offset + width <= length + NEAR);

                self.derived.insert(
                    id,
                    Derived::WallItem {
                        part,
                        edge,
                        offset,
                        width,
                        needs_new_place: !(lined && fits),
                    },
                );
            }
            Item::Roof {
                id,
                part,
                face,
                centre,
            } => {
                let roofed = own(part).is_some_and(|part| part.roofed(face));

                self.derived.insert(
                    id,
                    Derived::RoofItem {
                        part,
                        face,
                        centre,
                        needs_new_place: !roofed,
                    },
                );
            }
        }
    }

    fn part(&mut self, building: &Building, part: &Part) {
        let roof = roof::of(building, part);
        let fixed = part.fixed_faces.iter().flat_map(|face| &face.polygon);

        self.derived.insert(
            part.id,
            Derived::Part {
                eave_height: part.eave_height,
                ridge_height: fixed
                    .map(|corner| corner[1])
                    .fold(roof.ridge_height, f64::max),
            },
        );

        for face in &part.faces {
            self.face(building, part, &roof, face.id);
        }

        for face in &part.fixed_faces {
            self.fixed(face);
        }

        for (id, wall) in &roof.walls {
            self.wall(building, *id, wall);
        }

        // Its wall line's points are part of it.
        for edge in part
            .wall_line
            .iter()
            .filter_map(|side| building.edge(side.edge))
        {
            let ends = building.points.iter().filter(|point| point.id == edge.from);

            ends.for_each(|point| self.point(point));
        }
    }

    fn face(&mut self, building: &Building, part: &Part, roof: &Roof, id: Id) {
        let pieces = roof.faces.iter().find(|face| face.0 == id);
        let pieces = pieces.map_or(&[][..], |face| &face.1);
        let mut mesh = Mesh::default();

        for piece in pieces {
            mesh.add(piece, |&[x, _, z]| [x, z]);
        }

        if let Some(face) = part.faces.iter().find(|face| face.id == id) {
            let area = pieces.iter().map(|piece| polygon::area(piece)).sum::<f64>();

            self.derived.insert(
                id,
                Derived::Face {
                    pitch: face.pitch,
                    area,
                    module_area: area - roof::stood_on(building, id, pieces),
                    base_edge: face.base_edge,
                    level_line: face.level_line,
                },
            );
        }

        self.meshes.insert(id, mesh);
    }

    /// A fixed face is its own polygon: no plane of its part's roof cuts it.
    fn fixed(&mut self, face: &FixedFace) {
        let mut mesh = Mesh::default();
        let level = polygon::level(&face.polygon);

        mesh.add(&face.polygon, level);
        self.meshes.insert(face.id, mesh);
        self.derived.insert(
            face.id,
            Derived::Face {
                pitch: polygon::pitch(&face.polygon),
                area: polygon::area(&face.polygon),
                module_area: polygon::area(&face.polygon),
                base_edge: None,
                level_line: None,
            },
        );
    }

    fn wall(&mut self, building: &Building, id: Id, wall: &[Vec<[f64; 3]>]) {
        let mut mesh = Mesh::default();
        let first = wall.first().and_then(|piece| piece.first());
        let [foot_x, _, foot_z] = first.copied().unwrap_or_default();

        // Seen from outside a wall-line edge runs left to right, so this faces out.
        for piece in wall {
            mesh.add(piece, |&[x, y, z]| [(x - foot_x).hypot(z - foot_z), y]);
        }
        self.meshes.insert(id, mesh);
        self.length(building, id);
    }

    fn edge(&mut self, building: &Building, edge: &Edge) {
        self.length(building, edge.id);

        let over = |part: &&Part| part.wall_line.iter().any(|side| side.edge == edge.id);

        if let Some(part) = building.parts.iter().find(over) {
            let roof = roof::of(building, part);

            if let Some((id, wall)) = roof.walls.iter().find(|wall| wall.0 == edge.id) {
                self.wall(building, *id, wall);
            }
        }
    }

    fn length(&mut self, building: &Building, id: Id) {
        let edge = building.edge(id);

        if let Some((edge, length)) = edge.zip(long(building, id)) {
            let (from, to) = (edge.from, edge.to);

            self.derived.insert(id, Derived::Edge { from, to, length });
        }
    }

    fn point(&mut self, point: &Point) {
        let (x, z) = (point.x, point.z);

        self.derived.insert(point.id, Derived::Point { x, z });
    }
}

fn long(building: &Building, edge: Id) -> Option<f64> {
    let [from, to] = building.ends(building.edge(edge)?)?;

    Some(flat::length(from, to))
}

/// The part whose roof face `id` is.
fn roofed(building: &Building, id: Id) -> Option<&Part> {
    let has = |part: &&Part| part.faces.iter().any(|face| face.id == id);

    building.parts.iter().find(has)
}

/// The fixed face `id` of `building`.
fn fixed(building: &Building, id: Id) -> Option<&FixedFace> {
    let mut faces = building.parts.iter().flat_map(|part| &part.fixed_faces);

    faces.find(|face| face.id == id)
}

impl Mesh {
    /// Adds the polygon `corners` as triangles wound as it is; `flat` lays a corner into the
    /// polygon's plane. Corners that fall together in single precision are one corner.
    fn add(&mut self, corners: &[[f64; 3]], flat: impl Fn(&[f64; 3]) -> Flat) {
        #[expect(
            clippy::cast_possible_truncation,
            reason = "meshes are drawn in single precision"
        )]
        let drawn = |corner: &[f64; 3]| corner.map(|at| (at as f32 + 0.0).to_bits());
        let mut kept: Vec<&[f64; 3]> = Vec::new();

        for corner in corners {
            if kept.last().map(|last| drawn(last)) != Some(drawn(corner)) {
                kept.push(corner);
            }
        }

        if kept.len() > 1
            && kept.first().map(|first| drawn(first)) == kept.last().map(|last| drawn(last))
        {
            kept.pop();
        }

        let first = u32::try_from(self.positions.len() / 3).unwrap_or_default();
        let outline: Vec<Flat> = kept.iter().map(|corner| flat(corner)).collect();

        self.positions.extend(
            kept.iter()
                .flat_map(|corner| drawn(corner).map(f32::from_bits)),
        );
        self.indices.extend(
            flat::triangles(&outline)
                .iter()
                .flatten()
                .map(|&corner| first + u32::try_from(corner).unwrap_or_default()),
        );
    }
}
