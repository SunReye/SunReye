//! A rack field's modules (ADR 35 *Racks*, #987): whether its rectangle stands where it lies, and
//! its module grid made from its recipe.

use super::fit::Bed;
use super::{ModuleType, Orientation, datasheet};
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::Lying;
use crate::items::rack::{PAIRED_TILT, Rack, Stance, TILT, spaced};
use crate::roof::Frame;
use crate::scene::{Building, Item, RoofKind, Scene};
use crate::{Code, Id, Refusal};
use crate::{devices, strings};

/// How a module of `rack` stands, its type among `types`; none where the type is gone.
pub fn stance(rack: &Rack, types: &[ModuleType]) -> Option<Stance> {
    let datasheet = datasheet(types, rack.module_type)?;

    Some(Stance::of(datasheet, rack.orientation, rack.tilt))
}

/// Why the rack field `lying` does not stand on its face's `frame` in `building`; none where it
/// does. By its recipe first, then what lies on the face: its face where it is pitched, or its
/// rectangle off it or across its setback, the rack fields or modules it overlaps; then each of
/// its modules, the roof items and the parts it stands on.
pub fn judged(
    building: &Building,
    types: &[ModuleType],
    lying: &Lying,
    frame: &Frame,
) -> Option<Refusal> {
    let RoofKind::Rack(rack) = &*lying.object else {
        return lying.broken(building, frame);
    };
    let Some(stance) = stance(rack, types) else {
        return Some(Refusal {
            code: Code::UnknownId,
            ids: vec![rack.module_type],
        });
    };

    if let Some(code) = rack.broken(frame, lying.centre, stance) {
        // A number names nothing; a face that does not hold it, the face.
        let ids = if matches!(
            code,
            Code::InvalidNumber | Code::RowsTouch | Code::TooManyModules
        ) {
            Vec::new()
        } else {
            vec![lying.face]
        };

        return Some(Refusal { code, ids });
    }

    if let Some(refusal) = lying.broken(building, frame) {
        return Some(refusal);
    }

    let Some(bed) = Bed::of(building, (lying.part, lying.face), types, |_| true) else {
        return Some(Refusal {
            code: Code::OffFace,
            ids: vec![lying.face],
        });
    };
    let footprint = lying.footprint(frame);

    if let Some(refusal) = bed
        .edged(&footprint)
        .or_else(|| bed.overlapping(&footprint))
    {
        return Some(refusal);
    }

    let mut under: Vec<Id> = covered(building, &bed, (rack, lying.centre), frame, stance)
        .into_iter()
        .flat_map(|(_, under)| under)
        .collect();

    under.sort_unstable();
    under.dedup();

    let (parts, items): (Vec<Id>, Vec<Id>) = under
        .into_iter()
        .partition(|&id| building.parts.iter().any(|part| part.id == id));
    let refused = |code, ids: Vec<Id>| (!ids.is_empty()).then_some(Refusal { code, ids });

    refused(Code::OverlappingRoofItem, items).or_else(|| refused(Code::CrossedSetback, parts))
}

/// Each present module of `rack` about `centre` on `frame`, of modules standing `stance`, that
/// roof items or parts on `bed` cover, with their ids; rack fields are judged as a whole.
fn covered(
    building: &Building,
    bed: &Bed,
    (rack, centre): (&Rack, Flat),
    frame: &Frame,
    stance: Stance,
) -> Vec<(Id, Vec<Id>)> {
    let rows = rack.rows(frame, centre);
    let racked = |id: Id| {
        building
            .items
            .iter()
            .any(|item| item.id() == id && item.rack().is_some())
    };

    // Nothing but rack fields on the face: no module is covered, and a drag frame is spared
    // judging each (the cap, ADR 35).
    if !bed.holds_any(|id| !racked(id)) {
        return Vec::new();
    }

    let places = rack.modules.iter().enumerate().flat_map(|(row, ids)| {
        ids.iter()
            .enumerate()
            .filter_map(move |(column, &id)| Some((id?, [row, column])))
    });

    places
        .filter_map(|(id, place)| {
            let (at, back) = rack.place(stance, place);
            let footprint = rows.footprint(at, [stance.across, stance.long], back);
            let under: Vec<Id> = bed
                .crowding(&footprint)
                .into_iter()
                .filter(|&other| !racked(other))
                .collect();

            (!under.is_empty()).then_some((id, under))
        })
        .collect()
}

