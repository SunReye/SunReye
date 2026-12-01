//! The roof of a face no module may lie on (ADR 35): its setback along its outline and round the
//! wall lines of the parts standing on it, and its roof items. A host shades it while the face is
//! selected; the rule itself is [`super::fit`]'s.

use std::f64::consts::FRAC_PI_4;

use super::fit::Bed;
use crate::flat::{Flat, clip, cross, middle};

/// How far above the roof the shading lies, in metres: under a module, over the face.
const LIFT: f64 = 0.01;

/// The kept roof of `bed` as triangles, each corner x, y, z on the roof.
pub fn kept(bed: &Bed) -> Vec<[[f64; 3]; 3]> {
    let sheet = &bed.sheet;
    // A railing side keeps nothing free.
    let Some(frame) = sheet.frame() else {
        return Vec::new();
    };
    let sides = bed
        .sheet
        .outline
        .iter()
        .copied()
        .chain(bed.holes().flat_map(|hole| {
            let ends = hole.iter().zip(hole.iter().cycle().skip(1));

            ends.map(|(&from, &to)| [from, to])
        }));
    let reach = bed.setback;
    let bands = sides.filter(|_| reach > 0.0).flat_map(|[from, to]| {
        [
            band([from, to], reach),
            round(from, reach),
            round(to, reach),
        ]
        .map(|shape| {
            shape
                .iter()
                .map(|&at| sheet.plan(at))
                .collect::<Vec<Flat>>()
        })
    });
    let items = bed.footprints().map(<[Flat]>::to_vec);
    let shapes: Vec<Vec<Flat>> = bands.chain(items).collect();
    let pieces = frame.pieces();

    shapes
        .iter()
        .flat_map(|shape| pieces.iter().map(move |piece| within(shape, piece)))
        .filter(|kept| kept.len() > 2)
        .flat_map(|kept| {
            let lifted: Vec<[f64; 3]> = kept
                .iter()
                .map(|&[x, z]| [x, frame.height([x, z]) + LIFT, z])
                .collect();
            let first = lifted.first().copied().unwrap_or_default();

            let fan = lifted.iter().zip(lifted.iter().skip(1)).skip(1);

            fan.map(|(&second, &third)| [first, second, third])
                .collect::<Vec<_>>()
        })
        .collect()
}

/// The rectangle `reach` metres to both sides of the side `from`–`to`.
fn band([from, to]: [Flat; 2], reach: f64) -> Vec<Flat> {
    let (x, y) = (to[0] - from[0], to[1] - from[1]);
    let long = x.hypot(y);

    if long <= 0.0 {
        return Vec::new();
    }

    let [out_x, out_y] = [-y / long * reach, x / long * reach];

    vec![
        [from[0] - out_x, from[1] - out_y],
        [to[0] - out_x, to[1] - out_y],
        [to[0] + out_x, to[1] + out_y],
        [from[0] + out_x, from[1] + out_y],
    ]
}

/// An octagon `reach` metres round `at`: the corner a band leaves out where sides meet.
fn round(at: Flat, reach: f64) -> Vec<Flat> {
    (0..8)
        .map(|corner| {
            let angle = f64::from(corner) * FRAC_PI_4;

            [at[0] + reach * angle.cos(), at[1] + reach * angle.sin()]
        })
        .collect()
}

/// The convex `shape` within the convex `piece`.
fn within(shape: &[Flat], piece: &[Flat]) -> Vec<Flat> {
    let centre = middle(piece);
    let sides = piece.iter().zip(piece.iter().cycle().skip(1));

    sides.fold(shape.to_vec(), |kept, (&a, &b)| {
        let sign = if cross(a, b, centre) < 0.0 { 1.0 } else { -1.0 };

        clip(&kept, |at| sign * cross(a, b, at))
    })
}
