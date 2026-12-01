//! A rack field's modules (ADR 35 *Racks*, #987): whether its rectangle stands where it lies, and
//! its module grid made from its recipe.

use super::fit::Bed;
use super::{ModuleType, datasheet};
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::Lying;
use crate::items::rack::{Rack, Stance};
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
/// does. By its recipe first, then what lies on the face: its face where it is pitched, off it or
/// across its setback, the dormers or roof items it reaches, the modules it overlaps.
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

    bed.keeps_off(&lying.footprint(frame))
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

    crate::ground::rack_inside(scene, rack, centre).then(|| Refusal::of(Code::InsideBuilding))
}

/// `rack`'s module grid for its recipe with modules standing `stance`: each place that `kept`
/// held keeps its id, row and column alike, and each new one takes `next`'s.
pub fn grid(
    rack: &Rack,
    stance: Stance,
    kept: &[Vec<Id>],
    next: &mut dyn FnMut() -> Id,
) -> Vec<Vec<Id>> {
    let [columns, rows] = rack.counts(stance);

    (0..rows)
        .map(|row| {
            (0..columns)
                .map(|column| {
                    let held = kept.get(row).and_then(|ids| ids.get(column));

                    held.copied().unwrap_or_else(&mut *next)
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
