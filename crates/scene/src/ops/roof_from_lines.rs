use std::collections::{BTreeMap, BTreeSet};

use serde::Deserialize;

use super::loops::{self, Loops, place};
use super::{fixed, shape};
use crate::draft::Draft;
use crate::flat::{Flat, NEAR, cross, outward, widened};
use crate::roof;
use crate::scene::{
    Building, EAVE_OVERHANG, Edge, Face, LevelLine, Part, Scene, Standing, VERGE_OVERHANG, WallEdge,
};
use crate::{Code, Id, Refusal};

/// Turns a drawing into a roofed building (ADR 35, *Tracing*).
///
/// Every closed loop of the named lines is a roof face, the lines round them all are the roof
/// outline, and the walls stand set in from it by each edge's overhang. The lines inside are
/// input only: they solve the faces' pitches and go.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RoofFromLines {
    /// Lines of one drawing.
    pub edges: Vec<Id>,
    /// The outline's lines that are eaves: each is the base edge of the face it bounds. None
    /// for a level roof.
    #[serde(default)]
    pub eaves: Vec<Id>,
    /// The outline's lines that are steps: another part of the building stands, or will, on the
    /// other side, so the roof does not reach past the wall there.
    #[serde(default)]
    pub steps: Vec<Id>,
    /// The walls' top above what the part stands on.
    pub eave_height: f64,
    /// The roof's highest point over the wall line; a level roof has none.
    #[serde(default)]
    pub top: Option<f64>,
    /// What the part stands on: the ground without one. On a face the part is its
    /// building's, and what is left of the drawing goes with it.
    #[serde(default)]
    pub standing: Standing,
}

/// The halvings tried before a part is taken to have no room for walls at all.
const HALVINGS: i32 = 30;

impl RoofFromLines {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let refused = |code| Refusal {
            code,
            ids: self.edges.clone(),
        };
        let named = [self.edges.as_slice(), &self.eaves, &self.steps].concat();

        fixed::unedited(draft.scene, &named)?;

        let rise = self.rise()?;
        let index = self.drawing(draft.scene)?;
        let drawing = draft.scene.buildings.get(index).cloned();
        let drawing = drawing.ok_or_else(|| refused(Code::UnknownId))?;
        let traced = loops::of(&drawing, &self.edges).ok_or_else(|| refused(Code::NoOutline))?;
        let bases = self.bases(&traced)?;
        let (corners, overhangs, halvings) = self
            .set_in(&drawing, &traced)
            .ok_or_else(|| refused(Code::CollapsingFace))?;
        let building = walled(&drawing, &traced, &corners);
        let mut part = Part {
            id: draft.id(),
            standing: self.standing,
            wall_line: traced
                .outline
                .iter()
                .zip(overhangs)
                .map(wall_edge)
                .collect(),
            eave_height: self.eave_height,
            faces: Vec::new(),
            fixed_faces: Vec::new(),
        };
        let lines = Lines {
            drawing: &drawing,
            building: &building,
            shared: shared(&drawing, &traced),
            rises: self.rises(&drawing, &building, &traced, &bases)?,
        };
        part.faces = self.faces(&lines, &traced, draft);

        // Every face's rise grows with the same factor until the roof reaches its top.
        let reached = roof::of(&building, &part).ridge_height - self.eave_height;

        if !raised(&mut part.faces, rise, reached) {
            return Err(refused(Code::CollapsingFace));
        }

        if halvings > 0 {
            draft.warn(Code::OverhangShrunk, vec![part.id]);
        }

        let host = self.host(draft.scene, drawing.id, &corners)?;
        let settled = self.settled(&drawing, (building, part), &traced, draft);

        if let Some(drawn) = draft.scene.buildings.get_mut(index) {
            *drawn = settled;
        }

        housed(draft.scene, index, host);

