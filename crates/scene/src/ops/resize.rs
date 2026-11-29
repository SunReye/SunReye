use serde::Deserialize;

use super::regenerate::rebuilt;
use super::rotate::about;
use super::{fixed, shape};
use crate::draft::Draft;
use crate::flat::{ALIGNED, Flat};
use crate::ground::{self, Size};
use crate::items::lying::{self, Change as Lying};
use crate::items::{self, Change};
use crate::scene::{Building, Edge, Point, Recipe, Standing};
use crate::{Code, Id, Refusal, SetPitch};

/// Sizes the building `id` by one of its handles (ADR 31). A building with a recipe is made
/// again from it with the new size; one without stretches.
///
/// Or sizes the item `id` by one of its kind's (ADR 35): typed, a size that breaks its rule is
/// refused; dragged, it is kept on its wall. Or sizes what stands on the ground, its corner or
/// centre kept; a size that breaks its rule is refused, dragged or not.
#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "handle", rename_all = "camelCase", deny_unknown_fields)]
pub enum Resize {
    /// A wall-line edge, moved square to itself.
    Edge {
        id: Id,
        edge: Id,
        /// Metres outward; inward under zero.
        value: f64,
    },
    /// A wall-line corner, moved with the two edges that meet in it.
    Corner {
        id: Id,
        /// A point.
        corner: Id,
        /// How far it goes along x and z.
        value: Flat,
    },
    /// A face's pitch: the edit a typed pitch makes.
    Pitch {
        id: Id,
        face: Id,
        /// Degrees.
        value: f64,
    },
    /// A part's eave height: its faces keep their pitch, and its ridges go with it.
    EaveHeight {
        id: Id,
        part: Id,
        /// Metres above what the part stands on.
        value: f64,
    },
    /// An opening's width: its far side goes, its near end stays. A box's along its x. A roof
    /// chimney's or window's: its right side goes, its left stays.
    Width { id: Id, value: f64 },
    /// An opening's height: its upper side goes. An obstacle's. A roof chimney's: its top goes.
    Height { id: Id, value: f64 },
    /// A box's or a hedge's, along its z; a balcony's, out from its wall. A roof chimney's: its
    /// upper side goes up the slope, its lower stays.
    Depth { id: Id, value: f64 },
    /// A cylinder's, or a tree's crown's.
    Radius { id: Id, value: f64 },
    /// A hedge's, along its x. A roof window's, up the roof: its upper side goes, its lower
    /// stays.
    Length { id: Id, value: f64 },
    /// An opening's sill: it goes up or down its wall as it is.
    Sill { id: Id, value: f64 },
    /// A balcony's railing height above its floor.
    Railing { id: Id, value: f64 },
    /// A balcony's floor height: it goes up or down its wall as it is.
    Floor { id: Id, value: f64 },
}

/// Sizes the item `id` of a kind, or what stands on the ground: by `size` where it has one.
fn item(draft: &mut Draft<'_>, id: Id, change: Change, size: Option<Size>) -> Result<(), Refusal> {
    let keeping = draft.keeping();

    match size {
        Some(size) if ground::holds(draft.scene, id) => ground::sized(draft.scene, id, size),
        Some(_) | None => items::sized(draft.scene, id, change, keeping),
    }
}

/// Sizes what stands on the ground: a handle no item of a wall takes.
fn lying(draft: &mut Draft<'_>, id: Id, size: Size) -> Result<(), Refusal> {
    if ground::holds(draft.scene, id) {
        return ground::sized(draft.scene, id, size);
    }

    let code = if draft.scene.ids().contains(&id) {
        Code::WrongKind
    } else {
        Code::UnknownId
    };

    Err(Refusal {
        code,
        ids: vec![id],
    })
}

/// A wall-line edge that moves square to itself.
struct Pull {
    edge: Id,
    /// Where it starts.
    from: Flat,
    /// The level direction out of the building, one long.
    outward: Flat,
    amount: f64,
}

