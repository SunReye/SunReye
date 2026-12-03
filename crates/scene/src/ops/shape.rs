//! What every edit of a building's shape or topology shares (ADR 30): the recipe goes, and an
//! edit that leaves a face collapsed or crossing itself is refused.

use std::collections::{BTreeSet, VecDeque};

use crate::draft::Draft;
use crate::flat::{Flat, crosses, length, meet, parallel, run, shared, span};
use crate::modules::ModuleField;
use crate::scene::{Building, Edge, Face, Item, Part, Point, Scene, Standing};
use crate::{Code, Id, Refusal, polygon, roof};

/// The building that `has` the element `id`, to edit; refused where the scene has no such
/// element, or one of another kind.
pub fn owner(
    scene: &mut Scene,
    id: Id,
    has: impl Fn(&Building) -> bool,
) -> Result<&mut Building, Refusal> {
    let refused = Refusal::missing(scene.ids().contains(&id), id);

    scene
        .buildings
        .iter_mut()
        .find(|building| has(building))
        .ok_or(refused)
}

/// Drops the recipe of a building edited by hand: no generator tells its roof any more.
pub const fn by_hand(building: &mut Building) {
    building.recipe = None;
}

/// Ends an edit of `building`'s shape or topology: its recipe goes.
///
/// # Errors
/// A refusal where the edit leaves a face collapsed or crossing itself.
pub fn edited(building: &mut Building) -> Result<(), Refusal> {
    by_hand(building);
    unstood(building);

    building
        .parts
        .iter()
        .try_for_each(|part| sound(building, part))
}

/// Takes out the parts that stood on a face that is gone, and those on theirs: a dormer goes
/// with the face it stands on (ADR 30).
fn unstood(building: &mut Building) {
    let gone = |building: &Building| {
        let faces = || building.parts.iter().flat_map(|part| &part.faces);
        let lost = |part: &&Part| match part.standing {
            Standing::Face(face) => faces().all(|held| held.id != face),
            Standing::Ground | Standing::Height(_) => false,
        };

        building.parts.iter().find(lost).map(|part| part.id)
    };

    while let Some(part) = gone(building) {
        remove_part(building, part);
    }
}

/// Takes `point` out of `building`. Where it joins two edges they become one, and the first
/// by direction keeps its id (ADR 30); any other point takes its edges along.
pub fn remove_point(building: &mut Building, point: Id) {
    let ends = |edge: &&Edge| [edge.from, edge.to].contains(&point);
    let at: Vec<Id> = building
        .edges
        .iter()
        .filter(ends)
        .map(|edge| edge.id)
        .collect();

    if let &[one, other] = at.as_slice() {
        let first = |id| building.edge(id).is_some_and(|edge| edge.to == point);

        if first(other) && !first(one) {
            join(building, point, other, one);
        } else {
            join(building, point, one, other);
        }
    } else {
        for edge in at {
            remove_edge(building, edge);
        }
    }

    building.points.retain(|kept| kept.id != point);
}

/// Takes `edge` out of `building`, with every part whose wall line it leaves open and every
/// point it leaves without an edge. The parts' other edges stay, as lines.
pub fn remove_edge(building: &mut Building, edge: Id) {
    let lined = |part: &Part| part.wall_line.iter().any(|side| side.edge == edge);

    building.edges.retain(|kept| kept.id != edge);
    building.parts.retain(|part| !lined(part));
    loose(building);
}

/// Takes `part` out of `building`, with the edges of its wall line that no other part stands
/// on and the points they leave without an edge.
pub fn remove_part(building: &mut Building, part: Id) {
    let lined = |part: &Part, edge: Id| part.wall_line.iter().any(|side| side.edge == edge);
    let Some(at) = building.parts.iter().position(|kept| kept.id == part) else {
        return;
    };
    let gone = building.parts.remove(at);
    let parts = &building.parts;

    building
        .edges
        .retain(|edge| !lined(&gone, edge.id) || parts.iter().any(|part| lined(part, edge.id)));
    loose(building);
}

/// Drops the points no edge ends at.
pub fn loose(building: &mut Building) {
    let edges = &building.edges;
    let held = |id: Id| edges.iter().any(|edge| [edge.from, edge.to].contains(&id));

    building.points.retain(|point| held(point.id));
}