        Ok(())
    }

    /// The loops' faces as stored, each rising as the lines tell before the top scales them.
    fn faces(&self, lines: &Lines<'_>, traced: &Loops, draft: &mut Draft<'_>) -> Vec<Face> {
        let slopes = lines.slopes();
        let mut made: BTreeMap<usize, Id> = BTreeMap::new();
        let mut faces = Vec::new();

        for nth in lines.ordered(traced) {
            let (id, pitch) = (
                draft.id(),
                slopes
                    .get(nth)
                    .map_or(0.0, |slope| slope.atan().to_degrees()),
            );
            let face = Face {
                id,
                pitch: 0.0,
                base_edge: None,
                height: None,
                level_line: None,
            };

            made.insert(nth, id);
            faces.push(match lines.rises.get(nth) {
                Some(&Rises::Base(edge)) => Face {
                    pitch,
                    base_edge: Some(edge),
                    ..face
                },
                Some(&Rises::On(below, inset)) => Face {
                    pitch,
                    level_line: made.get(&below).map(|&face| LevelLine { face, inset }),
                    ..face
                },
                Some(Rises::Level) | None => Face {
                    height: Some(self.eave_height),
                    ..face
                },
            });
        }

        faces
    }

    /// The place in the scene of the building whose face the part stands on, its wall line
    /// round `walls`: refused where another part stands there on that face, or where the
    /// walls would touch a building other than that one and the drawing's own.
    fn host(&self, scene: &Scene, drawing: Id, walls: &[Flat]) -> Result<Option<usize>, Refusal> {
        let Standing::Face(face) = self.standing else {
            shape::alone(scene, &[drawing], &[walls.to_vec()])?;

            return Ok(None);
        };
        let holds = |building: &Building| {
            let mut faces = building.parts.iter().flat_map(|part| &part.faces);

            faces.any(|held| held.id == face)
        };
        let code = if scene.ids().contains(&face) {
            Code::WrongKind
        } else {
            Code::UnknownId
        };
        let host = scene.buildings.iter().position(holds);
        let building = host.and_then(|host| scene.buildings.get(host));

        if let Some(building) = building {
            shape::apart(building, face, walls)?;
            shape::alone(scene, &[drawing, building.id], &[walls.to_vec()])?;
        }

        host.map(Some).ok_or_else(|| Refusal {
            code,
            ids: vec![face],
        })
    }

    /// How far the roof rises above its eaves; nothing for a level roof.
    fn rise(&self) -> Result<f64, Refusal> {
        let rise = self.top.unwrap_or(self.eave_height) - self.eave_height;
        let level = self.eaves.is_empty();

        // A part on a face may have its eaves on it, as a Zwerchhaus.
        let on = matches!(self.standing, Standing::Face(_)) && self.eave_height >= 0.0;
        let height = !matches!(self.standing, Standing::Height(height) if !height.is_finite());

        if self.eave_height.is_finite()
            && height
            && (self.eave_height > 0.0 || on)
            && (level || rise > 0.0)
        {
            Ok(rise)
        } else {
            Err(Refusal::of(Code::InvalidNumber))
        }
    }

    /// The place in the scene of the drawing whose lines are named.
    fn drawing(&self, scene: &Scene) -> Result<usize, Refusal> {
        let all = scene.ids();
        let named = || {
            self.edges
                .iter()
                .chain(&self.eaves)
                .chain(&self.steps)
                .copied()
        };
        let home = |id: Id| {
            // A line: an edge no part's walls stand on.
            let drawn = |building: &Building| building.edge(id).is_some() && free(building, id);

            scene.buildings.iter().position(drawn)
        };
        let first = self.edges.first().and_then(|&id| home(id));
        let refuse = |code, ids: Vec<Id>| {
            if ids.is_empty() {
                Ok(())
            } else {
                Err(Refusal { code, ids })
            }
        };

        refuse(
            Code::UnknownId,
            named().filter(|id| !all.contains(id)).collect(),
        )?;
        refuse(
            Code::WrongKind,
            named()
                .filter(|&id| home(id) != first || first.is_none())
                .collect(),
        )?;

        first.ok_or(Refusal::of(Code::NoOutline))
    }

    /// The eaves as sides of the outline: a piece of a straight run is its side.
    fn eaves(&self, traced: &Loops) -> Vec<Id> {
        self.eaves.iter().map(|eave| traced.side(*eave)).collect()
    }

    /// The building with the new part: `walls` are the part's points and edges, which were the
    /// drawing's. A line with another loop of lines beyond it stays a line for that loop's
    /// part, as does every line not named; where a line or a point stays, the part's is new.
    fn settled(
        &self,
        drawing: &Building,
        (mut walls, mut part): (Building, Part),
        traced: &Loops,
        draft: &mut Draft<'_>,
    ) -> Building {
        let lines = drawing.edges.iter().map(|edge| edge.id);
        let lines: Vec<Id> = lines.filter(|&id| free(drawing, id)).collect();
        let loops = loops::bounded(drawing, &lines);
        let sided = |id: &Id| traced.outline.iter().any(|side| side.0 == traced.side(*id));
        let stays = |id: &Id| {
            let beyond = loops.iter().filter(|round| round.contains(id)).count() > 1;

            !self.edges.contains(id) || (sided(id) && beyond)
        };
        let mut building = drawing.clone();

        building.edges.retain(|edge| stays(&edge.id));

        let ends = |edge: &Edge| [edge.from, edge.to];
        let kept: BTreeSet<Id> = building.edges.iter().flat_map(ends).collect();
        let mut renamed: BTreeMap<Id, Id> = BTreeMap::new();

        for id in walls
            .edges
            .iter()
            .map(|edge| edge.id)
            .filter(|id| stays(id))
        {
            renamed.insert(id, draft.id());
        }

        for id in walls
            .points
            .iter()
            .map(|point| point.id)
            .filter(|id| kept.contains(id))
        {
            renamed.insert(id, draft.id());
        }

        let name = |id: Id| renamed.get(&id).copied().unwrap_or(id);

        for point in &mut walls.points {
            point.id = name(point.id);
        }

        for edge in &mut walls.edges {
            (edge.id, edge.from, edge.to) = (name(edge.id), name(edge.from), name(edge.to));
        }

        for side in &mut part.wall_line {
            side.edge = name(side.edge);
        }

        for face in &mut part.faces {
            face.base_edge = face.base_edge.map(name);
        }

        // A point the walls took goes from where it was drawn; one no line ends at any more goes.
        let walled: BTreeSet<Id> = walls.points.iter().map(|point| point.id).collect();

        building
            .points
            .retain(|point| kept.contains(&point.id) && !walled.contains(&point.id));
        building.points.extend(walls.points);
        building.edges.extend(walls.edges);
        building.parts.push(part);

        building
    }

    /// Each loop's base edge: the first of the eaves that bounds it. A level roof is one loop
    /// without any.
    fn bases(&self, traced: &Loops) -> Result<Vec<Option<Id>>, Refusal> {
        let eaves = self.eaves(traced);
        let outline = |id: &Id| traced.outline.iter().any(|side| side.0 == traced.side(*id));
        let named = self.eaves.iter().chain(&self.steps);
        let inside: Vec<Id> = named.filter(|id| !outline(id)).copied().collect();

        if !inside.is_empty() {
            return Err(Refusal {
                code: Code::WrongKind,
                ids: inside,
            });
        }

        let base = |round: &Vec<Id>| eaves.iter().find(|eave| round.contains(eave)).copied();

        Ok(traced.rounds.iter().map(base).collect())
    }

    /// How each loop's face rises: from its base edge; else from a line it shares with a face
    /// already told, where that line runs level on it, further in than its own; a level roof
    /// is one loop without any. A loop none of these tells has no base edge.
    fn rises(
        &self,
        drawing: &Building,
        building: &Building,
        traced: &Loops,
        bases: &[Option<Id>],
    ) -> Result<Vec<Rises>, Refusal> {
        if self.eaves.is_empty() && bases.len() == 1 {
            return Ok(vec![Rises::Level]);
        }

        let mut lines = Lines {
            drawing,
            building,
            shared: shared(drawing, traced),
            rises: bases
                .iter()
                .map(|base| base.map_or(Rises::Level, Rises::Base))
                .collect(),
        };
        let mut told: Vec<bool> = bases.iter().map(Option::is_some).collect();

        loop {
            // Only on faces told before this round: two faces that share a ridge lie on the
            // faces below them, never on each other.
            let found: Vec<(usize, Rises)> = (0..told.len())
                .filter(|&nth| told.get(nth) == Some(&false))
                .filter_map(|nth| Some((nth, lines.resting(nth, &told)?)))
                .collect();

            if found.is_empty() {
                break;
            }

            for (nth, rises) in found {
                lines.tell(&mut told, nth, rises);
            }
        }

        let open = traced.rounds.iter().zip(&told).filter(|(_, told)| !**told);
        let open: BTreeSet<Id> = open.flat_map(|(round, _)| round).copied().collect();

        if open.is_empty() {
            Ok(lines.rises)
        } else {
            Err(Refusal {
                code: Code::NoBaseEdge,
                ids: open.into_iter().collect(),
            })
        }
    }

    /// The wall line's corners, set in from the traced outline by each edge's overhang; the
    /// overhangs; and how often they were halved to leave the walls room (ADR 30, *Tracing*).
    fn set_in(&self, drawing: &Building, traced: &Loops) -> Option<(Vec<Flat>, Vec<f64>, i32)> {
        let corners: Option<Vec<Flat>> = traced
            .outline
            .iter()
            .map(|&(_, from)| place(drawing, from))
            .collect();
        let sides = round(&corners?);
        let eaves = self.eaves(traced);
        let steps: Vec<Id> = self.steps.iter().map(|step| traced.side(*step)).collect();
        let overhang = |&(edge, _): &(Id, Id)| {
            if steps.contains(&edge) {
                0.0
            } else if eaves.contains(&edge) {
                EAVE_OVERHANG
            } else {
                VERGE_OVERHANG
            }
        };

        (0..=HALVINGS).find_map(|halvings| {
            let share = 0.5_f64.powi(halvings);
            let overhangs: Vec<f64> = traced
                .outline
                .iter()
                .map(|side| overhang(side) * share)
                .collect();
            let inward: Vec<f64> = overhangs.iter().map(|overhang| -overhang).collect();
            let corners = widened(&sides, &inward);

            fits(&sides, &round(&corners)).then_some((corners, overhangs, halvings))
        })
    }
}

