//! What stands on a wall, by kind (ADR 35): the one place a kind's rules, values and look are
//! reached from. Where an item stands, and what a split or a join makes of that place, is the
//! scene's and the operations' (ADR 30): a kind adds what it is, never a second anchoring.
//!
//! A new kind is a variant of the scene's object for its anchoring ([`WallKind`]), a module
//! here, and an arm in each function below: the matches are exhaustive, so the compiler names
//! every one.

mod balcony;
mod chimney;
pub mod draw;
pub mod equipment;
mod existing_pv;
pub mod lying;
mod opening;
pub mod pane;
pub mod rack;
mod roof_window;
mod wall;

pub use balcony::Balcony;
pub use chimney::Chimney;
pub use equipment::{Equipment, EquipmentKind};
pub use existing_pv::ExistingPv;
pub use lying::Lying;
pub use opening::{Light, Opening, OpeningKind};
pub use rack::Rack;
pub use roof_window::Window;
pub use wall::Wall;

use crate::flat::{Flat, NEAR};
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
    /// `item` where it is a wall item of a kind; none for one that is only a place. An
    /// equipment object is its kind's width, whatever was stored.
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
                width: match object {
                    WallKind::Equipment(equipment) => equipment.width(),
                    WallKind::Opening(_) | WallKind::Balcony(_) => width,
                },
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
/// not have been added. An equipment object's are its kind's.
pub const fn sound(object: &WallKind) -> bool {
    match object {
        WallKind::Opening(opening) => opening.sized(),
        WallKind::Balcony(balcony) => balcony.sized(),
        WallKind::Equipment(equipment) => equipment.kind.of_device(),
    }
}

/// Whether `item` is copied with its building or part: an equipment object is not, as it
/// would name its device twice (ADR 34).
pub fn copied(item: &Item) -> bool {
    Stood::of(item).is_none_or(|stood| !alone(&stood.object))
}

/// Whether `object` is judged alone: what shares wall with it is in nobody's way (ADR 35).
const fn alone(object: &WallKind) -> bool {
    matches!(object, WallKind::Equipment(_))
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
    if wall.open {
        return Some(Refusal {
            code: Code::OpenPart,
            ids: vec![stood.part],
        });
    }

    if let Some(code) = ruled(wall, stood) {
        let ids = if code == Code::InvalidNumber {
            Vec::new()
        } else {
            vec![stood.edge]
        };

        return Some(Refusal { code, ids });
    }

    let mut shared = sharing(building, wall, stood, against, 0.0);

    shared.retain(|other| !alone(&stood.object) && !alone(&other.object));
    let balconies = shared
        .iter()
        .filter(|other| matches!(other.object, WallKind::Balcony(_)));
    // Named by what is in its way: a balcony where one is.
    let code = if balconies.count() > 0 {
        Code::OverlappingBalcony
    } else {
        Code::OverlappingOpening
    };

    (!shared.is_empty()).then(|| Refusal {
        code,
        ids: shared.iter().map(|other| other.id).collect(),
    })
}

/// Why `stood` does not stand on `wall` by its kind's own rule; other items are not looked at.
fn ruled(wall: &Wall, stood: &Stood) -> Option<Code> {
    match stood.object {
        WallKind::Opening(opening) => opening.broken(wall, stood.span()),
        WallKind::Balcony(balcony) => balcony.broken(wall, stood.span()),
        WallKind::Equipment(_) => Equipment::broken(wall, stood.span()),
    }
}

/// The heights `one` takes of `wall` over `span` where it meets `other` (ADR 35): an opening
/// its own; a balcony its slab where it meets an opening, which may stand behind it, and from
/// its slab's underside to its railing's top where it meets a balcony.
fn heights(wall: &Wall, (one, span): (&WallKind, [f64; 2]), other: &WallKind) -> [f64; 2] {
    match (one, other) {
        (WallKind::Opening(opening), _) => opening.heights(wall, span),
        (WallKind::Balcony(balcony), WallKind::Opening(_)) => balcony.heights(wall, span).0,
        (WallKind::Balcony(balcony), WallKind::Balcony(_) | WallKind::Equipment(_)) => {
            balcony.heights(wall, span).1
        }
        (WallKind::Equipment(equipment), _) => equipment.heights(wall, span),
    }
}