impl Resize {
    /// Sizes an item or what stands on the ground by its handle; none for a building's handle.
    fn item(&self, draft: &mut Draft<'_>) -> Option<Result<(), Refusal>> {
        if let Some(lain) = self.lain(draft) {
            return Some(lain);
        }

        Some(match *self {
            Self::Width { id, value } => {
                item(draft, id, Change::Width(value), Some(Size::Width(value)))
            }
            Self::Height { id, value } => {
                item(draft, id, Change::Height(value), Some(Size::Height(value)))
            }
            Self::Sill { id, value } => item(draft, id, Change::Sill(value), None),
            Self::Depth { id, value } => {
                item(draft, id, Change::Depth(value), Some(Size::Depth(value)))
            }
            Self::Railing { id, value } => item(draft, id, Change::Railing(value), None),
            Self::Floor { id, value } => item(draft, id, Change::Floor(value), None),
            Self::Radius { id, value } => lying(draft, id, Size::Radius(value)),
            Self::Length { id, value } => lying(draft, id, Size::Length(value)),
            Self::Edge { .. }
            | Self::Corner { .. }
            | Self::Pitch { .. }
            | Self::EaveHeight { .. } => {
                return None;
            }
        })
    }

    /// Sizes a roof item by its handle (ADR 35): typed, a size that breaks its rule is refused;
    /// dragged, it is kept on its face. None for a handle or an id that is no roof item's.
    fn lain(&self, draft: &mut Draft<'_>) -> Option<Result<(), Refusal>> {
        let (id, change) = match *self {
            Self::Width { id, value } => (id, Lying::Width(value)),
            Self::Height { id, value } => (id, Lying::Height(value)),
            Self::Depth { id, value } => (id, Lying::Depth(value)),
            Self::Length { id, value } => (id, Lying::Length(value)),
            Self::Edge { .. }
            | Self::Corner { .. }
            | Self::Pitch { .. }
            | Self::EaveHeight { .. }
            | Self::Sill { .. }
            | Self::Railing { .. }
            | Self::Floor { .. }
            | Self::Radius { .. } => return None,
        };

        if !lying::holds(draft.scene, id) {
            return None;
        }

        let keeping = draft.keeping();

        Some(lying::change(draft.scene, id, change, keeping))
    }

    /// A building's handle: the building and what it holds; none for an item's.
    const fn held(&self) -> Option<(Id, Id)> {
        match *self {
            Self::Edge { id, edge, .. } => Some((id, edge)),
            Self::Corner { id, corner, .. } => Some((id, corner)),
            Self::Pitch { id, face, .. } => Some((id, face)),
            Self::EaveHeight { id, part, .. } => Some((id, part)),
            Self::Width { .. }
            | Self::Height { .. }
            | Self::Sill { .. }
            | Self::Depth { .. }
            | Self::Railing { .. }
            | Self::Floor { .. }
            | Self::Radius { .. }
            | Self::Length { .. } => None,
        }
    }

    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let Some((id, handle)) = self.held() else {
            return self.item(draft).unwrap_or(Ok(()));
        };

