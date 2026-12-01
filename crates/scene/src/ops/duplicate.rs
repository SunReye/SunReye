use std::collections::BTreeMap;

use serde::Deserialize;

use super::regenerate::rename;
use super::{selection, shape};
use crate::draft::Draft;
use crate::flat::{Flat, meet, shared};
use crate::ground::{self, OnGround};
use crate::items;
use crate::items::lying::{self, Lying};
use crate::roof;
use crate::scene::{Building, Item, Part, Scene, Standing};
use crate::{Code, Id, Refusal};

/// Copies buildings, parts and what stands on the ground (ADR 31): the copies stand 1 m east
/// past the originals' far side, or 1 m past a building in the way there. The place is never
/// refused.
///
/// A dormer's copy that lands off its face answers a warning (`off_face`).
///
/// A copied building is a building of its own and keeps its recipe and items. A copied part
/// stays a part of its building, with the parts standing on its faces and the items on it.
///
/// Or copies items of a kind, each to the first free place to its right on its own wall or roof
/// face, else the first free place on the wall or the one nearest the face's middle (ADR 35):
/// they are copied alone.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Duplicate {
    pub ids: Vec<Id>,
}

/// A copy to make, still where its original is and under its ids.
struct Piece {
    /// The building its parts join; a building of its own without one.
    host: Option<Id>,
    copy: Building,
}

impl Duplicate {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        // An equipment object on the ground, the grid object too, is left out of a copy with
        // more; alone, it is refused as no copy.
        let others = ground::others(draft.scene, &self.ids);

        if !others.is_empty() && others.len() < self.ids.len() {
            return Self { ids: others }.run(draft);
        }

        let lain = lying::among(draft.scene, &self.ids);

        if !lain.is_empty() {
            return self.alone(draft, &lain, lain_copied);
        }