/// Drops the buildings an edit left nothing of, no point and no item to give a new place, and makes a drawing an edit cut apart one
/// drawing for each piece: the piece with its first point keeps its id (ADR 30).
pub fn tidy(draft: &mut Draft<'_>) {
    let mut buildings = std::mem::take(&mut draft.scene.buildings);

    buildings.retain(|building| !(building.points.is_empty() && building.items.is_empty()));

    let mut rests: VecDeque<_> = buildings.iter_mut().filter_map(cut).collect();

    while let Some((points, edges)) = rests.pop_front() {
        let mut rest = Building {
            id: draft.id(),
            name: None,
            points,
            edges,
            parts: Vec::new(),
            recipe: None,
            items: Vec::new(),
            fields: Vec::new(),
        };

        rests.extend(cut(&mut rest));
        buildings.push(rest);
    }

    draft.scene.buildings = buildings;
}

/// Takes out of a drawing the points and lines that no line joins to its first point.
fn cut(drawing: &mut Building) -> Option<(Vec<Point>, Vec<Edge>)> {
    let mut joined: BTreeSet<Id> = drawing
        .points
        .first()
        .map(|point| point.id)
        .into_iter()
        .collect();
    let mut before = 0;

    while joined.len() > before {
        before = joined.len();

        for edge in &drawing.edges {
            if joined.contains(&edge.from) || joined.contains(&edge.to) {
                joined.extend([edge.from, edge.to]);
            }
        }
    }

    if !drawing.parts.is_empty() || joined.len() == drawing.points.len() {
        return None;
    }

    let points = std::mem::take(&mut drawing.points).into_iter();
    let edges = std::mem::take(&mut drawing.edges).into_iter();
    let (points, far) = points.partition(|point| joined.contains(&point.id));
    let (edges, loose) = edges.partition(|edge| joined.contains(&edge.from));

    (drawing.points, drawing.edges) = (points, edges);

    Some((far, loose))
}

/// The lines that end at one of `points`: those a join there may make longer.
pub fn ending(building: &Building, points: &[Id]) -> Vec<Id> {
    let ends = |edge: &&Edge| points.contains(&edge.from) || points.contains(&edge.to);

    building
        .edges
        .iter()
        .filter(ends)
        .map(|edge| edge.id)
        .collect()
}

/// Refuses where one of `lines`, joined from two, crosses, touches or lies along another line:
/// a drawing's lines never do (ADR 35). A wall line's edges are judged by [`edited`].
///
/// # Errors
/// A refusal naming the two lines.
pub fn uncrossed(building: &Building, lines: &[Id]) -> Result<(), Refusal> {
    let walled = |id: Id| {
        let mut sides = building.parts.iter().flat_map(|part| &part.wall_line);

        sides.any(|side| side.edge == id)
    };
    let joined = building
        .edges
        .iter()
        .filter(|edge| lines.contains(&edge.id) && !walled(edge.id));
    let pairs = joined.flat_map(|line| {
        let others = building.edges.iter().filter(|other| other.id != line.id);

        others.map(move |other| (line, other))
    });
    // A line run away from `point`, one of its ends.
    let from = |edge: &Edge, point: Id| {
        let [from, to] = building.ends(edge)?;

        Some(if edge.to == point {
            [to, from]
        } else {
            [from, to]
        })
    };
    let crossed = pairs.filter(|(line, other)| {
        let mut ends = [line.from, line.to].into_iter();
        let shared = ends.find(|end| [other.from, other.to].contains(end));

        shared.map_or_else(
            || {
                let ends = building.ends(line).zip(building.ends(other));

                ends.is_some_and(|(one, two)| crosses(one, two))
            },
            // Lines that end at one point cross only by running along each other from it.
            |point| {
                let ends = from(line, point).zip(from(other, point));

                ends.is_some_and(|(one, two)| {
                    let [[ax, az], [bx, bz]] = [run(one), run(two)];

                    parallel(one, two) && ax * bx + az * bz > 0.0
                })
            },
        )
    });
    let ids = crossed
        .map(|(line, other)| vec![line.id.min(other.id), line.id.max(other.id)])
        .next();

    ids.map_or(Ok(()), |ids| {
        Err(Refusal {
            code: Code::CrossingFace,
            ids,
        })
    })
}