        self.building(draft, id, handle)
    }

    /// Sizes the building `id` by `handle`, one of its edges, corners, faces or parts.
    fn building(&self, draft: &mut Draft<'_>, id: Id, handle: Id) -> Result<(), Refusal> {
        let scene = &draft.scene;
        let missing = |id| Refusal {
            code: if scene.ids().contains(&id) {
                Code::WrongKind
            } else {
                Code::UnknownId
            },
            ids: vec![id],
        };
        let found = scene.buildings.iter().find(|building| building.id == id);
        // Its own copy: making it again takes ids from the draft.
        let building = found.cloned().ok_or_else(|| missing(id))?;
        let (pulls, held) = self.pulls(&building)?.ok_or_else(|| missing(handle))?;

        let resized = match *self {
            Self::Width { .. }
            | Self::Height { .. }
            | Self::Sill { .. }
            | Self::Depth { .. }
            | Self::Railing { .. }
            | Self::Floor { .. }
            | Self::Radius { .. }
            | Self::Length { .. } => return Ok(()),
            Self::Pitch { face, value, .. } => return SetPitch { face, pitch: value }.run(draft),
            Self::EaveHeight { part, value, .. } => raised(building, part, value, draft)?,
            Self::Edge { .. } | Self::Corner { .. } => {
                // Made again or stretched, the building would lose or leave behind a fixed face.
                fixed::unedited(draft.scene, &[id])?;

                if !pulls.iter().all(|pull| pull.amount.is_finite()) {
                    return Err(Refusal::of(Code::InvalidNumber));
                }

                resized(building, &pulls, held, draft)?.ok_or_else(|| Refusal {
                    code: Code::CollapsingFace,
                    ids: vec![handle],
                })?
            }
        };
        let touching = shape::touching(draft.scene, &[id]);

        for building in &mut draft.scene.buildings {
            if building.id == id {
                building.clone_from(&resized);
            }
        }

        shape::untouched(draft.scene, &[id], &touching)
    }

    /// The edges the handle moves and the point it holds; nothing where `building` has no such
    /// handle. A pitch handle moves none.
    fn pulls(&self, building: &Building) -> Result<Option<(Vec<Pull>, Id)>, Refusal> {
        match *self {
            // An item's handles are none of a building's.
            Self::Width { .. }
            | Self::Height { .. }
            | Self::Sill { .. }
            | Self::Depth { .. }
            | Self::Railing { .. }
            | Self::Floor { .. }
            | Self::Radius { .. }
            | Self::Length { .. } => Ok(None),
            Self::Edge { edge, value, .. } => {
                let Some(wall) = walls(building).find(|wall| wall.id == edge) else {
                    return Ok(None);
                };

                Ok(Some((vec![pull(building, wall, value)?], wall.from)))
            }
            Self::Corner { corner, value, .. } => {
                let into = walls(building).find(|wall| wall.to == corner);
                let out = walls(building).find(|wall| wall.from == corner);
                let Some((before, after)) = into.zip(out) else {
                    return Ok(None);
                };
                let into = pull(building, before, 0.0)?;
                let out = pull(building, after, 0.0)?;

                Ok(Some((shared(into, out, value), corner)))
            }
            Self::Pitch { face, .. } => {
                let parts = || building.parts.iter();
                let mut faces = parts().flat_map(|part| &part.faces).map(|own| own.id);
                // A fixed face is the building's too: the pitch it is typed is what is refused.
                let mut fixed = parts().flat_map(|part| &part.fixed_faces).map(|own| own.id);

                Ok(
                    (faces.any(|own| own == face) || fixed.any(|own| own == face))
                        .then(|| (Vec::new(), face)),
                )
            }
            Self::EaveHeight { part, .. } => {
                let mut parts = building.parts.iter();

                Ok(parts.any(|own| own.id == part).then(|| (Vec::new(), part)))
            }
        }
    }
}

/// `building` with its edges pulled: made again from its recipe, or stretched without one, the
/// point `held` going with each pull. Nothing where no area would be left.
fn resized(
    mut building: Building,
    pulls: &[Pull],
    held: Id,
    draft: &mut Draft<'_>,
) -> Result<Option<Building>, Refusal> {
    if let Some(recipe) = &building.recipe {
        let mut recipe = sized(recipe, pulls)?;
        let frame = recipe.frame();

        if !(*frame.width > 0.0 && *frame.depth > 0.0) {
            return Ok(None);
        }

        return rebuilt(&building, &recipe, draft).map(Some);
    }

    let whole = pulls
        .iter()
        .all(|pull| stretch(&mut building.points, held, pull));

    Ok(whole.then_some(building))
}

