//! An open part's posts (ADR 30, *An open part*): one at each free corner of its wall line, a
//! corner on no other part's wall line and none along a side, from the foot of the wall it stands in for to that wall's
//! top, its radius short, so that none shows through its roof (ADR 35, *Look*).

use crate::flat::{self, Flat, NEAR};
use crate::scene::{Building, Part};
use crate::{Id, Mesh};

/// How far a post reaches each way from its corner, and how far short of its roof it ends.
const RADIUS: f64 = 0.06;

/// The posts of `part`, by the id of the point each stands at; `walls` are the walls it would
/// have, each in pieces, by wall-line edge.
pub fn of(building: &Building, part: &Part, walls: &[(Id, Vec<Vec<[f64; 3]>>)]) -> Vec<(Id, Mesh)> {
    let sides = part.sides(building);
    let before = sides.iter().cycle().skip(sides.len().saturating_sub(1));
    // A point where its wall line runs straight on is no corner: none stands along a side.
    let corners = sides
        .iter()
        .zip(before)
        .filter_map(|((edge, side), (_, last))| {
            let at = side[0];

            (!flat::straight(*last, *side)).then_some((building.edge(*edge)?.from, at))
        });

    corners
        .filter(|&(_, at)| free(building, part, at))
        .filter_map(|(id, at)| {
            let (foot, top) = height(walls, at)?;

            Some((id, post(at, foot, top - RADIUS)))
        })
        .collect()
}

/// Whether `at` lies on no other part's wall line.
fn free(building: &Building, part: &Part, at: Flat) -> bool {
    let others = building.parts.iter().filter(|other| other.id != part.id);

    !others
        .flat_map(|other| other.sides(building))
        .any(|(_, [from, to])| on([from, to], at))
}

/// Whether `at` lies on the line from `from` to `to`, its ends included.
fn on(line: [Flat; 2], at: Flat) -> bool {
    let [from, to] = line;
    let share = flat::share(line, at);
    let foot = flat::between(from, to, share.clamp(0.0, 1.0));

    flat::length(from, to) > 0.0 && flat::length(foot, at) < NEAR
}

/// The lowest and highest place the walls reach at `at`; none where no wall reaches it.
fn height(walls: &[(Id, Vec<Vec<[f64; 3]>>)], at: Flat) -> Option<(f64, f64)> {
    let pieces = walls.iter().flat_map(|(_, pieces)| pieces);
    let ys = pieces
        .flatten()
        .filter(|&&[x, _, z]| flat::length([x, z], at) < NEAR)
        .map(|corner| corner[1]);

    ys.fold(None, |reach, y| {
        let (low, high) = reach.unwrap_or((y, y));

        Some((low.min(y), high.max(y)))
    })
}

/// A square post about `at` from `foot` to `top`: its four sides, each facing out, and no ends.
fn post(at: Flat, foot: f64, top: f64) -> Mesh {
    let [x, z] = at;
    // Counter-clockwise seen from above.
    let square = [
        [x - RADIUS, z - RADIUS],
        [x - RADIUS, z + RADIUS],
        [x + RADIUS, z + RADIUS],
        [x + RADIUS, z - RADIUS],
    ];
    let mut mesh = Mesh::default();

    for (side, [from, to]) in square
        .iter()
        .zip(square.iter().cycle().skip(1))
        .map(<[_; 2]>::from)
        .enumerate()
    {
        let first = u32::try_from(side * 4).unwrap_or_default();

        for [px, y, pz] in [
            [from[0], foot, from[1]],
            [to[0], foot, to[1]],
            [to[0], top, to[1]],
            [from[0], top, from[1]],
        ] {
            #[expect(
                clippy::cast_possible_truncation,
                reason = "meshes are drawn in single precision"
            )]
            mesh.positions.extend([px as f32, y as f32, pz as f32]);
        }

        mesh.indices
            .extend([0, 1, 2, 0, 2, 3].map(|corner| first + corner));
    }

    mesh
}
