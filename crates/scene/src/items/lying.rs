//! What lies on a roof face, by kind (ADR 35): the roof items' counterpart of the wall items
//! above. A roof item keeps its place as ADR 30 stores it, a part, a face and a plan centre; its
//! kind measures and judges it in its face's [`Frame`].
//!
//! A new kind is a variant of [`RoofKind`], a module beside `chimney.rs`, and an arm in each
//! match below: they are exhaustive, so the compiler names every one.

use super::chimney::{self, Chimney};
use std::borrow::Cow;

use super::existing_pv::ExistingPv;
use super::rack::Rack;
use super::roof_window::{self, Window};
use crate::flat::{Flat, NEAR, SLIVER};
use crate::roof::{self, Frame};
use crate::scene::{Building, Item, RoofKind, Scene};
use crate::{Code, Derived, Id, Kind, Mesh, Refusal};

/// A roof item that is something: its place, and what it is, borrowed from the scene where it
/// is read there so that a rack's ids are not copied.
#[derive(Clone, Debug, PartialEq)]
pub struct Lying<'a> {
    pub id: Id,
    pub part: Id,
    pub face: Id,
    pub centre: Flat,
    pub object: Cow<'a, RoofKind>,
}

impl<'a> Lying<'a> {
    /// `item` where it is a roof item of a kind; none for one that is only a place.
    pub const fn of(item: &'a Item) -> Option<Self> {
        match item {
            Item::Roof {
                id,
                part,
                face,
                centre,
                object: Some(object),
            } => Some(Self {
                id: *id,
                part: *part,
                face: *face,
                centre: *centre,
                object: Cow::Borrowed(object),
            }),
            Item::Roof { object: None, .. } | Item::Wall { .. } => None,
        }
    }

    /// It owning its kind, so that the scene it was read from can be changed.
    pub fn owned(self) -> Lying<'static> {
        Lying {
            object: Cow::Owned(self.object.into_owned()),
            ..self
        }
    }

    /// As the scene stores it.
    pub fn item(&self) -> Item {
        Item::Roof {
            id: self.id,
            part: self.part,
            face: self.face,
            centre: self.centre,
            object: Some(self.object.clone().into_owned()),
        }
    }

    /// Why it does not lie where it is on `frame` in `building`, by its kind's rule and the
    /// others of its face; none where it does. A refusal names what is in the way: its face
    /// where it is off it, the roof items it overlaps, and nothing for a size.
    pub fn broken(&self, building: &Building, frame: &Frame) -> Option<Refusal> {
        let own = match &*self.object {
            RoofKind::Chimney(chimney) => chimney.broken(frame, self.centre),
            RoofKind::Window(window) => window.broken(frame, self.centre),
            RoofKind::ExistingPv(field) => field.broken(frame, self.centre),
            RoofKind::Rack(rack) => rack.pane().broken(frame, self.centre),
        };

        if let Some(code) = own {
            let ids = if code == Code::InvalidNumber {
                Vec::new()
            } else {
                vec![self.face]
            };

            return Some(Refusal { code, ids });
        }

        let in_the_way = self.overlapped(building, frame);

        (!in_the_way.is_empty()).then_some(Refusal {
            code: Code::OverlappingRoofItem,
            ids: in_the_way,
        })
    }

    /// The other roof items of its face that it overlaps where they may not overlap: any two but
    /// two roof chimneys, and but a rack field and a roof item of another kind, whose modules
    /// are judged one by one (ADR 35 *Racks*). Boxes that only touch do not overlap.
    fn overlapped(&self, building: &Building, frame: &Frame) -> Vec<Id> {
        let mine = bounds(frame, &self.footprint(frame));
        let others = building.items.iter().filter_map(Lying::of);
        let rack = |object: &RoofKind| matches!(object, RoofKind::Rack(_));

        others
            .filter(|other| other.id != self.id && other.face == self.face)
            .filter(|other| rack(&self.object) == rack(&other.object))
            .filter(|other| {
                let chimneys = matches!(
                    (&*self.object, &*other.object),
                    (RoofKind::Chimney(_), RoofKind::Chimney(_))
                );
                let theirs = bounds(frame, &other.footprint(frame));
                let crossing = |[low, high]: [f64; 2], [other_low, other_high]: [f64; 2]| {
                    low < other_high - NEAR && other_low < high - NEAR
                };

                !chimneys
                    && crossing([mine[0][0], mine[1][0]], [theirs[0][0], theirs[1][0]])
                    && crossing([mine[0][1], mine[1][1]], [theirs[0][1], theirs[1][1]])
            })
            .map(|other| other.id)
            .collect()
    }

    /// Its footprint's corners, from its own lower left, counter-clockwise seen from above.
    pub fn footprint(&self, frame: &Frame) -> [Flat; 4] {
        match &*self.object {
            RoofKind::Chimney(chimney) => chimney.footprint(frame, self.centre),
            RoofKind::Window(window) => window.pane().footprint(frame, self.centre),
            RoofKind::ExistingPv(field) => field.pane().footprint(frame, self.centre),
            RoofKind::Rack(rack) => rack.pane().footprint(frame, self.centre),
        }
    }
}