/// `building` with the eaves of its part `part` at `value`: made again from its recipe, whose
/// heights all go by as much, or the part's own heights written without one.
fn raised(
    mut building: Building,
    part: Id,
    value: f64,
    draft: &mut Draft<'_>,
) -> Result<Building, Refusal> {
    let Some(own) = building.parts.iter_mut().find(|own| own.id == part) else {
        return Ok(building);
    };
    // A part on a face may have its eaves on it, as a Zwerchhaus has.
    let on_face = matches!(own.standing, Standing::Face(_));

    if !(value.is_finite() && (value > 0.0 || (on_face && value >= 0.0))) {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let by = value - own.eave_height;

    if let Some(recipe) = &building.recipe {
        let mut recipe = recipe.clone();

        recipe.lift(by);

        return rebuilt(&building, &recipe, draft);
    }

    // A fixed face's corners are its own: it would be left where it is.
    if !own.fixed_faces.is_empty() {
        return Err(Refusal {
            code: Code::FixedFace,
            ids: own.fixed_faces.iter().map(|face| face.id).collect(),
        });
    }

    own.eave_height = value;

    for height in own.faces.iter_mut().filter_map(|face| face.height.as_mut()) {
        *height += by;
    }

    Ok(building)
}

/// The wall-line edges of `building`.
fn walls(building: &Building) -> impl Iterator<Item = &Edge> {
    building
        .parts
        .iter()
        .flat_map(|part| &part.wall_line)
        .filter_map(|wall| building.edge(wall.edge))
}

/// The wall-line edge `wall` going `amount` outward: to the right of a wall line's run, which
/// is counter-clockwise seen from above.
fn pull(building: &Building, wall: &Edge, amount: f64) -> Result<Pull, Refusal> {
    let ends = building.ends(wall);
    let run = ends.map(|[[x, z], [to_x, to_z]]| [to_x - x, to_z - z]);
    let run = run.and_then(|[east, south]| {
        let length = east.hypot(south);

        (length > 0.0).then_some([-south / length, east / length])
    });
    // An edge without length has no side to go to.
    let outward = run.ok_or_else(|| Refusal {
        code: Code::CollapsingFace,
        ids: vec![wall.id],
    })?;

    Ok(Pull {
        edge: wall.id,
        from: ends.map_or([0.0, 0.0], |[from, _]| from),
        outward,
        amount,
    })
}

/// The pulls of the two edges meeting in a corner that goes `offset`: together they take it
/// exactly there. Edges on one line are one pull.
fn shared(mut into: Pull, mut out: Pull, [x, z]: Flat) -> Vec<Pull> {
    let ([in_x, in_z], [out_x, out_z]) = (into.outward, out.outward);
    let across = in_x * out_z - in_z * out_x;

    if across.abs() < ALIGNED {
        into.amount = x * in_x + z * in_z;

        return vec![into];
    }

    into.amount = (x * out_z - z * out_x) / across;
    out.amount = (in_x * z - in_z * x) / across;

    vec![into, out]
}

/// `recipe` with its rectangle's sides pulled: the west, south, east and north sides, its corner
/// going with the west and the north one. An edge of the building that lies on none of them,
/// as a step between two of its parts, is no handle of its size.
fn sized(recipe: &Recipe, pulls: &[Pull]) -> Result<Recipe, Refusal> {
    let mut sized = recipe.clone();
    let frame = sized.frame();
    let (corner, width, depth) = (*frame.corner, *frame.width, *frame.depth);
    let turned = about([0.0, 0.0], *frame.turn);
    let back = about([0.0, 0.0], -*frame.turn);
    let near = |value: f64, to: f64| (value - to).abs() <= ALIGNED * (1.0 + width + depth);

    for pull in pulls {
        let [out_x, out_z] = back(pull.outward);
        let [x, z] = back([pull.from[0] - corner[0], pull.from[1] - corner[1]]);
        let sides = [
            near(out_x, -1.0) && near(x, 0.0),
            near(out_z, 1.0) && near(z, depth),
            near(out_x, 1.0) && near(x, width),
            near(out_z, -1.0) && near(z, 0.0),
        ];
        let side = sides.iter().position(|side| *side).ok_or_else(|| Refusal {
            code: Code::WrongKind,
            ids: vec![pull.edge],
        })?;
        let shift = match side {
            0 => [-pull.amount, 0.0],
            3 => [0.0, -pull.amount],
            _ => [0.0, 0.0],
        };
        let [east, south] = turned(shift);

        if side % 2 == 0 {
            *frame.width += pull.amount;
        } else {
            *frame.depth += pull.amount;
        }

        *frame.corner = [frame.corner[0] + east, frame.corner[1] + south];
    }

    Ok(sized)
}

/// Stretches `points` along a pull: the point `held` goes the pull's amount, the point farthest
/// behind it stays, and each other its share by how far out it is. False where no depth is left.
fn stretch(points: &mut [Point], held: Id, pull: &Pull) -> bool {
    let [x, z] = pull.outward;
    let out = |point: &Point| point.x * x + point.z * z;
    let back = points.iter().map(out).fold(f64::INFINITY, f64::min);
    let held = points.iter().find(|point| point.id == held);
    let depth = held.map_or(0.0, |held| out(held) - back);

    if !(depth > 0.0 && depth + pull.amount > 0.0) {
        return false;
    }

    for point in points {
        let by = (out(point) - back) / depth * pull.amount;

        point.x += by * x;
        point.z += by * z;
    }

    true
}
