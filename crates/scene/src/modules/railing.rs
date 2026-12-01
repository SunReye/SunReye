//! A balcony's railing as modules hang on it (ADR 35): each side a vertical sheet, its outer
//! face the modules hang off, from the balcony's floor up the railing's height. Worked out from
//! the balcony, never stored.

use super::sheet::Upright;
use super::{Sheet, Side};
use crate::Id;
use crate::items::{Balcony, Stood, Wall};
use crate::roof::Roof;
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