/// Whether `object` has the sizes its kind needs, wherever it lies: one without could not have
/// been added.
pub fn sound(object: &RoofKind) -> bool {
    match object {
        RoofKind::Chimney(chimney) => chimney.sized(),
        RoofKind::Window(window) => window.sized(),
        RoofKind::ExistingPv(field) => field.sized(),
        RoofKind::Rack(rack) => rack.sized(),
    }
}

/// A roof window of the sizes `sized`, width and length, each left out its usual one.
pub fn window(sized: [Option<f64>; 2]) -> RoofKind {
    let ([width, length], [wide, long]) = (sized, roof_window::USUAL);

    RoofKind::Window(Window {
        width: width.unwrap_or(wide),
        length: length.unwrap_or(long),
        turn: 0.0,
    })
}

/// Existing PV of the sizes `width` and `length`.
pub const fn existing_pv(width: f64, length: f64) -> RoofKind {
    RoofKind::ExistingPv(ExistingPv { width, length })
}

/// A roof chimney of the sizes `sized`, width, depth and height, each left out its usual one.
pub fn chimney(sized: [Option<f64>; 3]) -> RoofKind {
    let ([width, depth, height], [wide, deep, high]) = (sized, chimney::USUAL);

    RoofKind::Chimney(Chimney {
        width: width.unwrap_or(wide),
        depth: depth.unwrap_or(deep),
        height: height.unwrap_or(high),
        turn: 0.0,
    })
}

/// The frame of the face `face` of `part` in `building`; none where the part or the face is
/// gone.
pub fn frame_of(building: &Building, part: Id, face: Id) -> Option<Frame> {
    let part = building.parts.iter().find(|own| own.id == part)?;

    Frame::on(part, &roof::of(building, part), face)
}

/// What the engine reads of `lying`, on `frame` where its face still lies.
pub fn derived(frame: Option<&Frame>, lying: &Lying, needs_new_place: bool) -> Derived {
    match &*lying.object {
        &RoofKind::Chimney(Chimney {
            width,
            depth,
            height,
            turn,
        }) => {
            let footing = frame.map(|frame| {
                let chimney = Chimney {
                    width,
                    depth,
                    height,
                    turn,
                };

                chimney.footing(frame, lying.centre)
            });

            Derived::RoofChimney {
                part: lying.part,
                face: lying.face,
                centre: lying.centre,
                width,
                depth,
                height,
                turn,
                footing: footing.map(|(foot, _)| foot),
                top: footing.map(|(_, top)| top),
                needs_new_place,
            }
        }
        RoofKind::Window(window) => Derived::RoofWindow {
            part: lying.part,
            face: lying.face,
            centre: lying.centre,
            width: window.width,
            length: window.length,
            turn: window.turn,
            footing: frame.map(|frame| window.pane().footing(frame, lying.centre, 0.0)),
            needs_new_place,
        },
        RoofKind::ExistingPv(field) => Derived::ExistingPv {
            part: lying.part,
            face: lying.face,
            centre: lying.centre,
            width: field.width,
            length: field.length,
            footing: frame.map(|frame| field.pane().footing(frame, lying.centre, 0.0)),
            needs_new_place,
        },
        RoofKind::Rack(rack) => racked(frame, lying, rack, needs_new_place),
    }
}

/// What the engine reads of the rack field `lying`, on `frame` where its face still lies.
fn racked(frame: Option<&Frame>, lying: &Lying, rack: &Rack, needs_new_place: bool) -> Derived {
    Derived::RackField {
        part: Some(lying.part),
        face: Some(lying.face),
        centre: lying.centre,
        width: rack.width,
        length: rack.length,
        turn: rack.turn,
        module_type: rack.module_type,
        tilt: rack.tilt,
        spacing: rack.spacing,
        orientation: rack.orientation,
        back_to_back: rack.back_to_back,
        modules: rack.modules.clone(),
        azimuth: frame.map(|frame| rack.azimuth(frame)),
        footing: frame.map(|frame| rack.pane().footing(frame, lying.centre, 0.0)),
        needs_new_place,
    }
}