/// Makes the edges `kept` and `gone`, which meet at `point`, the one edge `kept`.
fn join(building: &mut Building, point: Id, kept: Id, gone: Id) {
    let areas = areas(building);
    let far = building.edge(gone).map(|edge| {
        if edge.from == point {
            edge.to
        } else {
            edge.from
        }
    });
    let Some(far) = far else {
        return;
    };
    // How far along the joined edge the gone one starts, where it runs on from the kept one:
    // edges of a wall line do, and only those carry items.
    let onward = building.edge(gone).is_some_and(|edge| edge.from == point);
    let run = building
        .edge(kept)
        .filter(|edge| onward && edge.to == point);
    let before = run
        .and_then(|edge| building.ends(edge))
        .map(|[from, to]| length(from, to));

    building.edges.retain(|edge| edge.id != gone);

    for edge in building.edges.iter_mut().filter(|edge| edge.id == kept) {
        let end = if edge.to == point {
            &mut edge.to
        } else {
            &mut edge.from
        };

        *end = far;
    }

    for item in &mut building.items {
        if let (Item::Wall { edge, offset, .. }, Some(before)) = (item, before)
            && *edge == gone
        {
            (*edge, *offset) = (kept, *offset + before);
        }
    }

    overlaid(building, kept);
    merge(building, kept, gone, &areas);
}

/// Makes the faces that rose from the joined edges `kept` and `gone` one face, the larger
/// (ADR 30); its roof items and module fields stay, and the others' lie on it.
fn merge(building: &mut Building, kept: Id, gone: Id, areas: &[(Id, f64)]) {
    let area = |face: &Face| {
        let area = areas.iter().find(|area| area.0 == face.id);

        area.map_or(0.0, |area| area.1)
    };

    let mut moved: Vec<(Id, Option<Id>)> = Vec::new();

    for part in &mut building.parts {
        part.wall_line.retain(|side| side.edge != gone);

        for face in part
            .faces
            .iter_mut()
            .filter(|face| face.base_edge == Some(gone))
        {
            face.base_edge = Some(kept);
        }

        let joined = part
            .faces
            .iter()
            .filter(|face| face.base_edge == Some(kept));
        let larger = joined
            .max_by(|a, b| area(a).total_cmp(&area(b)))
            .map(|face| face.id);
        let merged = |face: &Face| face.base_edge == Some(kept) && Some(face.id) != larger;

        let part_merged: Vec<Id> = part
            .faces
            .iter()
            .filter(|face| merged(face))
            .map(|face| face.id)
            .collect();

        if let Some(larger) = larger {
            relaid(
                &mut building.items,
                &mut building.fields,
                &part_merged,
                larger,
            );
        }

        for face in &mut part.faces {
            if let (Some(line), Some(larger)) = (&mut face.level_line, larger)
                && part_merged.contains(&line.face)
            {
                line.face = larger;
            }
        }

        part.faces.retain(|face| !merged(face));
        moved.extend(part_merged.into_iter().zip(std::iter::repeat(larger)));
    }

    restand(building, &moved);
}

/// Lays the roof items and module fields on the faces `merged` away on `larger` (ADR 30).
fn relaid(items: &mut [Item], fields: &mut [ModuleField], merged: &[Id], larger: Id) {
    for item in items {
        if let Item::Roof { face, .. } = item
            && merged.contains(face)
        {
            *face = larger;
        }
    }

    for field in fields {
        field.carrier = field.carrier.relaid(merged, larger);
    }
}

/// Stands each part that stood on a face merged away on the larger face it became.
fn restand(building: &mut Building, moved: &[(Id, Option<Id>)]) {
    for part in &mut building.parts {
        let on = moved
            .iter()
            .find(|(gone, _)| part.standing == Standing::Face(*gone));

        if let Some(&(_, Some(larger))) = on {
            part.standing = Standing::Face(larger);
        }
    }
}

/// Takes out the faces whose level line lay on a face that is gone, and those on them.
pub fn unrested(part: &mut Part) {
    loop {
        let left: Vec<Id> = part.faces.iter().map(|face| face.id).collect();
        let rests = |face: &Face| {
            let line = face.level_line.as_ref();

            line.is_none_or(|line| left.contains(&line.face))
        };

        part.faces.retain(rests);

        if part.faces.len() == left.len() {
            return;
        }
    }
}