/// Whether `one` over its span and `other` over theirs share wall: side by side and one above
/// the other they share none. The same both ways round.
fn shares(wall: &Wall, one: (&WallKind, [f64; 2]), other: (&WallKind, [f64; 2])) -> bool {
    let crossing = |a: [f64; 2], b: [f64; 2]| a[0] < b[1] - NEAR && b[0] < a[1] - NEAR;

    crossing(one.1, other.1) && crossing(heights(wall, one, other.0), heights(wall, other, one.0))
}

/// The items of its wall that `stood`, taken `apart` metres wider to both sides, shares wall
/// with.
fn sharing(
    building: &Building,
    wall: &Wall,
    stood: &Stood,
    against: Against,
    apart: f64,
) -> Vec<Stood> {
    let [from, to] = stood.span();
    let beside = building.items.iter().filter_map(Stood::of).filter(|other| {
        let judged = against == Against::Every || other.id < stood.id;

        judged && other.id != stood.id && other.edge == stood.edge
    });
    let wide = (&stood.object, [from - apart, to + apart]);

    beside
        .filter(|other| shares(wall, wide, (&other.object, other.span())))
        .collect()
}

/// Metres a new item keeps from its wall's corners and from its neighbours where it takes the
/// first free place, and the steps that place is looked for in.
const CLEAR: f64 = 0.5;
const APART: f64 = 0.2;
const STEPS_A_METRE: f64 = 10.0;

/// How a new item's floor is had: as sent, or fitted to its wall where it stands, a balcony's
/// sent without one (ADR 35).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Floor {
    Sent,
    Fitted,
}

/// `stood` with its floor had as `floor` says, on `wall` where it stands.
fn fitted(wall: &Wall, stood: Stood, floor: Floor) -> Stood {
    match (stood.object, floor) {
        (WallKind::Balcony(balcony), Floor::Fitted) => Stood {
            object: WallKind::Balcony(balcony.fitted(wall, stood.span())),
            ..stood
        },
        (WallKind::Opening(_) | WallKind::Equipment(_), _)
        | (WallKind::Balcony(_), Floor::Sent) => stood,
    }
}

/// The floors `stood` may take where it stands, first to last: fitted, then as it came, the
/// usual one. A lowered slab that would cross a window keeps the usual floor over it.
fn floors(wall: &Wall, stood: Stood, floor: Floor) -> [Stood; 2] {
    [fitted(wall, stood, floor), stood]
}

/// `stood` on `wall` of `building` with the first floor of [`floors`] it stands by: the fitted
/// one where neither does, so its refusal names what is in its way there.
pub fn floored(building: &Building, wall: &Wall, stood: Stood, floor: Floor) -> Stood {
    let [first, usual] = floors(wall, stood, floor);
    let stands = |at: &Stood| broken(building, wall, at, Against::Every).is_none();

    if stands(&first) || !stands(&usual) {
        first
    } else {
        usual
    }
}

/// The first free place for `stood` on `wall` (ADR 35): the offset nearest the edge's start,
/// off the wall's corners, where its rule holds and it stands apart from every other item; it
/// as it stands there, its floor had as `floor` says. An open part's wall has none.
pub fn free(building: &Building, wall: &Wall, stood: &Stood, floor: Floor) -> Option<Stood> {
    if wall.open {
        return None;
    }

    scan(building, wall, stood, CLEAR, floor)
}

