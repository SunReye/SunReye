//! A template's openings (ADR 35 *Openings*): a front door and windows in their usual sizes.
//!
//! Each is stood by its kind's own rule, as one added by hand is; one the rule would refuse is
//! left out, so a template is never refused for its openings.

use super::place_template::Template;
use crate::draft::Draft;
use crate::items::{self, Against, Light, Opening, OpeningKind, Stood};
use crate::scene::WallKind;

/// A template's sides, in its wall lines' order: each wall runs from its left end, seen from
/// outside.
const WEST: usize = 0;
const SOUTH: usize = 1;
const EAST: usize = 2;
const NORTH: usize = 3;

/// One opening: on the wall over a side of a part, both by their place in the building, its
/// middle so many metres from the wall's start.
struct Planned {
    part: usize,
    side: usize,
    kind: OpeningKind,
    middle: f64,
}

const fn on(part: usize, side: usize, kind: OpeningKind, middle: f64) -> Planned {
    Planned {
        part,
        side,
        kind,
        middle,
    }
}

const fn window(part: usize, side: usize, middle: f64) -> Planned {
    on(part, side, OpeningKind::Window, middle)
}

/// A house of one part: its front door in the middle of its south wall, its main eave's, with
/// one of `beside` in the middle of each side of it, then windows north, west and east.
const fn house([width, depth]: [f64; 2], beside: OpeningKind, north: [f64; 2]) -> [Planned; 7] {
    [
        on(0, SOUTH, OpeningKind::FrontDoor, width / 2.0),
        on(0, SOUTH, beside, (width - 1.0) / 4.0),
        window(0, SOUTH, width - (width - 1.0) / 4.0),
        window(0, NORTH, north[0]),
        window(0, NORTH, north[1]),
        window(0, WEST, depth / 2.0),
        window(0, EAST, depth / 2.0),
    ]
}

/// What `template` starts with. An L-house's door stands beside its wing, which has openings of
/// its own on its three walls; a terrace end has none in its east wall, its neighbour's side.
fn plan(template: Template) -> Vec<Planned> {
    match template {
        Template::DetachedHouse => house([10.0, 8.0], OpeningKind::Window, [2.5, 7.5]).into(),
        Template::Bungalow => house([12.0, 10.0], OpeningKind::FrenchWindow, [3.0, 9.0]).into(),
        Template::HipRoofHouse => house([11.0, 9.0], OpeningKind::Window, [2.75, 8.25]).into(),
        Template::LHouse => vec![
            on(0, SOUTH, OpeningKind::FrontDoor, 4.5),
            window(0, SOUTH, 1.75),
            window(0, NORTH, 3.0),
            window(0, NORTH, 9.0),
            window(0, WEST, 4.0),
            window(0, EAST, 4.0),
            window(1, WEST, 2.0),
            on(1, SOUTH, OpeningKind::FrenchWindow, 3.0),
            window(1, EAST, 2.0),
        ],
        Template::TerraceEnd => vec![
            on(0, SOUTH, OpeningKind::FrontDoor, 1.5),
            window(0, SOUTH, 4.2),
            window(0, NORTH, 1.5),
            window(0, NORTH, 4.5),
            window(0, WEST, 3.0),
            window(0, WEST, 7.0),
        ],
    }
}

/// Stands the openings `template` starts with on the building made last, the template's.
pub(super) fn stand(template: Template, draft: &mut Draft<'_>) {
    for planned in plan(template) {
        let id = draft.id();
        let Some(building) = draft.scene.buildings.last_mut() else {
            return;
        };
        let side = building
            .parts
            .get(planned.part)
            .and_then(|part| Some((part.id, part.wall_line.get(planned.side)?.edge)));
        let Some((part, edge)) = side else { continue };
        let usual = planned.kind.usual();
        let stood = Stood {
            id,
            part,
            edge,
            offset: planned.middle - usual.width / 2.0,
            width: usual.width,
            object: WallKind::Opening(Opening {
                kind: planned.kind,
                height: usual.height,
                sill: usual.sill,
                light: Light::Auto,
            }),
        };
        let fits = items::wall_of(building, part, edge)
            .is_some_and(|wall| items::broken(building, &wall, &stood, Against::Every).is_none());

        if fits {
            building.items.push(stood.item());
        }
    }
}
