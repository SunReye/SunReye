//! A flat polygon in space, by its corners x, y, z.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM"
)]

/// Square to the polygon and twice its area long: upward where its corners run
/// counter-clockwise seen from above.
pub fn normal(corners: &[[f64; 3]]) -> [f64; 3] {
    corners
        .iter()
        .zip(corners.iter().cycle().skip(1))
        .map(|(a, b)| {
            [
                a[1] * b[2] - a[2] * b[1],
                a[2] * b[0] - a[0] * b[2],
                a[0] * b[1] - a[1] * b[0],
            ]
        })
        .fold([0.0; 3], |sum, part| {
            [sum[0] + part[0], sum[1] + part[1], sum[2] + part[2]]
        })
}

pub fn area(corners: &[[f64; 3]]) -> f64 {
    let [x, y, z] = normal(corners);

    x.hypot(y).hypot(z) / 2.0
}

/// How steep the polygon lies, in degrees: 0 level, 90 upright.
pub fn pitch(corners: &[[f64; 3]]) -> f64 {
    let [x, y, z] = normal(corners);

    x.hypot(z).atan2(y.abs()).to_degrees()
}

/// Lays a corner flat without folding the polygon: seen along the axis it faces most.
pub fn level(corners: &[[f64; 3]]) -> impl Fn(&[f64; 3]) -> [f64; 2] + use<> {
    let [x, y, z] = normal(corners).map(f64::abs);

    move |&[at_x, at_y, at_z]| {
        if y >= x && y >= z {
            [at_x, at_z]
        } else if x >= z {
            [at_y, at_z]
        } else {
            [at_x, at_y]
        }
    }
}

/// How far apart two places are.
pub fn apart(a: [f64; 3], b: [f64; 3]) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1]).hypot(a[2] - b[2])
}

/// How far `at` is from the polygon's outline.
pub fn off(corners: &[[f64; 3]], at: [f64; 3]) -> f64 {
    let sides = corners.iter().zip(corners.iter().cycle().skip(1));
    let from_side = |(&a, &b): (&[f64; 3], &[f64; 3])| {
        let along = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        let dot = |v: [f64; 3]| v[0] * along[0] + v[1] * along[1] + v[2] * along[2];
        let t = dot([at[0] - a[0], at[1] - a[1], at[2] - a[2]]) / dot(along);
        // A side without length is its one corner.
        let t = if t.is_finite() {
            t.clamp(0.0, 1.0)
        } else {
            0.0
        };

        apart(
            at,
            [
                a[0] + t * along[0],
                a[1] + t * along[1],
                a[2] + t * along[2],
            ],
        )
    };

    sides.map(from_side).fold(f64::INFINITY, f64::min)
}

/// The length of the polygon's outline.
pub fn around(corners: &[[f64; 3]]) -> f64 {
    let sides = corners.iter().zip(corners.iter().cycle().skip(1));

    sides.map(|(&a, &b)| apart(a, b)).sum()
}
