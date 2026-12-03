//! Plan geometry (ADR 30): positions seen from above, x east and z south, and every tolerance
//! the engine tells by.
//!
//! Nothing stored is rounded. A tolerance only tells: positions worked out in floating point
//! differ from what they stand for by a rounding, so "these places are one", "these edges are
//! one line" and "this piece has no area" are asked with the smallest margin that is still far
//! above that rounding and far below anything a person draws. The import fit's 1 mm is the only
//! margin for fitting, and it is the fit's own.

/// A plan position: x and z.
pub type Flat = [f64; 2];

/// Places, heights and lengths this near are one: a nanometre, a million times the rounding of
/// a house's coordinates and a million times under a millimetre.
pub const NEAR: f64 = 1e-9;

/// Directions whose spanned area is under this share of their lengths' product are one line:
/// a billionth, the same margin as [`NEAR`] for a metre.
pub const ALIGNED: f64 = 1e-9;

/// A piece of plan under this area, in square metres, is none: what clipping along a line two
/// pieces share leaves behind, a millimetre long and a nanometre wide.
pub const SLIVER: f64 = 1e-12;

/// How far inside a wall a place is taken to ask what lies beside that wall: far above
/// [`NEAR`], so the place is surely inside, and far under any wall's thickness.
pub const INSIDE: f64 = 1e-7;

/// How far from a wall's end, in metres along it, such a place is taken: off the corner.
pub const OFF_CORNER: f64 = 1e-6;

/// The place this share of the way from `from` to `to`.
pub fn between(from: Flat, to: Flat, share: f64) -> Flat {
    [
        from[0] + share * (to[0] - from[0]),
        from[1] + share * (to[1] - from[1]),
    ]
}

/// The area a polygon encloses.
pub fn area(polygon: &[Flat]) -> f64 {
    let corners = polygon.iter().zip(polygon.iter().cycle().skip(1));

    (corners.map(|(a, b)| a[0] * b[1] - a[1] * b[0]).sum::<f64>() / 2.0).abs()
}

pub fn middle(polygon: &[Flat]) -> Flat {
    #[expect(clippy::cast_precision_loss, reason = "a polygon's few corners")]
    let count = polygon.len().max(1) as f64;
    let sum = polygon
        .iter()
        .fold([0.0, 0.0], |sum, at| [sum[0] + at[0], sum[1] + at[1]]);

    [sum[0] / count, sum[1] / count]
}

/// The unit vector level and square to the edge `from`–`to`, pointing out of a wall line that
/// runs counter-clockwise seen from above.
pub fn outward(from: Flat, to: Flat) -> Flat {
    let (x, z) = (to[0] - from[0], to[1] - from[1]);
    let length = x.hypot(z);

    [-z / length, x / length]
}

/// Whether two sides run along one line, the same way.
pub fn straight(one: [Flat; 2], other: [Flat; 2]) -> bool {
    let ([ax, az], [bx, bz]) = (run(one), run(other));

    parallel(one, other) && ax * bx + az * bz > 0.0
}

/// Whether two sides run along one direction, either way.
pub fn parallel(one: [Flat; 2], other: [Flat; 2]) -> bool {
    span(run(one), run(other)).abs()
        <= ALIGNED * length(one[0], one[1]) * length(other[0], other[1])
}

/// The way a side runs, as long as it is.
pub fn run([from, to]: [Flat; 2]) -> Flat {
    [to[0] - from[0], to[1] - from[1]]
}

/// How far apart two places are.
pub fn length(from: Flat, to: Flat) -> f64 {
    (to[0] - from[0]).hypot(to[1] - from[1])
}

/// The direction from `from` to `to`, one long.
pub fn unit(from: Flat, to: Flat) -> Flat {
    let length = length(from, to);

    [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}

/// Twice the area two directions span: zero where they are one line.
pub fn span(a: Flat, b: Flat) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}

/// How far along `line` the place `at` on it lies: 0 at its start, 1 at its end.
pub fn share([from, to]: [Flat; 2], at: Flat) -> f64 {
    let (x, z) = (to[0] - from[0], to[1] - from[1]);

    ((at[0] - from[0]) * x + (at[1] - from[1]) * z) / (x * x + z * z)
}

