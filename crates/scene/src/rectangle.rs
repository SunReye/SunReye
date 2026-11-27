//! The smallest rectangle around plan positions (ADR 35), as Place roof takes one.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]

use serde::Serialize;

use crate::roof::{Flat, cross};

/// A rectangle on the ground as Place roof takes it.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rectangle {
    /// Its north-west corner before any turn.
    pub corner: Flat,
    /// Its size along x before any turn.
    pub width: f64,
    /// Its size along z before any turn.
    pub depth: f64,
    /// Degrees it is turned about its corner, clockwise seen from above: from 0 to under 360.
    pub turn: f64,
}

/// The smallest rectangle around `points`: one side of it lies along a side of their hull.
/// None where they bound no area.
pub fn around(points: &[Flat]) -> Option<Rectangle> {
    let hull = hull(points);
    let sides = hull.iter().zip(hull.iter().cycle().skip(1));
    let area = |rectangle: &Rectangle| rectangle.width * rectangle.depth;

    if hull.len() < 3 {
        return None;
    }

    sides
        .filter_map(|(&from, &to)| along(points, from, to))
        .reduce(|best, next| {
            if area(&next) < area(&best) {
                next
            } else {
                best
            }
        })
}

/// The rectangle around `points` whose width runs as `from` to `to` does.
fn along(points: &[Flat], from: Flat, to: Flat) -> Option<Rectangle> {
    let (x, z) = (to[0] - from[0], to[1] - from[1]);
    let length = x.hypot(z);
    let (cos, sin) = (x / length, z / length);
    let across = points.iter().map(|&[x, z]| x * cos + z * sin);
    let down = points.iter().map(|&[x, z]| z * cos - x * sin);
    let (west, east) = span(across)?;
    let (north, south) = span(down)?;

    (length > 0.0).then(|| Rectangle {
        corner: [west * cos - north * sin, west * sin + north * cos],
        width: east - west,
        depth: south - north,
        turn: z.atan2(x).to_degrees().rem_euclid(360.0),
    })
}

fn span(values: impl Iterator<Item = f64> + Clone) -> Option<(f64, f64)> {
    Some((values.clone().reduce(f64::min)?, values.reduce(f64::max)?))
}

/// The convex hull of `points`, without the points along its sides.
fn hull(points: &[Flat]) -> Vec<Flat> {
    let mut sorted = points.to_vec();

    sorted.sort_by(|a, b| a[0].total_cmp(&b[0]).then(a[1].total_cmp(&b[1])));

    let half = |points: &mut dyn Iterator<Item = Flat>| {
        let mut kept: Vec<Flat> = Vec::new();

        for point in points {
            while let [.., before, last] = kept.as_slice()
                && cross(*before, *last, point) <= 0.0
            {
                kept.pop();
            }

            kept.push(point);
        }

        kept.pop();

        kept
    };
    let lower = half(&mut sorted.iter().copied());
    let upper = half(&mut sorted.iter().rev().copied());

    [lower, upper].concat()
}
