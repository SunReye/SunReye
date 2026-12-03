use serde::Deserialize;

use super::regenerate::rebuilt;
use super::rotate::about;
use super::{fixed, shape};
use crate::draft::Draft;
use crate::flat::{ALIGNED, Flat};
use crate::ground::{self, Size};
use crate::items::lying::{self, Change as Lying};
use crate::items::{self, Change};
use crate::modules::racked;
use crate::modules::sizing::{self, Side};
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
    /// The pitch of every face of a generated building of one pitch: made again with its top
    /// where that pitch reaches, keeping its generator arguments.
    RoofPitch {
        id: Id,
        /// Degrees.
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
    /// A module field's side, pulled out of its extent on its sheet; in under zero (ADR 34).
    Field { id: Id, side: Side, value: f64 },
}

/// What a handle sizes, told once from the handle.
enum Sized {
    /// A building by one of its own handles.
    Building(Id, Held),
    /// An item, or what stands on the ground, by what the handle is to each kind.
    Item(Id, Takes),
    /// A module field by a side.
    Field(Id, Side, f64),
}

/// What a handle is to a roof item, to an item on a wall and to what stands on the ground; none
/// where it is none of that kind's.
type Takes = (Option<Lying>, Option<Change>, Option<Size>);

/// A building's handle: its edge, corner, face or part, and the value it is sized to.
#[derive(Clone, Copy)]
enum Held {
    Edge {
        edge: Id,
        value: f64,
    },
    Corner {
        corner: Id,
        value: Flat,
    },
    Pitch {
        face: Id,
        value: f64,
    },
    EaveHeight {
        part: Id,
        value: f64,
    },
    /// The building's own pitch: it holds no element of it.
    RoofPitch(Id, f64),
}

impl Held {
    /// The edge, corner, face or part it holds.
    const fn id(self) -> Id {
        match self {
            Self::Edge { edge: id, .. }
            | Self::Corner { corner: id, .. }
            | Self::Pitch { face: id, .. }
            | Self::EaveHeight { part: id, .. }
            | Self::RoofPitch(id, _) => id,
        }
    }
}

/// Sizes the item `id`: a roof item by `lain`, what stands on the ground by `size`, an item on
/// a wall by `change`. Refused where the handle is none of its kind's.
fn item(draft: &mut Draft<'_>, id: Id, (lain, change, size): Takes) -> Result<(), Refusal> {
    let keeping = draft.keeping();

    if let Some(lain) = lain
        && lying::holds(draft.scene, id)
    {
        lying::change(draft.scene, id, lain, keeping)?;

        return regrown(draft, id);
    }

    if let Some(size) = size
        && ground::holds(draft.scene, id)
    {
        ground::sized(draft.scene, id, size)?;

        return regrown(draft, id);
    }

    match change {
        Some(change) => items::sized(draft.scene, id, change, keeping),
        None => Err(Refusal::missing(draft.scene.ids().contains(&id), id)),
    }
}

/// Makes the module grid of the roof or ground item `id` again where it is a rack field, its new
/// places given new ids.
fn regrown(draft: &mut Draft<'_>, id: Id) -> Result<(), Refusal> {
    let types = &draft.scene.module_types;
    let wanted = racked::rack_of(draft.scene, id).and_then(|rack| {
        let stance = racked::stance(rack, types)?;

        Some((!rack.crowded(stance)).then(|| racked::new_places(rack, stance)))
    });
    let Some(wanted) = wanted else {
        return Ok(());
    };
    // Refused before an id is drawn for its places.
    let wanted = wanted.ok_or_else(|| Refusal {
        code: Code::TooManyModules,
        ids: vec![id],
    })?;
    let fresh: Vec<Id> = (0..wanted).map(|_| draft.id()).collect();
    let mut fresh = fresh.into_iter();

    racked::regrown(draft.scene, id, &mut || fresh.next().unwrap_or(id))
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
    /// What this handle sizes, and by what.
    const fn sized(&self) -> Sized {
        match *self {
            Self::Edge { id, edge, value } => Sized::Building(id, Held::Edge { edge, value }),
            Self::Corner { id, corner, value } => {
                Sized::Building(id, Held::Corner { corner, value })
            }
            Self::Pitch { id, face, value } => Sized::Building(id, Held::Pitch { face, value }),
            Self::EaveHeight { id, part, value } => {
                Sized::Building(id, Held::EaveHeight { part, value })
            }
            Self::RoofPitch { id, value } => Sized::Building(id, Held::RoofPitch(id, value)),
            Self::Width { id, value } => Sized::Item(
                id,
                (
                    Some(Lying::Width(value)),
                    Some(Change::Width(value)),
                    Some(Size::Width(value)),
                ),
            ),
            Self::Height { id, value } => Sized::Item(
                id,
                (
                    Some(Lying::Height(value)),
                    Some(Change::Height(value)),
                    Some(Size::Height(value)),
                ),
            ),
            Self::Depth { id, value } => Sized::Item(
                id,
                (
                    Some(Lying::Depth(value)),
                    Some(Change::Depth(value)),
                    Some(Size::Depth(value)),
                ),
            ),
            Self::Length { id, value } => Sized::Item(
                id,
                (Some(Lying::Length(value)), None, Some(Size::Length(value))),
            ),
            Self::Radius { id, value } => Sized::Item(id, (None, None, Some(Size::Radius(value)))),
            Self::Sill { id, value } => Sized::Item(id, (None, Some(Change::Sill(value)), None)),
            Self::Railing { id, value } => {
                Sized::Item(id, (None, Some(Change::Railing(value)), None))
            }
            Self::Floor { id, value } => Sized::Item(id, (None, Some(Change::Floor(value)), None)),
            Self::Field { id, side, value } => Sized::Field(id, side, value),
        }
    }

    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        match self.sized() {
            Sized::Building(id, held) => building(draft, id, held),
            Sized::Item(id, takes) => item(draft, id, takes),
            Sized::Field(id, side, value) => sizing::resized(draft, id, side, value),
        }
    }
}