        let stood: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| items::holds(draft.scene, *id))
            .collect();

        if !stood.is_empty() {
            return self.alone(draft, &stood, items::duplicated);
        }

        self.wholes(draft)
    }

    /// Copies buildings, parts and what stands on the ground, one past the other.
    fn wholes(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        self.kinds(draft.scene)?;

        let pieces: Vec<Piece> = draft
            .scene
            .buildings
            .iter()
            .filter_map(|building| self.piece(building))
            .collect();
        let grounded: Vec<OnGround> = draft
            .scene
            .ground
            .iter()
            .filter(|on| self.ids.contains(&on.id()))
            .cloned()
            .collect();
        let by = distance(draft.scene, &pieces, &grounded);

        // In the originals' order of ids, so that a copy is numbered as its original is.
        let copied = pieces.iter().flat_map(|piece| {
            // A part's copy joins its building, which keeps its id.
            piece.copy.ids().skip(usize::from(piece.host.is_some()))
        });
        let copied = copied.chain(grounded.iter().flat_map(OnGround::ids));
        let mut ids: BTreeMap<Id, Id> = copied.map(|id| (id, id)).collect();

        for copy in ids.values_mut() {
            *copy = draft.id();
        }

        let mut parts = Vec::new();

        for Piece { host, mut copy } in pieces {
            rename(&mut copy, |id| ids.get(&id).copied().unwrap_or(id));
            shift(&mut copy, by);
            parts.extend(copy.parts.iter().map(|part| part.id));

            let hosts = &mut draft.scene.buildings;

            match host.and_then(|host| hosts.iter_mut().find(|building| building.id == host)) {
                Some(building) => {
                    building.points.append(&mut copy.points);
                    building.edges.append(&mut copy.edges);
                    building.parts.append(&mut copy.parts);
                    building.items.append(&mut copy.items);
                    // A part more is no roof its recipe makes.
                    shape::by_hand(building);
                }
                None => hosts.push(copy),
            }
        }

        laid(draft, grounded, &ids, by);
        borne(draft, &parts);

        Ok(())
    }

    /// Copies the items `alone`, of a kind, each by `copied` on its own wall or face; refuses
    /// anything else named with them.
    fn alone(
        &self,
        draft: &mut Draft<'_>,
        alone: &[Id],
        copied: fn(&mut Scene, Id, Id) -> Result<(), Refusal>,
    ) -> Result<(), Refusal> {
        let others: Vec<Id> = self
            .ids
            .iter()
            .copied()
            .filter(|id| !alone.contains(id))
            .collect();

        selection::known(draft.scene, &others)?;

        if !others.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: others,
            });
        }

        alone.iter().try_for_each(|&id| {
            let copy = draft.id();

            copied(draft.scene, id, copy)
        })
    }

    /// Refuses ids that are no building, no part and nothing on the ground it copies.
    fn kinds(&self, scene: &Scene) -> Result<(), Refusal> {
        let all = scene.ids();
        let copied = |id: &Id| {
            ground::copied(scene, *id)
                || scene.buildings.iter().any(|building| {
                    building.id == *id || building.parts.iter().any(|part| part.id == *id)
                })
        };
        let (other, unknown): (Vec<Id>, Vec<Id>) = self
            .ids
            .iter()
            .filter(|id| !copied(id))
            .partition(|id| all.contains(id));

        if !unknown.is_empty() {
            return Err(Refusal {
                code: Code::UnknownId,
                ids: unknown,
            });
        }

        if !other.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: other,
            });
        }

        Ok(())
    }

    /// What is copied of `building`: all of it where it is named, else the parts named, with
    /// their wall lines, the parts standing on their faces and the items on them.
    fn piece(&self, building: &Building) -> Option<Piece> {
        if self.ids.contains(&building.id) {
            let mut copy = building.clone();

            copy.items.retain(items::copied);

            return Some(Piece { host: None, copy });
        }

        let named = selection::parts(building, &self.ids);
        let parts: Vec<Part> = building
            .parts
            .iter()
            .filter(|part| named.contains(&part.id))
            .cloned()
            .collect();
        let sides = || parts.iter().flat_map(|part| &part.wall_line);
        let lined = |id: Id| sides().any(|side| side.edge == id);
        let edges: Vec<_> = building
            .edges
            .iter()
            .filter(|edge| lined(edge.id))
            .cloned()
            .collect();
        let ends = |id: Id| edges.iter().any(|edge| [edge.from, edge.to].contains(&id));
        let on = |item: &&Item| match item {
            Item::Wall { part, .. } | Item::Roof { part, .. } => named.contains(part),
        };

        let points = building.points.iter().filter(|point| ends(point.id));
        let points = points.cloned().collect();
        // A copied part's roof is bare: a rack field stays where it stood, as modules do.
        let items = building
            .items
            .iter()
            .filter(on)
            .filter(|item| items::copied(item) && item.rack().is_none());
        let items = items.cloned().collect();

        (!parts.is_empty()).then_some(Piece {
            host: Some(building.id),
            copy: Building {
                id: building.id,
                name: None,
                points,
                edges,
                parts,
                recipe: None,
                items,
                // A copied part's roof is bare: its modules stay where they were laid.
                fields: Vec::new(),
            },
        })
    }
}

/// How far east the copies of `pieces` and `grounded` land: 1 m past their far side, or 1 m
/// past what stands in their way there.
fn distance(scene: &Scene, pieces: &[Piece], grounded: &[OnGround]) -> f64 {
    let (near, far) = reach(pieces, grounded);
    let mut by = if near <= far { far - near + 1.0 } else { 1.0 };

    // Each step lands past one more thing in the way, so the steps end.
    while let Some(past) = blocked(scene, pieces, by) {
        let on = past + 1.0 - near;

        if on <= by {
            break;
        }

        by = on;
    }

    by
}

/// How far west and east `pieces` and `grounded` reach together.
fn reach(pieces: &[Piece], grounded: &[OnGround]) -> (f64, f64) {
    let east = pieces.iter().flat_map(|piece| &piece.copy.points);
    let reaches = east.map(|point| [point.x; 2]);
    let reaches = reaches.chain(grounded.iter().map(OnGround::reach));

    reaches.fold(
        (f64::INFINITY, f64::NEG_INFINITY),
        |(near, far), [west, east]| (near.min(west), far.max(east)),
    )
}

/// Lays the copies of `grounded` `by` metres east, each under its id in `ids`.
fn laid(draft: &mut Draft<'_>, grounded: Vec<OnGround>, ids: &BTreeMap<Id, Id>, by: f64) {
    for mut on in grounded {
        on.moved([by, 0.0]);
        on.rename(|id| ids.get(&id).copied().unwrap_or(id));
        draft.scene.ground.push(on);
    }
}

