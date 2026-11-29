//! What stands on a wall, by kind (ADR 35): the one place a kind's rules, values and look are
//! reached from. Where an item stands, and what a split or a join makes of that place, is the
//! scene's and the operations' (ADR 30): a kind adds what it is, never a second anchoring.
//!
//! A new kind is a variant of the scene's object for its anchoring ([`WallKind`]), a module
//! here, and an arm in each function below: the matches are exhaustive, so the compiler names
//! every one.

mod chimney;
pub mod draw;
pub mod lying;
mod opening;
mod wall;

pub use chimney::Chimney;
pub use lying::Lying;
pub use opening::{Opening, OpeningKind};
pub use wall::Wall;

use crate::flat::Flat;
use crate::roof;
use crate::scene::{Building, Item, Scene, WallKind};
use crate::{Code, Derived, Id, Kind, Mesh, Refusal, Struck};

/// A wall item that is something: its place, and what it is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stood {
    pub id: Id,
    pub part: Id,
    pub edge: Id,
    pub offset: f64,
    pub width: f64,
    pub object: WallKind,
}

impl Stood {
    /// `item` where it is a wall item of a kind; none for one that is only a place.
    pub const fn of(item: &Item) -> Option<Self> {
        match *item {
            Item::Wall {
                id,
                part,
                edge,
                offset,
                width,
                object: Some(object),
            } => Some(Self {
                id,
                part,
                edge,
                offset,
                width,
                object,
            }),
            Item::Wall { object: None, .. } | Item::Roof { .. } => None,
        }
    }

    /// Metres along its edge, from where to where.
    pub fn span(&self) -> [f64; 2] {
        [self.offset, self.offset + self.width]
    }

    /// As the scene stores it.
    pub const fn item(&self) -> Item {
        Item::Wall {
            id: self.id,
            part: self.part,
            edge: self.edge,
            offset: self.offset,
            width: self.width,
            object: Some(self.object),
        }
    }
}

/// Whether `object` has the sizes its kind needs, whatever wall it stands on: one without could
/// not have been added.
pub const fn sound(object: &WallKind) -> bool {
    match object {
        WallKind::Opening(opening) => opening.sized(),
    }
}

/// Which other items of its wall one is judged against.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Against {
    /// As it is read: those before it, the lower ids (ADR 35), so of two sharing wall the later
    /// one needs a new place.
    Earlier,
    /// As it is added or changed: all of them.
    Every,
}

/// The wall `edge` of `part` in `building`, its part's roof worked out for it; none where the
/// part has no such wall.
pub fn wall_of(building: &Building, part: Id, edge: Id) -> Option<Wall> {
    let part = building.parts.iter().find(|own| own.id == part)?;

    Wall::of(building, part, &roof::of(building, part), edge)
}

/// Why `stood` does not stand so on `wall` of `building`, by its kind's rule (ADR 35), naming
/// what is in its way: its part where that is open, its wall's edge, or the items it shares
/// wall with. None where it does.
pub fn broken(
    building: &Building,
    wall: &Wall,
    stood: &Stood,
    against: Against,
) -> Option<Refusal> {
    let WallKind::Opening(opening) = stood.object;

    if wall.open {
        return Some(Refusal {
            code: Code::OpenPart,
            ids: vec![stood.part],
        });
    }

    if let Some(code) = opening.broken(wall, stood.span()) {
        let ids = if code == Code::InvalidNumber {
            Vec::new()
        } else {
            vec![stood.edge]
        };

        return Some(Refusal { code, ids });
    }

    let shared = sharing(building, wall, stood, against, 0.0);

    (!shared.is_empty()).then_some(Refusal {
        code: Code::OverlappingOpening,
        ids: shared,
    })
}

/// The items of its wall that `stood`, taken `apart` metres wider to both sides, shares wall
/// with.
fn sharing(
    building: &Building,
    wall: &Wall,
    stood: &Stood,
    against: Against,
    apart: f64,
) -> Vec<Id> {
    let WallKind::Opening(opening) = stood.object;
    let [from, to] = stood.span();
    let beside = building.items.iter().filter_map(Stood::of).filter(|other| {
        let judged = against == Against::Every || other.id < stood.id;

        judged && other.id != stood.id && other.edge == stood.edge
    });
    let shared = beside.filter(|other| {
        let WallKind::Opening(theirs) = other.object;

        opening.shares(wall, [from - apart, to + apart], (&theirs, other.span()))
    });

    shared.map(|other| other.id).collect()
}

/// Metres a new item keeps from its wall's corners and from its neighbours where it takes the
/// first free place, and the steps that place is looked for in.
const CLEAR: f64 = 0.5;
const APART: f64 = 0.2;
const STEPS_A_METRE: f64 = 10.0;

/// The first free place for `stood` on `wall` (ADR 35): the offset nearest the edge's start,
/// off the wall's corners, where its rule holds and it stands apart from every other item. An
/// open part's wall has none.
pub fn free(building: &Building, wall: &Wall, stood: &Stood) -> Option<f64> {
    if wall.open {
        return None;
    }

    let last = wall.length - CLEAR - stood.width;
    // Tenths of a metre, counted whole: no step adds its rounding to the next.
    let offsets = (0_u32..).map(|step| (CLEAR * STEPS_A_METRE + f64::from(step)) / STEPS_A_METRE);

    offsets
        .take_while(|offset| *offset <= last + crate::flat::NEAR)
        .find(|&offset| {
            let WallKind::Opening(opening) = stood.object;
            let at = Stood { offset, ..*stood };

            opening.broken(wall, at.span()).is_none()
                && sharing(building, wall, &at, Against::Every, APART).is_empty()
        })
}