/// Scales every sloped face's rise so that a roof that `reached` this high rises by `rise`;
/// false where a pitch leaves 0° to 90°.
fn raised(faces: &mut [Face], rise: f64, reached: f64) -> bool {
    faces
        .iter_mut()
        .filter(|face| face.height.is_none())
        .all(|face| {
            let slope = face.pitch.to_radians().tan() * rise / reached;

            face.pitch = slope.atan().to_degrees();

            face.pitch > 0.0 && face.pitch < 90.0
        })
}

/// Makes the building at `drawn`, a part traced to stand on a face of the one at `host`, that
/// building's: its points, edges, parts and items go there, and it is gone. The host's recipe
/// goes too: a part more is no roof it makes.
fn housed(scene: &mut Scene, drawn: usize, host: Option<usize>) {
    let Some(host) = host.filter(|&host| host != drawn && drawn < scene.buildings.len()) else {
        return;
    };

    let traced = scene.buildings.remove(drawn);
    let host = if host > drawn { host - 1 } else { host };

    if let Some(host) = scene.buildings.get_mut(host) {
        host.points.extend(traced.points);
        host.edges.extend(traced.edges);
        host.parts.extend(traced.parts);
        host.items.extend(traced.items);
        host.recipe = None;
    }
}

const fn wall_edge((&(edge, _), overhang): (&(Id, Id), f64)) -> WallEdge {
    WallEdge { edge, overhang }
}