/// The first free place for `stood` on `wall` to the right of where it stands, as a copy of it
/// takes it (ADR 35): off the wall's end, where its rule holds and it stands apart from every
/// other item, itself included. Else the first free place on the wall; none without one.
fn right_of(building: &Building, wall: &Wall, stood: &Stood) -> Option<Stood> {
    scan(building, wall, stood, stood.span()[1] + APART, Floor::Sent)
        .or_else(|| free(building, wall, stood, Floor::Sent))
}

/// The first place for `stood` on `wall` from `first` on, a tenth of a metre at a time, off the
/// wall's end, where its rule holds and it stands apart from every other item, its floor had as
/// `floor` says there.
fn scan(
    building: &Building,
    wall: &Wall,
    stood: &Stood,
    first: f64,
    floor: Floor,
) -> Option<Stood> {
    let last = wall.length - CLEAR - stood.width;
    let first = first * STEPS_A_METRE;
    // Tenths of a metre, counted whole: no step adds its rounding to the next.
    let offsets = (0_u32..).map(|step| (first + f64::from(step)) / STEPS_A_METRE);

    offsets
        .take_while(|offset| *offset <= last + crate::flat::NEAR)
        .find_map(|offset| {
            floors(wall, Stood { offset, ..*stood }, floor)
                .into_iter()
                .find(|at| {
                    ruled(wall, at).is_none()
                        && sharing(building, wall, at, Against::Every, APART).is_empty()
                })
        })
}

/// Copies the item `id` of a kind as `copy`, to the first free place to its right on its wall
/// (ADR 35), else the first free place on it.
///
/// # Errors
/// Where it is no item of a kind, or its wall is gone or has no room: the item.
pub fn duplicated(scene: &mut Scene, id: Id, copy: Id) -> Result<(), Refusal> {
    let no_room = || Refusal {
        code: Code::NoRoom,
        ids: vec![id],
    };
    let found = scene.buildings.iter_mut().find_map(|building| {
        let stood = building
            .items
            .iter()
            .find_map(|item| Stood::of(item).filter(|stood| stood.id == id))?;

        Some((building, stood))
    });
    let (building, stood) = found.ok_or_else(no_room)?;

    // One per device: a copy would name its device twice.
    if alone(&stood.object) {
        return Err(Refusal {
            code: Code::WrongKind,
            ids: vec![id],
        });
    }

    let wall = wall_of(building, stood.part, stood.edge).ok_or_else(no_room)?;
    let copied = Stood { id: copy, ..stood };
    let copy = right_of(building, &wall, &copied).ok_or_else(no_room)?;

    building.items.push(copy.item());

    Ok(())
}