/// Leaves out the places of the modules of `building`'s rack fields that a roof item or a part
/// covers (ADR 35 *Racks*): what is put onto a rack field takes the modules it stands on.
pub fn uncovered(building: &mut Building, types: &[ModuleType]) {
    let covered: Vec<Id> = building
        .items
        .iter()
        .filter_map(Lying::of)
        .filter_map(|lying| {
            let RoofKind::Rack(rack) = &*lying.object else {
                return None;
            };
            let frame = crate::items::lying::frame_of(building, lying.part, lying.face)?;
            let bed = Bed::of(building, (lying.part, lying.face), types, |_| true)?;

            Some(covered(
                building,
                &bed,
                (rack, lying.centre),
                &frame,
                stance(rack, types)?,
            ))
        })
        .flatten()
        .map(|(id, _)| id)
        .collect();

    if covered.is_empty() {
        return;
    }

    let racks = building.items.iter_mut().filter_map(Item::rack_mut);

    for place in racks.flat_map(|rack| rack.modules.iter_mut().flatten()) {
        if place.is_some_and(|id| covered.contains(&id)) {
            *place = None;
        }
    }
}

/// Why the rack field `rack` does not stand on the ground about `centre` in `scene`; none where
/// it does: its recipe on level ground, then a building's wall line (ADR 35 *Racks*). It has no
/// setback and keeps off nothing else.
pub fn judged_on_ground(scene: &Scene, rack: &Rack, centre: Flat) -> Option<Refusal> {
    let Some(stance) = stance(rack, &scene.module_types) else {
        return Some(Refusal {
            code: Code::UnknownId,
            ids: vec![rack.module_type],
        });
    };

    if let Some(code) = rack.broken_on_ground(centre, stance) {
        return Some(Refusal {
            code,
            ids: Vec::new(),
        });
    }

    let inside = crate::ground::rack_stood_in(scene, rack, centre);

    (!inside.is_empty()).then_some(Refusal {
        code: Code::InsideBuilding,
        ids: inside,
    })
}

/// `rack`'s module grid for its recipe with modules standing `stance`: each place that `kept`
/// held keeps its id, or stays left out, row and column alike, and each new one takes `next`'s.
pub fn grid(
    rack: &Rack,
    stance: Stance,
    kept: &[Vec<Option<Id>>],
    next: &mut dyn FnMut() -> Id,
) -> Vec<Vec<Option<Id>>> {
    let [columns, rows] = rack.counts(stance);

    (0..rows)
        .map(|row| {
            (0..columns)
                .map(|column| {
                    let held = kept.get(row).and_then(|ids| ids.get(column));

                    held.copied().unwrap_or_else(|| Some(next()))
                })
                .collect()
        })
        .collect()
}

/// The rack field `id` of `scene`, on a roof face or on the ground; none where `id` is none.
pub fn rack_of(scene: &Scene, id: Id) -> Option<&Rack> {
    let roofed = scene
        .buildings
        .iter()
        .flat_map(|building| &building.items)
        .filter(|item| item.id() == id)
        .find_map(Item::rack);
    let grounded = scene.ground.iter().find_map(|on| match on {
        OnGround::RackField { id: own, rack, .. } if *own == id => Some(rack),
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. }
        | OnGround::Equipment(_)
        | OnGround::RackField { .. } => None,
    });

    roofed.or(grounded)
}

/// Makes the module grid of the rack field `id` in `scene` again from its recipe, after its
/// rectangle was sized: each place it held keeps its id, each new one takes one of `fresh`, and
/// the modules that go leave their strings and devices. Refused where it then does not stand.
///
/// # Errors
/// As [`judged`]: the rack field, then what is in its way.
pub fn regrown(scene: &mut Scene, id: Id, fresh: &mut dyn FnMut() -> Id) -> Result<(), Refusal> {
    if let Some(grounded) = regrown_on_ground(scene, id, fresh) {
        return grounded;
    }

    let Scene {
        buildings,
        module_types,
        ..
    } = scene;
    let found = buildings.iter_mut().find_map(|building| {
        let at = building.items.iter().position(|item| item.id() == id)?;

        Some((building, at))
    });
    let Some((building, at)) = found else {
        return Ok(());
    };
    let Some(rack) = building.items.get_mut(at).and_then(Item::rack_mut) else {
        return Ok(());
    };
    let Some(stance) = stance(rack, module_types) else {
        return Ok(());
    };
    let kept = std::mem::take(&mut rack.modules);

    rack.modules = grid(rack, stance, &kept, fresh);

    let lying = building.items.get(at).and_then(Lying::of);
    let frame = lying
        .as_ref()
        .and_then(|lying| crate::items::lying::frame_of(building, lying.part, lying.face));
    let refusal = lying
        .zip(frame)
        .and_then(|(lying, frame)| judged(building, module_types, &lying, &frame));

    strings::forget_lost_modules(scene);
    devices::forget_lost_modules(scene);

    refusal.map_or(Ok(()), |refusal| {
        Err(Refusal {
            code: refusal.code,
            ids: [vec![id], refusal.ids].concat(),
        })
    })
}