/// Where a line already runs between the ends of the joined line `kept` they are that one
/// line: lines on top of each other are one (ADR 35). A wall line's edge is the one that stays.
fn overlaid(building: &mut Building, kept: Id) {
    let ends = building.edge(kept).map(|edge| [edge.from, edge.to]);
    let parts = &building.parts;
    let walled = |id: Id| {
        parts
            .iter()
            .flat_map(|part| &part.wall_line)
            .any(|side| side.edge == id)
    };
    let twin = |edge: &Edge| {
        ends.is_some_and(|[a, b]| [edge.from, edge.to] == [a, b] || [edge.to, edge.from] == [a, b])
    };
    let wall = building
        .edges
        .iter()
        .any(|edge| edge.id != kept && twin(edge) && walled(edge.id));

    building
        .edges
        .retain(|edge| !twin(edge) || walled(edge.id) || (edge.id == kept && !wall));
}

/// Every roof face's area.
fn areas(building: &Building) -> Vec<(Id, f64)> {
    let roofs = building.parts.iter().map(|part| roof::of(building, part));

    roofs
        .flat_map(|roof| roof.faces)
        .map(|(id, pieces)| (id, pieces.iter().map(|piece| polygon::area(piece)).sum()))
        .collect()
}

/// Refuses a part whose wall line would run round `walls` on `face` where another part of
/// `building` stands on that face: a module's place is taken once (ADR 35). Parts that only
/// touch, cheek to cheek, stand apart.
pub fn apart(building: &Building, face: Id, walls: &[Flat]) -> Result<(), Refusal> {
    let stood = building.parts.iter().filter(|part| {
        part.standing == Standing::Face(face) && shared(walls, &part.corners(building))
    });
    let ids: Vec<Id> = stood.map(|part| part.id).collect();

    if ids.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::OverlappingPart,
            ids,
        })
    }
}

/// Refuses a new building whose parts' wall lines run round `walls` where one of them would
/// touch, cross, lie in or lie round a wall line of another building: a new building touches
/// none (ADR 35). `own` are the buildings it is or becomes part of; a drawing has no wall line.
/// Named are `own`'s first, where the scene holds it, and every building in the way.
pub fn alone(scene: &Scene, own: &[Id], walls: &[Vec<Flat>]) -> Result<(), Refusal> {
    let others = scene
        .buildings
        .iter()
        .filter(|building| !own.contains(&building.id));
    let met = others.filter(|building| {
        let mut lines = building.parts.iter().map(|part| part.corners(building));

        lines.any(|line| walls.iter().any(|wall| meet(wall, &line)))
    });
    let met: Vec<Id> = met.map(|building| building.id).collect();

    if met.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::TouchingBuilding,
            ids: own.iter().take(1).copied().chain(met).collect(),
        })
    }
}

/// A building of an edit and another building whose wall lines touch, cross, lie in or lie round
/// each other: the one edited first, the one in its way second, and whether they share ground.
pub type Touch = ([Id; 2], bool);

/// Every touch of one of `buildings` with another building. A drawing has no wall line and is in
/// no building's way.
pub fn touching(scene: &Scene, buildings: &[Id]) -> Vec<Touch> {
    let walls = |building: &Building| -> Vec<Vec<Flat>> {
        let parts = building.parts.iter();

        parts.map(|part| part.corners(building)).collect()
    };
    let own = scene
        .buildings
        .iter()
        .filter(|building| buildings.contains(&building.id));

    own.flat_map(|building| {
        let lines = walls(building);
        let others = scene
            .buildings
            .iter()
            .filter(|other| other.id != building.id);

        others.filter_map(move |other| {
            let theirs = walls(other);
            let pairs = || {
                lines
                    .iter()
                    .flat_map(|line| theirs.iter().map(move |wall| (line, wall)))
            };

            pairs().any(|(line, wall)| meet(line, wall)).then(|| {
                let sharing = pairs().any(|(line, wall)| shared(line, wall));

                ([building.id, other.id], sharing)
            })
        })
    })
    .collect()
}

/// Ends an edit of where `buildings` stand: refused where it made one touch another building
/// (ADR 31) which it did not `before`, or share ground with one it only stood against (ADR 30,
/// amended 2026-12-03, #1036). Named are the buildings in the way.
pub fn untouched(scene: &Scene, buildings: &[Id], before: &[Touch]) -> Result<(), Refusal> {
    let now = touching(scene, buildings);
    let kept = |&(pair, sharing): &Touch| {
        before
            .iter()
            .any(|&(was, shared)| was == pair && (shared || !sharing))
    };
    let met: BTreeSet<Id> = now
        .iter()
        .filter(|touch| !kept(touch))
        .map(|&([_, other], _)| other)
        .collect();

    if met.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::TouchingBuilding,
            ids: met.into_iter().collect(),
        })
    }
}