/// Twice the area of the triangle `a`, `b`, `c`: negative counter-clockwise seen from above.
pub fn cross(a: Flat, b: Flat, c: Flat) -> f64 {
    (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
}

/// The corners of the outline `sides` run round, counter-clockwise seen from above, with each
/// side moved out by its `reach`, or in by a negative one.
pub fn widened(sides: &[[Flat; 2]], reach: &[f64]) -> Vec<Flat> {
    let widened: Vec<(Flat, f64)> = sides
        .iter()
        .zip(reach)
        .map(|(&[from, to], &reach)| (outward(from, to), reach))
        .collect();
    let before = widened.iter().cycle().skip(widened.len().saturating_sub(1));

    sides
        .iter()
        .zip(before.zip(&widened))
        .map(|(&[corner, _], (&(n1, o1), &(n2, o2)))| {
            let (turn, lean) = (n1[0] * n2[1] - n1[1] * n2[0], n1[0] * n2[0] + n1[1] * n2[1]);
            let apart = o2 - o1;
            // How far along the first edge both edges' moved lines meet. Written so that two
            // edges all but along one line, as a traced line's split leaves them, lose nothing
            // to rounding where their reaches are one.
            let along =
                if apart.abs() > 0.0 { apart / turn } else { 0.0 } + o1 * turn / (1.0 + lean);
            // Two edges along one line, to a billionth, have no such place: square out from
            // the corner.
            let [x, z] = if turn.abs() > ALIGNED && along.is_finite() {
                [o1 * n1[0] - along * n1[1], o1 * n1[1] + along * n1[0]]
            } else {
                [n2[0] * o2, n2[1] * o2]
            };

            [corner[0] + x, corner[1] + z]
        })
        .collect()
}

/// `outline` as convex cells: itself where it is convex, else its triangles.
pub fn cells(outline: &[Flat]) -> Vec<Vec<Flat>> {
    let at = |index: usize| outline.get(index).copied().unwrap_or_default();
    let corners = outline.iter().zip(outline.iter().cycle().skip(1));
    let convex = corners
        .zip(outline.iter().cycle().skip(2))
        .all(|((&a, &b), &c)| cross(a, b, c) <= 0.0);

    if convex {
        vec![outline.to_vec()]
    } else {
        triangles(outline)
            .into_iter()
            .map(|corners| corners.map(at).to_vec())
            .collect()
    }
}

/// The part of the convex `polygon` where `side` is not positive.
pub fn clip(polygon: &[Flat], side: impl Fn(Flat) -> f64) -> Vec<Flat> {
    let mut kept = Vec::new();

    for (&a, &b) in polygon.iter().zip(polygon.iter().cycle().skip(1)) {
        let (at_a, at_b) = (side(a), side(b));

        if at_a <= 0.0 {
            kept.push(a);
        }

        if (at_a <= 0.0) != (at_b <= 0.0) {
            let t = at_a / (at_a - at_b);

            kept.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
        }
    }

    kept
}

/// A polygon without holes as triangles of its corners, wound as it is: ears cut off one by
/// one, a convex polygon's as a fan about its first corner.
pub fn triangles(polygon: &[Flat]) -> Vec<[usize; 3]> {
    let at = |index: usize| polygon.get(index).copied().unwrap_or_default();
    let twice: f64 = (0..polygon.len())
        .map(|index| {
            cross(
                [0.0, 0.0],
                at(index),
                at((index + 1) % polygon.len().max(1)),
            )
        })
        .sum();
    let mut left: Vec<usize> = (0..polygon.len()).collect();
    let mut cut = Vec::new();

    while left.len() > 2 {
        let ear = |nth: usize| {
            let corner = |nth: usize| left.get(nth % left.len()).copied().unwrap_or_default();
            let ear = [corner(nth + left.len() - 1), corner(nth), corner(nth + 1)];
            let [a, b, c] = ear.map(at);
            let inside = |&other: &usize| {
                let p = at(other);

                !ear.contains(&other)
                    && [cross(a, b, p), cross(b, c, p), cross(c, a, p)]
                        .iter()
                        .all(|area| area * twice >= 0.0)
            };

            (cross(a, b, c) * twice > 0.0 && !left.iter().any(inside)).then_some((nth, ear))
        };
        let Some((nth, ear)) = (1..=left.len()).find_map(ear) else {
            break;
        };

        cut.push(ear);
        left.remove(nth % left.len());
    }

    cut
}

/// Whether two outlines, each counter-clockwise seen from above, share ground: more than a
/// [`SLIVER`], so two that only touch along a side or at a corner share none.
pub fn shared(one: &[Flat], other: &[Flat]) -> bool {
    let cut = cells(other);

    cells(one).iter().any(|cell| {
        cut.iter().any(|within| {
            let sides = within.iter().zip(within.iter().cycle().skip(1));
            let common = sides.fold(cell.clone(), |piece, (&from, &to)| {
                clip(&piece, |at| cross(from, to, at))
            });

            area(&common) > SLIVER
        })
    })
}

/// Whether two sides lie on one line, to a nanometre, and along each other for more than a
/// nanometre: wall on wall, not a corner on a corner.
pub fn along(one: [Flat; 2], other: [Flat; 2]) -> bool {
    let long = length(one[0], one[1]);
    let [near, far] = other.map(|[x, z]| [x - one[0][0], z - one[0][1]]);
    let on = |to: Flat| span(to, run(one)).abs() <= NEAR * long;
    let (first, last) = {
        let [a, b] = [share(one, other[0]), share(one, other[1])];

        (a.min(b).max(0.0), a.max(b).min(1.0))
    };

    long > 0.0 && on(near) && on(far) && (last - first) * long > NEAR
}

/// Whether two sides that share no corner have a place in common.
pub fn crosses(one: [Flat; 2], other: [Flat; 2]) -> bool {
    let [[ax, az], [bx, bz]] = [run(one), run(other)];
    let within = |at: f64| (0.0..=1.0).contains(&at);
    // From the one's start to each end of the other.
    let [near, far] = other.map(|[x, z]| [x - one[0][0], z - one[0][1]]);

    if parallel(one, other) {
        let reach = |to: Flat| (to[0] * ax + to[1] * az) / (ax * ax + az * az);
        let (first, last) = (reach(near).min(reach(far)), reach(near).max(reach(far)));

        // On one line, to a nanometre, and overlapping along it.
        span(near, [ax, az]).abs() <= NEAR * length(one[0], one[1]) && first <= 1.0 && last >= 0.0
    } else {
        let turn = span([ax, az], [bx, bz]);

        within(span(near, [bx, bz]) / turn) && within(span(near, [ax, az]) / turn)
    }
}

/// Whether two outlines, each counter-clockwise seen from above, have a place in common: their
/// sides cross or touch, or one lies wholly in the other.
pub fn meet(one: &[Flat], other: &[Flat]) -> bool {
    let sides = |outline: &[Flat]| -> Vec<[Flat; 2]> {
        let ends = outline.iter().zip(outline.iter().cycle().skip(1));

        ends.map(|(&from, &to)| [from, to]).collect()
    };
    let touch = sides(one)
        .iter()
        .any(|&side| sides(other).iter().any(|&across| crosses(side, across)));
    // Without a side in common, an outline with one corner in the other lies in it whole.
    let within = |inner: &[Flat], outer: &[Flat]| {
        inner.first().is_some_and(|&at| {
            cells(outer).iter().any(|cell| {
                let mut sides = cell.iter().zip(cell.iter().cycle().skip(1));

                sides.all(|(&from, &to)| cross(from, to, at) <= 0.0)
            })
        })
    };

    touch || within(one, other) || within(other, one)
}

/// The sine and cosine of `angle` degrees. A quarter turn's are whole, so that a building turned
/// square keeps exact coordinates.
#[expect(clippy::float_cmp, reason = "a whole quarter turn or not one")]
pub fn turn(angle: f64) -> (f64, f64) {
    let quarters = angle.rem_euclid(360.0) / 90.0;

    if quarters == 0.0 {
        (0.0, 1.0)
    } else if quarters == 1.0 {
        (1.0, 0.0)
    } else if quarters == 2.0 {
        (0.0, -1.0)
    } else if quarters == 3.0 {
        (-1.0, 0.0)
    } else {
        angle.to_radians().sin_cos()
    }
}

/// The convex hull of `points`, counter-clockwise seen from above, without the points along its
/// sides.
pub fn hull(points: &[Flat]) -> Vec<Flat> {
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