/// Sizes the building `id` by `held`, one of its edges, corners, faces or parts.
fn building(draft: &mut Draft<'_>, id: Id, held: Held) -> Result<(), Refusal> {
    let scene = &draft.scene;
    let missing = |id| Refusal::missing(scene.ids().contains(&id), id);
    let found = scene.buildings.iter().find(|building| building.id == id);
    // Its own copy: making it again takes ids from the draft.
    let building = found.cloned().ok_or_else(|| missing(id))?;
    let (pulls, kept) = pulls(&building, held)?.ok_or_else(|| missing(held.id()))?;

    let resized = match held {
        Held::Pitch { face, value } => return SetPitch { face, pitch: value }.run(draft),
        Held::EaveHeight { part, value } => raised(building, part, value, draft)?,
        Held::RoofPitch(_, value) => pitched(&building, value, draft)?,
        Held::Edge { .. } | Held::Corner { .. } => {
            // Made again or stretched, the building would lose or leave behind a fixed face.
            fixed::unedited(draft.scene, &[id])?;

            if !pulls.iter().all(|pull| pull.amount.is_finite()) {
                return Err(Refusal::of(Code::InvalidNumber));
            }

            resized(building, &pulls, kept, draft)?.ok_or_else(|| Refusal {
                code: Code::CollapsingFace,
                ids: vec![held.id()],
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

/// The edges `held` moves and the point it keeps; nothing where `building` has no such handle.
/// A pitch handle moves none.
fn pulls(building: &Building, held: Held) -> Result<Option<(Vec<Pull>, Id)>, Refusal> {
    match held {
        Held::Edge { edge, value } => {
            let Some(wall) = walls(building).find(|wall| wall.id == edge) else {
                return Ok(None);
            };

            Ok(Some((vec![pull(building, wall, value)?], wall.from)))
        }
        Held::Corner { corner, value } => {
            let into = walls(building).find(|wall| wall.to == corner);
            let out = walls(building).find(|wall| wall.from == corner);
            let Some((before, after)) = into.zip(out) else {
                return Ok(None);
            };
            let into = pull(building, before, 0.0)?;
            let out = pull(building, after, 0.0)?;

            Ok(Some((shared(into, out, value), corner)))
        }
        Held::Pitch { face, .. } => {
            let parts = || building.parts.iter();
            let mut faces = parts().flat_map(|part| &part.faces).map(|own| own.id);
            // A fixed face is the building's too: the pitch it is typed is what is refused.
            let mut fixed = parts().flat_map(|part| &part.fixed_faces).map(|own| own.id);

            Ok(
                (faces.any(|own| own == face) || fixed.any(|own| own == face))
                    .then(|| (Vec::new(), face)),
            )
        }
        Held::EaveHeight { part, .. } => {
            let mut parts = building.parts.iter();

            Ok(parts.any(|own| own.id == part).then(|| (Vec::new(), part)))
        }
        Held::RoofPitch(id, _) => Ok(Some((Vec::new(), id))),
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

/// `building` made again with every face at `value` degrees. Refused where it keeps no generator
/// arguments, or its kind has no one pitch over its rectangle (`wrong_kind`, naming it).
fn pitched(building: &Building, value: f64, draft: &mut Draft<'_>) -> Result<Building, Refusal> {
    let several = || Refusal {
        code: Code::WrongKind,
        ids: vec![building.id],
    };
    let recipe = match &building.recipe {
        Some(Recipe::ReadyRoof(roof)) => roof.pitched(value).map(Recipe::ReadyRoof),
        Some(Recipe::LHouse(house)) => house.pitched(value).map(Recipe::LHouse),
        None => return Err(several()),
    };
    let recipe = recipe.map_err(|refusal| {
        if refusal.code == Code::WrongKind {
            several()
        } else {
            refusal
        }
    })?;

    rebuilt(building, &recipe, draft)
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