/// Every pair of parts of one of `buildings` that stand on one roof face and share ground
/// there, in the parts' order. Cheek to cheek they share none.
pub fn overlapping(scene: &Scene, buildings: &[Id]) -> Vec<[Id; 2]> {
    let own = scene
        .buildings
        .iter()
        .filter(|building| buildings.contains(&building.id));

    own.flat_map(|building| {
        let stood = building.parts.iter().enumerate().filter_map(|(nth, part)| {
            let Standing::Face(face) = part.standing else {
                return None;
            };

            Some((nth, face, part.id, part.corners(building)))
        });
        let stood: Vec<_> = stood.collect();
        let pairs = stood.iter().flat_map(|one| {
            let later = stood.iter().filter(|other| other.0 > one.0);

            later.map(move |other| (one, other))
        });

        pairs
            .filter(|(one, other)| one.1 == other.1 && shared(&one.3, &other.3))
            .map(|(one, other)| [one.2, other.2])
            .collect::<Vec<_>>()
    })
    .collect()
}

/// Ends a Move or a Rotate in `buildings`: refused where it laid a part onto another standing on
/// its face (ADR 31), which it did not share ground with `before`. Named are the parts.
pub fn unlapped(scene: &Scene, buildings: &[Id], before: &[[Id; 2]]) -> Result<(), Refusal> {
    let now = overlapping(scene, buildings);
    let laid: BTreeSet<Id> = now
        .iter()
        .filter(|pair| !before.contains(pair))
        .flatten()
        .copied()
        .collect();

    if laid.is_empty() {
        Ok(())
    } else {
        Err(Refusal {
            code: Code::OverlappingPart,
            ids: laid.into_iter().collect(),
        })
    }
}

type Side = (Id, [Flat; 2]);

/// Refuses a part whose wall line no longer bounds faces: only that is no shape (ADR 30).
fn sound(building: &Building, part: &Part) -> Result<(), Refusal> {
    let sides = part.sides(building);
    // The faces rising from `edges`, and every face the wall line bounds.
    let rising = |edges: &[Id]| -> Vec<Id> {
        let based = |face: &&Face| face.base_edge.is_some_and(|edge| edges.contains(&edge));

        part.faces
            .iter()
            .filter(based)
            .map(|face| face.id)
            .collect()
    };
    let all = || part.faces.iter().map(|face| face.id).collect();
    let refused = |code, ids: Vec<Id>| Err(Refusal { code, ids });

    if sides.len() < 3 {
        return refused(Code::CollapsingFace, all());
    }

    if let Some(&(edge, _)) = sides
        .iter()
        .find(|&&(_, [from, to])| length(from, to) <= 0.0)
    {
        // The wall under the edge, and the face rising from it.
        return refused(Code::CollapsingFace, [vec![edge], rising(&[edge])].concat());
    }

    if let Some(edges) = crossing(&sides) {
        let rising = rising(&edges);

        return refused(
            Code::CrossingFace,
            if rising.is_empty() { all() } else { rising },
        );
    }

    // Counter-clockwise seen from above encloses a negative area.
    if sides
        .iter()
        .map(|&(_, [from, to])| span(from, to))
        .sum::<f64>()
        >= 0.0
    {
        return refused(Code::CollapsingFace, all());
    }

    Ok(())
}

/// The first two sides of a wall line that cross, touch or fold back onto each other.
fn crossing(sides: &[Side]) -> Option<[Id; 2]> {
    let pairs = sides.iter().enumerate().flat_map(|(nth, one)| {
        let later = sides.iter().enumerate().skip(nth + 1);

        later.map(move |(other, side)| (other - nth, one, side))
    });

    pairs
        .filter(|&(apart, one, other)| {
            // Neighbours share a corner, and only cross by running back along each other.
            if apart == 1 || apart + 1 == sides.len() {
                let [[ax, az], [bx, bz]] = [run(one.1), run(other.1)];

                parallel(one.1, other.1) && ax * bx + az * bz < 0.0
            } else {
                crosses(one.1, other.1)
            }
        })
        .map(|(_, one, other)| [one.0, other.0])
        .next()
}