/// Rows single or back to back, and the tilt and spacing sent with the switch.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pairing {
    pub pairs: bool,
    pub tilt: Option<f64>,
    pub spacing: Option<f64>,
}

/// A change of a rack field's recipe (ADR 35 *Racks*, #988), as `set` takes it.
#[derive(Clone, Debug, PartialEq)]
pub enum Recipe {
    ModuleType(Id),
    Tilt(f64),
    Spacing(f64),
    Orientation(Orientation),
    BackToBack(Pairing),
    /// The places left out, each its row and column: every other place holds a module.
    LeftOut(Vec<[usize; 2]>),
}

/// Changes the recipe of the rack field `id` in `scene` as `recipe` says and makes its grid
/// again: each place whose row and column stay keeps its id or stays left out, and each new one
/// takes one from `next`. Not a rack field: nothing.
///
/// # Errors
/// `invalid_number` naming it for a left-out place past its grid, `unknown_id` for a module
/// type the document lacks, `too_many_modules`, and what [`judged`] finds, naming it first.
pub fn reset(
    scene: &mut Scene,
    id: Id,
    recipe: &Recipe,
    next: &mut dyn FnMut() -> Id,
) -> Result<(), Refusal> {
    let Some(rack) = rack_of(scene, id) else {
        return Ok(());
    };
    let mut rack = rack.clone();
    let refused = |code| Refusal {
        code,
        ids: vec![id],
    };

    if let Recipe::LeftOut(places) = recipe {
        let fits = |&[row, column]: &[usize; 2]| {
            rack.modules.get(row).is_some_and(|ids| column < ids.len())
        };

        if !places.iter().all(fits) {
            return Err(refused(Code::InvalidNumber));
        }

        for (row, ids) in rack.modules.iter_mut().enumerate() {
            for (column, place) in ids.iter_mut().enumerate() {
                *place =
                    (!places.contains(&[row, column])).then(|| place.unwrap_or_else(&mut *next));
            }
        }
    } else {
        let switched = recipe.applied(&mut rack);
        let stance = stance(&rack, &scene.module_types).ok_or_else(|| {
            Refusal::missing(scene.ids().contains(&rack.module_type), rack.module_type)
        })?;

        // A switch of rows makes the spacing its own, unless one came with it.
        if let (true, Recipe::BackToBack(Pairing { spacing: None, .. })) = (switched, recipe) {
            rack.spacing = spaced(stance, rack.back_to_back);
        }

        if rack.crowded(stance) {
            return Err(refused(Code::TooManyModules));
        }

        let kept = std::mem::take(&mut rack.modules);

        rack.modules = grid(&rack, stance, &kept, next);
    }

    if let Some((_, item)) = racks_mut(scene).find(|(own, _)| *own == id) {
        *item = rack;
    }

    stands(scene, id)
}

/// Every rack field of `scene` with its id, on roof faces, then on the ground.
fn racks_mut(scene: &mut Scene) -> impl Iterator<Item = (Id, &mut Rack)> {
    let Scene {
        buildings, ground, ..
    } = scene;
    let roofed = buildings
        .iter_mut()
        .flat_map(|building| &mut building.items);
    let roofed = roofed.filter_map(|item| {
        let id = item.id();

        item.rack_mut().map(|rack| (id, rack))
    });
    let grounded = ground.iter_mut().filter_map(|on| match on {
        OnGround::RackField { id, rack, .. } => Some((*id, rack)),
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. }
        | OnGround::Equipment(_) => None,
    });

    roofed.chain(grounded)
}

impl Recipe {
    /// `rack` with this change of its recipe, its grid as it was; whether it switched its rows
    /// between single and back to back, which sets its tilt (a spacing is made once its
    /// stance is known).
    fn applied(&self, rack: &mut Rack) -> bool {
        match *self {
            Self::ModuleType(module_type) => rack.module_type = module_type,
            Self::Tilt(tilt) => rack.tilt = tilt,
            Self::Spacing(spacing) => rack.spacing = spacing,
            Self::Orientation(orientation) => rack.orientation = orientation,
            Self::BackToBack(pairing) => return pairing.applied(rack),
            Self::LeftOut(_) => {}
        }

        false
    }
}