/// `lying` as it is drawn on `frame`.
pub fn drawn(frame: &Frame, lying: &Lying) -> Mesh {
    match &*lying.object {
        RoofKind::Chimney(chimney) => chimney.drawn(frame, lying.centre),
        RoofKind::Window(window) => window.drawn(frame, lying.centre),
        RoofKind::ExistingPv(field) => field.drawn(frame, lying.centre),
        // Its modules are drawn as every module is; its frame is not drawn yet.
        RoofKind::Rack(_) => Mesh::default(),
    }
}

/// The shading faces of `lying` on `frame` (ADR 35 *Physics*): an explicit allow-list by kind,
/// which the compiler demands an arm of for any kind added later. A rack field's frame shades
/// nothing: its modules shade, each under its own id, where the scene's holdings are read
/// (`Holding::shading`).
pub fn shading(frame: &Frame, lying: &Lying) -> Vec<Vec<[f64; 3]>> {
    match &*lying.object {
        RoofKind::Chimney(chimney) => chimney
            .faces(frame, lying.centre)
            .into_iter()
            .map(Vec::from)
            .collect(),
        RoofKind::Window(_) | RoofKind::ExistingPv(_) | RoofKind::Rack(_) => Vec::new(),
    }
}

/// What kind of element `object` is listed as.
pub const fn listed(object: &RoofKind) -> Kind {
    match object {
        RoofKind::Chimney(_) => Kind::RoofChimney,
        RoofKind::Window(_) => Kind::RoofWindow,
        RoofKind::ExistingPv(_) => Kind::ExistingPv,
        RoofKind::Rack(_) => Kind::RackField,
    }
}

/// Of `ids`, the roof items of a kind in `scene`: an operation that takes them takes them alone.
pub fn among(scene: &Scene, ids: &[Id]) -> Vec<Id> {
    ids.iter().copied().filter(|&id| holds(scene, id)).collect()
}

/// Whether `id` is a roof item of a kind in `scene`.
pub fn holds(scene: &Scene, id: Id) -> bool {
    let mut items = scene.buildings.iter().flat_map(|building| &building.items);

    items.any(|item| item.id() == id && Lying::of(item).is_some())
}

/// Metres a new roof item keeps from the others on its face where it takes a free place, and the
/// steps that place is looked for in.
const APART: f64 = 0.2;
const STEP: f64 = 0.1;

/// The free place for `lying` on `frame` nearest `near`: where its rule holds, apart from the
/// other roof items of its face and off the parts standing on it. Of places as near, the lower
/// up the face, then the further left.
pub fn free(building: &Building, frame: &Frame, lying: &Lying, near: Flat) -> Option<Flat> {
    let steps = steps(frame, near);
    let mut places: Vec<(i32, i32)> = (-steps..=steps)
        .flat_map(|across| (-steps..=steps).map(move |up| (across, up)))
        .collect();

    places.sort_by_key(|&(across, up)| (across * across + up * up, up, across));

    places.into_iter().find_map(|(across, up)| {
        let at = frame.place(near, [f64::from(across) * STEP, f64::from(up) * STEP]);

        clear_at(building, frame, lying, at)
    })
}

/// The first free place for `lying` to its right on `frame`, as [`free`] judges it.
pub fn right(building: &Building, frame: &Frame, lying: &Lying) -> Option<Flat> {
    (1..=steps(frame, lying.centre)).find_map(|step| {
        let at = frame.place(lying.centre, [f64::from(step) * STEP, 0.0]);

        clear_at(building, frame, lying, at)
    })
}

/// How many steps reach from `at` to the farthest of `frame`, and one more.
fn steps(frame: &Frame, at: Flat) -> i32 {
    #[expect(
        clippy::cast_possible_truncation,
        reason = "a face's reach in steps is a few hundred"
    )]
    let steps = (frame.reach(at) / STEP).ceil() as i32;

    steps + 1
}

/// `at`, where `lying` moved there lies clear on `frame`, as [`free`] judges it.
fn clear_at(building: &Building, frame: &Frame, lying: &Lying, at: Flat) -> Option<Flat> {
    let moved = Lying {
        centre: at,
        ..lying.clone()
    };

    clear(building, frame, &moved).then_some(at)
}