/// Warns of each of the copied `parts` that stands on a face but not wholly on it (ADR 35): a
/// copy's place is never refused. Named are the part and the face.
fn borne(draft: &mut Draft<'_>, parts: &[Id]) {
    let off: Vec<Vec<Id>> = draft
        .scene
        .buildings
        .iter()
        .flat_map(|building| {
            let copied = building
                .parts
                .iter()
                .filter(|part| parts.contains(&part.id));

            copied.filter_map(move |part| match part.standing {
                Standing::Face(face) if !roof::bears(building, face, &part.corners(building)) => {
                    Some(vec![part.id, face])
                }
                Standing::Face(_) | Standing::Ground | Standing::Height(_) => None,
            })
        })
        .collect();

    for ids in off {
        draft.warn(Code::OffFace, ids);
    }
}

/// The nearest far side, along x, of what stands in the way of `pieces` carried `by` metres
/// east: a building whose wall lines a copy's would touch, and a part a dormer's copy would
/// share ground with on its face. Nothing where the way is clear.
fn blocked(scene: &Scene, pieces: &[Piece], by: f64) -> Option<f64> {
    let far = |walls: &[Vec<Flat>]| {
        let east = walls.iter().flatten().map(|at| at[0]);

        east.fold(f64::NEG_INFINITY, f64::max)
    };
    let mut past: Vec<f64> = Vec::new();

    for piece in pieces {
        let carried = |part: &Part| -> Vec<Flat> {
            let corners = part.corners(&piece.copy);

            corners.iter().map(|&[x, z]| [x + by, z]).collect()
        };
        let walls: Vec<Vec<Flat>> = piece.copy.parts.iter().map(carried).collect();
        let others = scene
            .buildings
            .iter()
            .filter(|other| Some(other.id) != piece.host);

        for other in others {
            let parts = other.parts.iter();
            let theirs: Vec<Vec<Flat>> = parts.map(|part| part.corners(other)).collect();
            let met = |wall: &Vec<Flat>| theirs.iter().any(|line| meet(wall, line));

            if walls.iter().any(met) {
                past.push(far(&theirs));
            }
        }

        let host = scene
            .buildings
            .iter()
            .find(|building| Some(building.id) == piece.host);

        // A part copied with the part it stands on has that part's copy to itself.
        let own = |face: Id| {
            let mut faces = piece.copy.parts.iter().flat_map(|part| &part.faces);

            faces.any(|held| held.id == face)
        };

        for (part, wall) in piece.copy.parts.iter().zip(&walls) {
            let on = match part.standing {
                Standing::Face(face) if !own(face) => Some(part.standing),
                Standing::Face(_) | Standing::Ground | Standing::Height(_) => None,
            };
            let stood = host.into_iter().flat_map(|host| {
                let beside = host.parts.iter();

                beside
                    .filter(|stood| Some(stood.standing) == on)
                    .map(|stood| stood.corners(host))
            });

            past.extend(
                stood
                    .filter(|theirs| shared(wall, theirs))
                    .map(|theirs| far(&[theirs])),
            );
        }
    }

    past.into_iter().reduce(f64::min)
}

/// Carries everything of `copy` that stores a place `by` metres east.
fn shift(copy: &mut Building, by: f64) {
    for point in &mut copy.points {
        point.x += by;
    }

    for corner in copy
        .parts
        .iter_mut()
        .flat_map(|part| &mut part.fixed_faces)
        .flat_map(|face| &mut face.polygon)
    {
        corner[0] += by;
    }

    for item in &mut copy.items {
        if let Item::Roof { centre, .. } = item {
            centre[0] += by;
        }
    }

    if let Some(recipe) = &mut copy.recipe {
        recipe.turn(|[x, z]| [x + by, z], 0.0);
    }
}

/// Copies the roof item `id` as `copy` (ADR 31): to the first free place to its right on its
/// face, else the free place nearest the face's middle.
fn lain_copied(scene: &mut Scene, id: Id, copy: Id) -> Result<(), Refusal> {
    let building = scene.buildings.iter_mut().find_map(|building| {
        let lying = building
            .items
            .iter()
            .find_map(|item| Lying::of(item).filter(|lying| lying.id == id))?
            .owned();

        Some((building, lying))
    });

    if let Some((building, lying)) = building {
        let copied = lying::copied(building, &lying, copy)?;

        building.items.push(copied.item());
    }

    Ok(())
}