/// Where `object`, `width` wide, goes at the wall spot `along` metres from the edge's start of
/// `wall` and `height` above its foot (ADR 35): its offset, and it as it stands there.
pub fn at_spot(wall: &Wall, width: f64, object: WallKind, spot: [f64; 2]) -> (f64, WallKind) {
    match object {
        WallKind::Opening(opening) => {
            let (offset, opening) = opening.at_spot(wall, width, spot);

            (offset, WallKind::Opening(opening))
        }
        WallKind::Balcony(_) => (Balcony::at_spot(wall, width, spot[0]), object),
        // Never moved to fit: one past its wall's end is refused (ADR 35).
        WallKind::Equipment(_) => (spot[0] - width / 2.0, object),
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
    /// An opening's.
    Height(f64),
    Sill(f64),
    /// A balcony's.
    Depth(f64),
    Railing(f64),
    Floor(f64),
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
    let missing = |id| Refusal::missing(known.contains(&id), id);
    let found = scene.buildings.iter_mut().find_map(|building| {
        let at = building.items.iter().position(|item| item.id() == id)?;
        let stood = Stood::of(building.items.get(at)?)?;

        Some((building, at, stood))
    });
    let (building, at, stood) = found.ok_or_else(|| missing(id))?;
    // Its wall gone, it has nowhere to go along: it is placed again, not moved.
    let wall = wall_of(building, stood.part, stood.edge).ok_or_else(|| missing(stood.edge))?;
    let (span, change) = (stood.span(), change(&wall));
    let edited = match stood.object {
        WallKind::Opening(opening) => opening
            .changed(&wall, span, change, keeping)
            .map(|(span, opening)| (span, WallKind::Opening(opening))),
        WallKind::Balcony(balcony) => balcony
            .changed(&wall, span, change, keeping)
            .map(|(span, balcony)| (span, WallKind::Balcony(balcony))),
        WallKind::Equipment(equipment) => Equipment::changed(&wall, span, change, keeping)
            .map(|span| (span, WallKind::Equipment(equipment))),
    };
    let ([offset, end], object) = edited.ok_or_else(|| refused(Code::WrongKind, vec![id]))?;
    let stood = Stood {
        offset,
        width: end - offset,
        object,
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

/// What the engine reads of `stood`, on `wall` of `building` where its wall still stands.
pub fn derived(
    building: &Building,
    wall: Option<&Wall>,
    stood: &Stood,
    needs_new_place: bool,
) -> Derived {
    match stood.object {
        WallKind::Opening(Opening {
            kind,
            height,
            sill,
            light,
        }) => {
            let span = stood.span();

            Derived::Opening {
                opening: kind,
                part: stood.part,
                edge: stood.edge,
                offset: stood.offset,
                width: stood.width,
                height,
                sill,
                light: kind.glazed().then_some(light),
                at: wall.map(|wall| wall.place(stood.offset, wall.floor(span) + sill, 0.0)),
                along: wall.map(|wall| wall.along),
                needs_new_place,
            }
        }
        WallKind::Balcony(Balcony {
            floor,
            depth,
            railing,
        }) => Derived::Balcony {
            part: stood.part,
            edge: stood.edge,
            offset: stood.offset,
            width: stood.width,
            floor,
            depth,
            railing,
            at: wall.map(|wall| wall.place(stood.offset, wall.floor(stood.span()) + floor, 0.0)),
            along: wall.map(|wall| wall.along),
            out: wall.map(|wall| wall.out),
            needs_new_place,
        },
        WallKind::Equipment(equipment) => equipment.derived(building, wall, stood, needs_new_place),
    }
}

/// `stood` as it is drawn on `wall`.
pub fn drawn(wall: &Wall, stood: &Stood) -> Mesh {
    match stood.object {
        WallKind::Opening(opening) => opening.drawn(wall, stood.span()),
        WallKind::Balcony(balcony) => balcony.drawn(wall, stood.span()),
        WallKind::Equipment(equipment) => equipment.drawn(wall, stood.span()),
    }
}

/// The shading faces of `stood` on `wall` (ADR 35 *Physics*): an explicit allow-list by kind so
/// any kind added later shades nothing unless listed here.
pub fn shading(wall: &Wall, stood: &Stood) -> Vec<Vec<[f64; 3]>> {
    match stood.object {
        WallKind::Balcony(balcony) => balcony
            .faces(wall, stood.span())
            .into_iter()
            .map(Vec::from)
            .collect(),
        WallKind::Opening(_) | WallKind::Equipment(_) => Vec::new(),
    }
}

/// What kind of element `object` is listed as, and an opening's own kind.
pub const fn listed(object: &WallKind) -> (Kind, Option<OpeningKind>) {
    match object {
        WallKind::Opening(opening) => (Kind::Opening, Some(opening.kind)),
        WallKind::Balcony(_) => (Kind::Balcony, None),
        WallKind::Equipment(equipment) => (equipment.kind.listed(), None),
    }
}

/// What a ray strikes where it strikes `object`.
pub const fn struck(object: &WallKind) -> Struck {
    match object {
        WallKind::Opening(_) => Struck::Opening,
        WallKind::Balcony(_) => Struck::Balcony,
        WallKind::Equipment(equipment) => equipment.kind.struck(),
    }
}