/// Whether `lying` lies on `frame` by its rule, apart from the other roof items of its face and
/// off the parts standing on it.
fn clear(building: &Building, frame: &Frame, lying: &Lying) -> bool {
    if lying.broken(building, frame).is_some() {
        return false;
    }

    let mine = bounds(frame, &lying.footprint(frame));
    let others = building.items.iter().filter_map(Lying::of);
    let mut beside = others.filter(|other| other.id != lying.id && other.face == lying.face);
    let apart = beside.all(|other| {
        let theirs = bounds(frame, &other.footprint(frame));

        mine[0][0] >= theirs[1][0] + APART
            || theirs[0][0] >= mine[1][0] + APART
            || mine[0][1] >= theirs[1][1] + APART
            || theirs[0][1] >= mine[1][1] + APART
    });
    let footprint = lying.footprint(frame);
    let mut stood = building
        .parts
        .iter()
        .filter(|part| part.standing == crate::Standing::Face(lying.face));

    apart && stood.all(|part| !roof::overlaps(&footprint, &part.corners(building)))
}

/// The lower left and upper right, across and up `frame`, of what `corners` cover: the box
/// round them that keeps other items off (ADR 35).
fn bounds(frame: &Frame, corners: &[Flat]) -> [Flat; 2] {
    let local = corners.iter().map(|&at| frame.local([0.0, 0.0], at));

    local.fold(
        [[f64::MAX; 2], [f64::MIN; 2]],
        |[low, high], [across, up]| {
            [
                [low[0].min(across), low[1].min(up)],
                [high[0].max(across), high[1].max(up)],
            ]
        },
    )
}

/// An edit of a roof item of a kind.
#[derive(Clone, Copy, Debug)]
pub enum Change {
    /// Moved by a plan offset.
    Moved(Flat),
    /// Turned in its face, degrees clockwise seen from above.
    Turned(f64),
    /// Its width: its right side goes, its left stays.
    Width(f64),
    /// Its depth: its upper side goes, its lower stays.
    Depth(f64),
    /// Its height: its top goes.
    Height(f64),
    /// A window's length up the roof: its upper side goes, its lower stays.
    Length(f64),
}

impl Change {
    /// The same change, a `share` of the way from none to it.
    fn part(self, share: f64, lying: &Lying) -> Self {
        // Its width, its depth or length, and its height, as far as its kind has them.
        let now = match &*lying.object {
            RoofKind::Chimney(chimney) => [chimney.width, chimney.depth, chimney.height],
            &RoofKind::Window(Window { width, length, .. })
            | &RoofKind::ExistingPv(ExistingPv { width, length }) => [width, length, 0.0],
            RoofKind::Rack(rack) => [rack.width, rack.length, 0.0],
        };
        let toward = |from: f64, to: f64| from + share * (to - from);

        match self {
            Self::Moved([x, z]) => Self::Moved([x * share, z * share]),
            Self::Turned(angle) => Self::Turned(angle * share),
            Self::Width(value) => Self::Width(toward(now[0], value)),
            Self::Depth(value) => Self::Depth(toward(now[1], value)),
            Self::Height(value) => Self::Height(toward(now[2], value)),
            Self::Length(value) => Self::Length(toward(now[1], value)),
        }
    }
}

/// `lying` changed as `change` says, on `frame`; none where its kind takes no such change: a
/// chimney is moved, turned and sized by its width, depth and height, a window moved, turned and
/// sized by its width and length, and existing PV stays as it was added.
fn changed<'a>(frame: &Frame, lying: &Lying<'a>, change: Change) -> Option<Lying<'a>> {
    let (centre, object) = match &*lying.object {
        &RoofKind::Chimney(chimney) => chimney_changed(frame, lying.centre, chimney, change)?,
        &RoofKind::Window(window) => window_changed(frame, lying.centre, window, change)?,
        RoofKind::ExistingPv(_) => return None,
        RoofKind::Rack(rack) => rack_changed(frame, lying.centre, rack, change)?,
    };

    Some(Lying {
        centre,
        object: Cow::Owned(object),
        ..lying.clone()
    })
}