/// Whether the edge `id` of `building` is a line: no part's wall stands on it.
fn free(building: &Building, id: Id) -> bool {
    let mut walls = building.parts.iter().flat_map(|part| &part.wall_line);

    walls.all(|side| side.edge != id)
}

/// The sides of an outline given by its corners.
fn round(corners: &[Flat]) -> Vec<[Flat; 2]> {
    let next = corners.iter().cycle().skip(1);

    corners
        .iter()
        .zip(next)
        .map(|(&from, &to)| [from, to])
        .collect()
}

/// Whether a wall line set in from `outline` still stands: each side runs as its outline's
/// does, and no two cross.
fn fits(outline: &[[Flat; 2]], walls: &[[Flat; 2]]) -> bool {
    let run = |[from, to]: [Flat; 2]| [to[0] - from[0], to[1] - from[1]];
    let along = outline.iter().zip(walls).all(|(&outline, &wall)| {
        let ([x, z], [wall_x, wall_z]) = (run(outline), run(wall));

        x * wall_x + z * wall_z > 0.0
    });
    let crossing = |&[a, b]: &[Flat; 2], &[c, d]: &[Flat; 2]| {
        cross(a, b, c) * cross(a, b, d) < 0.0 && cross(c, d, a) * cross(c, d, b) < 0.0
    };
    let crossed = walls.iter().enumerate().any(|(nth, wall)| {
        walls
            .iter()
            .skip(nth + 1)
            .any(|other| crossing(wall, other))
    });

    along && !crossed
}

