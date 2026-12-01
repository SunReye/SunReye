//! A balcony's railing as modules hang on it (ADR 35): each side a vertical sheet, its outer
//! face the modules hang off, from the balcony's floor up the railing's height. Worked out from
//! the balcony, never stored.

use super::sheet::Upright;
use super::{Sheet, Side};
use crate::Id;
use crate::items::{Balcony, Stood, Wall};
use crate::roof::{self, Roof};
use crate::scene::{Building, Item, WallKind};

/// The balcony `balcony` of `building` as a wall item of its part, with its sizes; none where it
/// is none, or where its part is another.
pub fn balcony_of(building: &Building, part: Id, balcony: Id) -> Option<(Stood, Balcony)> {
    let stood = building
        .items
        .iter()
        .filter(|item| matches!(item, Item::Wall { part: own, .. } if *own == part))
        .filter_map(Stood::of)
        .find(|stood| stood.id == balcony)?;

    match stood.object {
        WallKind::Balcony(sized) => Some((stood, sized)),
        WallKind::Opening(_) | WallKind::Equipment(_) => None,
    }
}

/// The sheet of `side` of the railing of `balcony` of `part`, whose roof is `roof`; none where
/// the balcony is gone, its wall is not built or its railing is none.
pub fn sheet(
    building: &Building,
    roof: &Roof,
    (part, balcony, side): (Id, Id, Side),
) -> Option<Sheet> {
    let (stood, sized) = balcony_of(building, part, balcony)?;
    let own = building.parts.iter().find(|own| own.id == part)?;
    let wall = Wall::of(building, own, roof, stood.edge)?;

    if wall.open || sized.railing <= 0.0 {
        return None;
    }

    let span = stood.span();
    let floor = sized.heights(&wall, span).0[1];
    let at = |along: f64, out: f64| {
        let [x, _, z] = wall.place(along, floor, out);

        [x, z]
    };
    let (from, across, out, length) = match side {
        Side::Front => (at(span[0], sized.depth), wall.along, wall.out, stood.width),
        Side::Left => (
            at(span[0], 0.0),
            wall.out,
            wall.along.map(|value| -value + 0.0),
            sized.depth,
        ),
        Side::Right => (
            at(span[1], sized.depth),
            wall.out.map(|value| -value + 0.0),
            wall.along,
            sized.depth,
        ),
    };

    Some(Sheet::upright(Upright {
        from,
        across,
        out,
        base: floor,
        size: [length, sized.railing],
    }))
}

/// Metres off a railing side's outer face a strike still names it: the railing's thickness and
/// a little.
const REACH: f64 = 0.06;

/// The side of the railing of the balcony `balcony` of `part` that a ray struck at `at`, x, y, z:
/// the nearest outer face, where `at` is on the railing between its floor and its top; none on
/// the slab.
pub fn struck(building: &Building, (part, balcony): (Id, Id), at: [f64; 3]) -> Option<Side> {
    let own = building.parts.iter().find(|own| own.id == part)?;
    let roof = roof::of(building, own);
    let near = |side| {
        let sheet = sheet(building, &roof, (part, balcony, side))?;
        let upright = sheet.upright_of()?;
        let [length, height] = upright.size;
        let along = sheet.at([at[0], at[2]])[0];
        let out =
            (at[0] - upright.from[0]) * upright.out[0] + (at[2] - upright.from[1]) * upright.out[1];
        let high = at[1] - upright.base;

        ((-REACH..=height + REACH).contains(&high)
            && (-REACH..=length + REACH).contains(&along)
            && out.abs() <= REACH)
            .then_some((out.abs(), side))
    };

    [Side::Front, Side::Left, Side::Right]
        .into_iter()
        .filter_map(near)
        .min_by(|(one, _), (other, _)| one.total_cmp(other))
        .map(|(_, side)| side)
}