/// A rack field about `centre` changed as `change` says, on `frame`: moved, turned about its
/// centre, or sized by its width or its length, its anchor corner staying; its modules are made
/// again after a size.
fn rack_changed(
    frame: &Frame,
    centre: Flat,
    rack: &Rack,
    change: Change,
) -> Option<(Flat, RoofKind)> {
    let grown = |own: Flat| shifted(centre, rack.pane().plan(frame, own));
    let (centre, rack) = match change {
        Change::Moved(by) => (shifted(centre, by), rack.clone()),
        Change::Turned(angle) => (
            centre,
            Rack {
                turn: rack.turn + angle,
                ..rack.clone()
            },
        ),
        Change::Width(width) => (
            grown([(width - rack.width) / 2.0, 0.0]),
            Rack {
                width,
                ..rack.clone()
            },
        ),
        Change::Length(length) => (
            grown([0.0, (length - rack.length) / 2.0]),
            Rack {
                length,
                ..rack.clone()
            },
        ),
        Change::Depth(_) | Change::Height(_) => return None,
    };

    Some((centre, RoofKind::Rack(rack)))
}

/// `centre` moved by a plan offset.
const fn shifted(centre: Flat, [x, z]: Flat) -> Flat {
    [centre[0] + x, centre[1] + z]
}

/// A roof window about `centre` changed as `change` says, on `frame`: moved, turned, or sized by
/// its width or its length; none for a depth or a height, which it has not.
fn window_changed(
    frame: &Frame,
    centre: Flat,
    window: Window,
    change: Change,
) -> Option<(Flat, RoofKind)> {
    // The middle goes half the growth along the pane's own axis, as it stands on the roof.
    let grown = |own: Flat| shifted(centre, window.pane().plan(frame, own));
    let (centre, window) = match change {
        Change::Moved(by) => (shifted(centre, by), window),
        Change::Turned(angle) => (
            centre,
            Window {
                turn: window.turn + angle,
                ..window
            },
        ),
        Change::Width(width) => (
            grown([(width - window.width) / 2.0, 0.0]),
            Window { width, ..window },
        ),
        Change::Length(length) => (
            grown([0.0, (length - window.length) / 2.0]),
            Window { length, ..window },
        ),
        Change::Depth(_) | Change::Height(_) => return None,
    };

    Some((centre, RoofKind::Window(window)))
}

/// A roof chimney about `centre` changed as `change` says, on `frame`: moved, turned, or sized
/// by its width, depth or height; none for a length, which it has not.
fn chimney_changed(
    frame: &Frame,
    centre: Flat,
    chimney: Chimney,
    change: Change,
) -> Option<(Flat, RoofKind)> {
    let [across, up] = chimney.axes(frame);
    let grown = |[x, z]: Flat, by: f64| shifted(centre, [x * by / 2.0, z * by / 2.0]);
    let (centre, chimney) = match change {
        Change::Moved(by) => (shifted(centre, by), chimney),
        Change::Turned(angle) => (
            centre,
            Chimney {
                turn: chimney.turn + angle,
                ..chimney
            },
        ),
        Change::Width(width) => (
            grown(across, width - chimney.width),
            Chimney { width, ..chimney },
        ),
        Change::Depth(depth) => (
            grown(up, depth - chimney.depth),
            Chimney { depth, ..chimney },
        ),
        Change::Height(height) => (centre, Chimney { height, ..chimney }),
        Change::Length(_) => return None,
    };

    Some((centre, RoofKind::Chimney(chimney)))
}

/// Changes the roof item `id` as `change` says. `keeping`, a drag's preview: a move stops at its
/// face's edge and slides along it, and a size stops where it would leave its face, never under
/// [`chimney::SMALLEST`]; one already off its face goes where it is taken.
///
/// # Errors
/// Where its face is gone, or it breaks its kind's rule: the item, then its face.
pub fn change(scene: &mut Scene, id: Id, change: Change, keeping: bool) -> Result<(), Refusal> {
    let known = scene.ids().contains(&id);
    let found = scene.buildings.iter_mut().find_map(|building| {
        let at = building.items.iter().position(|item| item.id() == id)?;
        let lying = Lying::of(building.items.get(at)?)?.owned();

        Some((building, at, lying))
    });
    let (building, at, lying) = found.ok_or_else(|| Refusal::missing(known, id))?;
    // The item first, then what is in its way.
    let refused = |refusal: Refusal| Refusal {
        code: refusal.code,
        ids: [vec![id], refusal.ids].concat(),
    };
    // Its face gone, it is placed again, not moved.
    let frame = frame_of(building, lying.part, lying.face).ok_or_else(|| {
        refused(Refusal {
            code: Code::OffFace,
            ids: vec![lying.face],
        })
    })?;
    let change = if keeping { floored(change) } else { change };
    let moved = changed(&frame, &lying, change).ok_or_else(|| Refusal {
        code: Code::WrongKind,
        ids: vec![id],
    })?;
    let rack = matches!(&*moved.object, RoofKind::Rack(_));
    // A rack field is kept nowhere but where it stands: a drag keeps its last valid place.
    let moved = if keeping && !rack {
        kept(building, &frame, &lying, change, moved)
    } else {
        moved
    };

    if let Some(item) = building.items.get_mut(at) {
        *item = moved.item();
    }

    // A rack field stands by its own rule; sized, once its modules are made again.
    if rack {
        return match change {
            Change::Moved(_) | Change::Turned(_) => crate::modules::racked::stands(scene, id),
            Change::Width(_) | Change::Length(_) | Change::Depth(_) | Change::Height(_) => Ok(()),
        };
    }

    // Dragged from off its face, it goes where it is taken, so that it can be taken back on.
    let off = keeping && lying.broken(building, &frame).is_some();

    match moved.broken(building, &frame) {
        Some(refusal) if !off || refusal.code == Code::InvalidNumber => Err(refused(refusal)),
        _ => Ok(()),
    }
}