/// The drawing as a building of its outline alone: its points on the wall line's `corners`,
/// its edges running counter-clockwise seen from above. Every other point and line goes.
fn walled(drawing: &Building, traced: &Loops, corners: &[Flat]) -> Building {
    let ends = traced.outline.iter().cycle().skip(1);
    let runs: BTreeMap<Id, (Id, Id)> = traced
        .outline
        .iter()
        .zip(ends)
        .map(|(&(edge, from), &(_, to))| (edge, (from, to)))
        .collect();
    let places: BTreeMap<Id, Flat> = traced
        .outline
        .iter()
        .zip(corners)
        .map(|(&(_, from), &corner)| (from, corner))
        .collect();
    let mut building = drawing.clone();

    building.parts.clear();
    building.points.retain_mut(|point| {
        let place = places.get(&point.id);

        if let Some(&[x, z]) = place {
            point.x = x;
            point.z = z;
        }

        place.is_some()
    });
    building.edges = drawing
        .edges
        .iter()
        .filter_map(|edge| {
            let &(from, to) = runs.get(&edge.id)?;

            Some(Edge {
                id: edge.id,
                from,
                to,
            })
        })
        .collect();

    building
}

/// A line inside the outline and the two loops it parts.
type Shared = (Edge, usize, usize);

fn shared(drawing: &Building, traced: &Loops) -> Vec<Shared> {
    let beside = |edge: &Edge| {
        let has = |round: &&Vec<Id>| round.contains(&edge.id);
        let mut beside = traced
            .rounds
            .iter()
            .enumerate()
            .filter(|(_, round)| has(round));

        Some((edge.clone(), beside.next()?.0, beside.next()?.0))
    };

    drawing.edges.iter().filter_map(beside).collect()
}

/// How a loop's face rises.
#[derive(Clone, Copy)]
enum Rises {
    /// Level, at the eave height.
    Level,
    /// From its base edge.
    Base(Id),
    /// From the level line this far in on the face of the loop of this place.
    On(usize, f64),
}

/// The traced loops as faces being told.
struct Lines<'a> {
    drawing: &'a Building,
    /// The drawing's outline as walls: a point of the outline is where its wall now stands.
    building: &'a Building,
    shared: Vec<Shared>,
    rises: Vec<Rises>,
}

