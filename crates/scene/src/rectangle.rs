//! The smallest rectangle around plan positions (ADR 35), as Place roof takes one.

use serde::Serialize;

use crate::flat::{Flat, hull};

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