/// A drag's size, never under the smallest.
const fn floored(change: Change) -> Change {
    match change {
        Change::Width(value) => Change::Width(value.max(chimney::SMALLEST)),
        Change::Depth(value) => Change::Depth(value.max(chimney::SMALLEST)),
        Change::Height(value) => Change::Height(value.max(chimney::SMALLEST)),
        Change::Length(value) => Change::Length(value.max(chimney::SMALLEST)),
        Change::Moved(_) | Change::Turned(_) => change,
    }
}

/// How many halvings a kept drag searches for the last place that holds: far finer than a
/// nanometre on a house.
const HALVINGS: u32 = 60;

/// `moved`, or where `lying` changed by `change` stops before leaving its face: a move then
/// slides the rest of the way along the face's across and up. One already off its face goes as
/// it is changed.
fn kept<'a>(
    building: &Building,
    frame: &Frame,
    lying: &Lying<'a>,
    change: Change,
    moved: Lying<'a>,
) -> Lying<'a> {
    if moved.broken(building, frame).is_none() || lying.broken(building, frame).is_some() {
        return moved;
    }

    // Each search lets the footprint off the face by no more than it already is, and a
    // sliver: what it reaches lies on the face, not on its edge's nanometre, so that it slides
    // along the edge from there.
    let farthest = |from: &Lying<'a>, change: Change| {
        let limit = frame.off(&from.footprint(frame)) + SLIVER;
        let holds = |lying: &Lying| {
            lying.broken(building, frame).is_none() && frame.off(&lying.footprint(frame)) <= limit
        };
        // Its kind took the change once, so it takes each part of it.
        let done = |share: f64| {
            changed(frame, from, change.part(share, from)).unwrap_or_else(|| from.clone())
        };
        let (mut low, mut high) = (0.0, 1.0);

        for _ in 0..HALVINGS {
            let middle = f64::midpoint(low, high);

            if holds(&done(middle)) {
                low = middle;
            } else {
                high = middle;
            }
        }

        done(low)
    };
    let reached = farthest(lying, change);
    let Change::Moved(_) = change else {
        return reached;
    };
    let [across, up] = frame.local(reached.centre, moved.centre);
    let slid = farthest(
        &reached,
        Change::Moved(frame.place([0.0, 0.0], [across, 0.0])),
    );

    farthest(&slid, Change::Moved(frame.place([0.0, 0.0], [0.0, up])))
}

/// The roof item `id`'s copy: in the first free place to its right on its face, else the free
/// place nearest the face's middle (ADR 31).
///
/// # Errors
/// Where it has no face, or its face no room.
pub fn copied<'a>(building: &Building, lying: &Lying<'a>, id: Id) -> Result<Lying<'a>, Refusal> {
    let frame = frame_of(building, lying.part, lying.face).ok_or_else(|| Refusal {
        code: Code::OffFace,
        ids: vec![lying.id, lying.face],
    })?;
    // Existing PV is not copied.
    if let RoofKind::ExistingPv(_) | RoofKind::Rack(_) = &*lying.object {
        return Err(Refusal {
            code: Code::WrongKind,
            ids: vec![lying.id],
        });
    }

    let copy = Lying {
        id,
        ..lying.clone()
    };
    let place =
        right(building, &frame, &copy).or_else(|| free(building, &frame, &copy, frame.middle()));
    let centre = place.ok_or_else(|| Refusal {
        code: Code::NoRoom,
        ids: vec![lying.face],
    })?;

    Ok(Lying { centre, ..copy })
}