/// Where `object`, `width` wide, goes at the wall spot `along` metres from the edge's start of
/// `wall` and `height` above its foot (ADR 35): its offset, and it as it stands there.
pub fn at_spot(wall: &Wall, width: f64, object: WallKind, spot: [f64; 2]) -> (f64, WallKind) {
    match object {
        WallKind::Opening(opening) => {
            let (offset, opening) = opening.at_spot(wall, width, spot);

            (offset, WallKind::Opening(opening))
        }
    }
}

/// An edit of an item of a kind.
#[derive(Clone, Copy, Debug)]
pub enum Change {
    /// Moved `along` its wall, metres toward the edge's end, and `up` it.
    Moved {
        along: f64,
        up: f64,
    },
    Width(f64),
    Height(f64),
    Sill(f64),
}

/// Whether `id` is an item of a kind in `scene`: what [`moved`] and [`sized`] take.
pub fn holds(scene: &Scene, id: Id) -> bool {
    let mut items = scene.buildings.iter().flat_map(|building| &building.items);

    items.any(|item| item.id() == id && Stood::of(item).is_some())
}

/// Moves the item `id` by `offset` over the ground, as far as that goes along its wall, and
/// `up` it. `keeping`, a drag's preview: it stops at its wall's ends and under its top edge.
///
/// # Errors
/// Where its wall is gone, or it breaks its kind's rule there: the item, then what is in its
/// way.
pub fn moved(
    scene: &mut Scene,
    id: Id,
    [x, z]: Flat,
    up: f64,
    keeping: bool,
) -> Result<(), Refusal> {
    changed(scene, id, keeping, |wall| Change::Moved {
        along: x * wall.along[0] + z * wall.along[1],
        up,
    })
}

/// Sizes the item `id` as `change` says, as [`moved`] moves it.
///
/// # Errors
/// As [`moved`].
pub fn sized(scene: &mut Scene, id: Id, change: Change, keeping: bool) -> Result<(), Refusal> {
    changed(scene, id, keeping, |_| change)
}

fn changed(
    scene: &mut Scene,
    id: Id,
    keeping: bool,
    change: impl Fn(&Wall) -> Change,
) -> Result<(), Refusal> {
    let known = scene.ids();
    let refused = |code, ids| Refusal { code, ids };
    let missing = |id| {
        let code = if known.contains(&id) {
            Code::WrongKind
        } else {
            Code::UnknownId
        };

        refused(code, vec![id])
    };
    let found = scene.buildings.iter_mut().find_map(|building| {
        let at = building.items.iter().position(|item| item.id() == id)?;
        let stood = Stood::of(building.items.get(at)?)?;

        Some((building, at, stood))
    });
    let (building, at, stood) = found.ok_or_else(|| missing(id))?;
    // Its wall gone, it has nowhere to go along: it is placed again, not moved.
    let wall = wall_of(building, stood.part, stood.edge).ok_or_else(|| missing(stood.edge))?;
    let WallKind::Opening(opening) = stood.object;
    let ([offset, end], opening) = opening.changed(&wall, stood.span(), change(&wall), keeping);
    let stood = Stood {
        offset,
        width: end - offset,
        object: WallKind::Opening(opening),
        ..stood
    };

    if let Some(item) = building.items.get_mut(at) {
        *item = stood.item();
    }

    match broken(building, &wall, &stood, Against::Every) {
        Some(Refusal { code, ids }) => Err(refused(code, [vec![id], ids].concat())),
        None => Ok(()),
    }
}

/// What the engine reads of `stood`, on `wall` where its wall still stands.
pub fn derived(wall: Option<&Wall>, stood: &Stood, needs_new_place: bool) -> Derived {
    match stood.object {
        WallKind::Opening(Opening { kind, height, sill }) => {
            let span = stood.span();

            Derived::Opening {
                opening: kind,
                part: stood.part,
                edge: stood.edge,
                offset: stood.offset,
                width: stood.width,
                height,
                sill,
                at: wall.map(|wall| wall.place(stood.offset, wall.floor(span) + sill, 0.0)),
                along: wall.map(|wall| wall.along),
                needs_new_place,
            }
        }
    }
}

/// `stood` as it is drawn on `wall`.
pub fn drawn(wall: &Wall, stood: &Stood) -> Mesh {
    match stood.object {
        WallKind::Opening(opening) => opening.drawn(wall, stood.span()),
    }
}

/// What kind of element `object` is listed as, and an opening's own kind.
pub const fn listed(object: &WallKind) -> (Kind, Option<OpeningKind>) {
    match object {
        WallKind::Opening(opening) => (Kind::Opening, Some(opening.kind)),
    }
}

/// What a ray strikes where it strikes `object`.
pub const fn struck(object: &WallKind) -> Struck {
    match object {
        WallKind::Opening(_) => Struck::Opening,
    }
}