impl Lines<'_> {
    /// Takes loop `nth`'s face to rise as `rises`.
    fn tell(&mut self, told: &mut [bool], nth: usize, rises: Rises) {
        if let Some((rise, told)) = self.rises.get_mut(nth).zip(told.get_mut(nth)) {
            (*rise, *told) = (rises, true);
        }
    }

    /// How far in from the line loop `nth`'s face rises from the point `id` lies.
    fn depth(&self, nth: usize, id: Id) -> Option<f64> {
        let at = |id: Id| place(self.building, id).or_else(|| place(self.drawing, id));
        let mut depth = 0.0;
        let mut nth = nth;

        // Down the faces it lies on, to the one with a base edge.
        for _ in 0..=self.rises.len() {
            match *self.rises.get(nth)? {
                Rises::Level => return None,
                Rises::On(below, inset) => {
                    depth -= inset;
                    nth = below;
                }
                Rises::Base(edge) => {
                    let base = self.building.edge(edge)?;
                    let ([from, to], [x, z]) = (self.building.ends(base)?, at(id)?);
                    let [out_x, out_z] = outward(from, to);

                    return Some(depth - ((x - from[0]) * out_x + (z - from[1]) * out_z));
                }
            }
        }

        None
    }

    /// The face loop `nth` lies on, where it has no base edge: one told before, with which it
    /// shares a line that runs level on it and further in than its own.
    fn resting(&self, nth: usize, told: &[bool]) -> Option<Rises> {
        self.shared.iter().find_map(|(line, one, other)| {
            let below = match (*one == nth, *other == nth) {
                (true, false) => *other,
                (false, true) => *one,
                (true, true) | (false, false) => return None,
            };
            let (from, to) = (self.depth(below, line.from)?, self.depth(below, line.to)?);
            let level = (from - to).abs() <= NEAR * from.abs().max(1.0);

            (told.get(below) == Some(&true) && level && from > 0.0)
                .then_some(Rises::On(below, from))
        })
    }

    /// How high over the eaves the line loop `nth`'s face rises from lies; nothing while a
    /// face below it has no slope yet.
    fn floor(&self, nth: usize, slopes: &[Option<f64>]) -> Option<f64> {
        let mut floor = 0.0;
        let mut nth = nth;

        for _ in 0..=self.rises.len() {
            match *self.rises.get(nth)? {
                Rises::Level => return None,
                Rises::Base(_) => return Some(floor),
                Rises::On(below, inset) => {
                    floor += slopes.get(below).copied()?? * inset;
                    nth = below;
                }
            }
        }

        None
    }

    /// Each loop's rise per metre in from its line, as a share of the first's: a line two loops
    /// share lies where their planes meet, so its end tells one's rise from the other's. A face
    /// no line tells rises as the first does, or as the face it lies on.
    fn slopes(&self) -> Vec<f64> {
        let mut slopes: Vec<Option<f64>> = vec![None; self.rises.len()];

        for root in self.order() {
            let alike = match self.rises.get(root) {
                Some(&Rises::On(below, _)) => slopes.get(below).copied().flatten(),
                Some(Rises::Base(_) | Rises::Level) | None => None,
            };

            if let Some(slope @ None) = slopes.get_mut(root) {
                *slope = Some(alike.unwrap_or(1.0));
            }

            while let Some((nth, slope)) =
                self.shared.iter().find_map(|line| self.told(line, &slopes))
            {
                slopes
                    .get_mut(nth)
                    .into_iter()
                    .for_each(|told| *told = Some(slope));
            }
        }

        slopes
            .into_iter()
            .map(|slope| slope.unwrap_or(1.0))
            .collect()
    }

    /// The loops with those a face lies on before it.
    fn order(&self) -> Vec<usize> {
        let below = |nth: usize| {
            let mut steps = 0;
            let mut nth = nth;

            while let Some(&Rises::On(under, _)) = self.rises.get(nth)
                && steps <= self.rises.len()
            {
                steps += 1;
                nth = under;
            }

            steps
        };
        let mut order: Vec<usize> = (0..self.rises.len()).collect();

        order.sort_by_key(|&nth| below(nth));

        order
    }

    /// The loops as their faces are stored: by their base edges along the wall line, then
    /// those on other faces, each after the face it lies on.
    fn ordered(&self, traced: &Loops) -> Vec<usize> {
        let along = |nth: &usize| match self.rises.get(*nth) {
            Some(&Rises::Base(edge)) => traced.outline.iter().position(|side| side.0 == edge),
            Some(Rises::On(..) | Rises::Level) | None => None,
        };
        let mut order = self.order();

        order.sort_by_key(|nth| {
            (
                matches!(self.rises.get(*nth), Some(Rises::On(..))),
                along(nth),
            )
        });

        order
    }

    /// The slope a shared line tells: of the loop on one side that has none yet, from the
    /// other's, at the line's end that lies deeper in both.
    fn told(&self, (line, one, other): &Shared, slopes: &[Option<f64>]) -> Option<(usize, f64)> {
        let slope = |nth: usize| slopes.get(nth).copied().flatten();
        let (known, asked) = match (slope(*one), slope(*other)) {
            (Some(_), None) => (*one, *other),
            (None, Some(_)) => (*other, *one),
            (Some(_), Some(_)) | (None, None) => return None,
        };
        let ends = [line.from, line.to].into_iter();
        let depths =
            ends.filter_map(|end| Some((self.depth(known, end)?, self.depth(asked, end)?)));
        let (run, asked_run) = depths.max_by(|a, b| a.0.min(a.1).total_cmp(&b.0.min(b.1)))?;
        let height = self.floor(known, slopes)? + slope(known)? * run;
        let told = (height - self.floor(asked, slopes)?) / asked_run;

        (run > 0.0 && asked_run > 0.0 && told > 0.0).then_some((asked, told))
    }
}