impl Pairing {
    /// Whether the tilt and spacing sent, if any, are a rack's numbers.
    pub fn sized(self) -> bool {
        self.tilt.is_none_or(crate::strings::ranges::tilt)
            && self
                .spacing
                .is_none_or(|spacing| spacing.is_finite() && spacing > 0.0)
    }

    /// `rack` with its rows as this says; whether that switched them.
    fn applied(self, rack: &mut Rack) -> bool {
        let switched = rack.back_to_back != self.pairs;

        rack.back_to_back = self.pairs;

        if switched {
            rack.tilt = if self.pairs { PAIRED_TILT } else { TILT };
        }

        rack.tilt = self.tilt.unwrap_or(rack.tilt);
        rack.spacing = self.spacing.unwrap_or(rack.spacing);

        switched
    }
}

/// Refuses the rack field `id` of `scene` where it does not stand, naming it first; nothing for
/// anything else.
///
/// # Errors
/// What [`judged`] finds.
pub fn stands(scene: &Scene, id: Id) -> Result<(), Refusal> {
    let named = |refusal: Refusal| Refusal {
        code: refusal.code,
        ids: [vec![id], refusal.ids].concat(),
    };
    let grounded = scene.ground.iter().find_map(|on| match on {
        OnGround::RackField {
            id: own,
            rack,
            centre,
        } if *own == id => Some((rack, *centre)),
        OnGround::Obstacle { .. }
        | OnGround::GroundSurface { .. }
        | OnGround::CarPlace { .. }
        | OnGround::Fence { .. }
        | OnGround::Equipment(_)
        | OnGround::RackField { .. } => None,
    });

    if let Some((rack, centre)) = grounded {
        return judged_on_ground(scene, rack, centre).map_or(Ok(()), |refusal| Err(named(refusal)));
    }

    let found = scene.buildings.iter().find_map(|building| {
        let item = building.items.iter().find(|item| item.id() == id)?;

        item.rack().map(|_| (building, Lying::of(item)))
    });
    let Some((building, Some(lying))) = found else {
        return Ok(());
    };
    let Some(frame) = crate::items::lying::frame_of(building, lying.part, lying.face) else {
        return Err(Refusal {
            code: Code::OffFace,
            ids: vec![id, lying.face],
        });
    };

    judged(building, &scene.module_types, &lying, &frame)
        .map_or(Ok(()), |refusal| Err(named(refusal)))
}

/// Leaves out the places of the racked modules among `ids` in `scene` (ADR 35 *Racks*): each
/// rack field keeps the place, empty. Answers the ids left out.
pub fn leave_out(scene: &mut Scene, ids: &[Id]) -> Vec<Id> {
    let places = racks_mut(scene).flat_map(|(_, rack)| rack.modules.iter_mut().flatten());
    let mut left = Vec::new();

    for place in places {
        if let Some(id) = place.filter(|id| ids.contains(id)) {
            *place = None;
            left.push(id);
        }
    }

    left
}

/// [`regrown`] for the rack field `id` where it stands on the ground, judged by [`judged_on_ground`];
/// none where it does not.
fn regrown_on_ground(
    scene: &mut Scene,
    id: Id,
    fresh: &mut dyn FnMut() -> Id,
) -> Option<Result<(), Refusal>> {
    let Scene {
        ground,
        module_types,
        ..
    } = scene;
    let on = ground.iter_mut().find(|on| on.id() == id)?;
    let OnGround::RackField { rack, centre, .. } = on else {
        return None;
    };
    let Some(stance) = stance(rack, module_types) else {
        return Some(Ok(()));
    };
    let kept = std::mem::take(&mut rack.modules);

    rack.modules = grid(rack, stance, &kept, fresh);

    let (rack, centre) = (rack.clone(), *centre);

    strings::forget_lost_modules(scene);
    devices::forget_lost_modules(scene);

    Some(
        judged_on_ground(scene, &rack, centre).map_or(Ok(()), |refusal| {
            Err(Refusal {
                code: refusal.code,
                ids: [vec![id], refusal.ids].concat(),
            })
        }),
    )
}

/// How many places `rack`'s recipe makes beyond those its grid holds, of modules standing
/// `stance`: the ids a [`regrown`] takes.
pub fn new_places(rack: &Rack, stance: Stance) -> usize {
    let [columns, rows] = rack.counts(stance);

    (0..rows)
        .map(|row| {
            let held = rack.modules.get(row).map_or(0, Vec::len);

            columns.saturating_sub(held)
        })
        .sum()
}
