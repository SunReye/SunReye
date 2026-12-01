//! A roof face's frame (ADR 35): where a roof item lies on it, across the slope and up it. A
//! sloped face's up is its fall line's, uphill; a level face's is its laying frame's, its across
//! along its longest edge. Across is to the right of up, seen from above with the eave below. Both are level, one long: a roof item's place and size are measured in
//! plan, as an upright chimney's footprint is.

use super::Roof;
use crate::Id;
use crate::flat::{ALIGNED, Flat, INSIDE, NEAR, SLIVER, cells, clip, cross, length, unit};
use crate::polygon;
use crate::scene::Part;

/// Edges as long as this, in metres, are as long: the laying frame's centimetre.
const AS_LONG: f64 = 0.01;

pub struct Frame {
    /// The face's convex pieces seen from above.
    pieces: Vec<Vec<Flat>>,
    /// A corner of the face, x, y, z, and how far its plane rises per metre along x and z.
    corner: [f64; 3],
    rise: Flat,
    /// Level, one long.
    pub up: Flat,
    pub across: Flat,
}

impl Frame {
    /// The frame of the face drawn as the convex `pieces`, each corner x, y, z; none for one
    /// without area or standing upright.
    pub fn of(pieces: &[Vec<[f64; 3]>]) -> Option<Self> {
        let [x, y, z] = pieces.iter().map(|piece| polygon::normal(piece)).fold(
            [0.0; 3],
            |[x, y, z], [one, two, three]| {
                // Pieces wound either way lie in one plane: summed upward.
                let sign = if two < 0.0 { -1.0 } else { 1.0 };

                [x + sign * one, y + sign * two, z + sign * three]
            },
        );

        if y <= ALIGNED * x.hypot(y).hypot(z) {
            return None;
        }

        let corner = *pieces.first()?.first()?;
        let flat: Vec<Vec<Flat>> = pieces
            .iter()
            .map(|piece| piece.iter().map(|&[x, _, z]| [x, z]).collect())
            .collect();
        let rise = [-x / y, -z / y];
        let steep = rise[0].hypot(rise[1]);
        let up = if steep > ALIGNED {
            [rise[0] / steep, rise[1] / steep]
        } else {
            laid(&flat)?
        };

        Some(Self {
            pieces: flat,
            corner,
            rise,
            up,
            across: [-up[1], up[0]],
        })
    }

    /// The frame of level ground (ADR 35 *Racks*): nothing to hold a footprint, height 0, laid
    /// across east and up north as a level face is, so a rack on it faces south unturned.
    pub const fn ground() -> Self {
        Self {
            pieces: Vec::new(),
            corner: [0.0; 3],
            rise: [0.0; 2],
            up: [0.0, -1.0],
            across: [1.0, 0.0],
        }
    }

    /// The frame of the face `face` of `part`, whose roof is `roof`: a roof face or a fixed one.
    pub fn on(part: &Part, roof: &Roof, face: Id) -> Option<Self> {
        if let Some(fixed) = part.fixed_faces.iter().find(|fixed| fixed.id == face) {
            let plan: Vec<Flat> = fixed.polygon.iter().map(|&[x, _, z]| [x, z]).collect();

            return Some(Self {
                pieces: cells(&plan),
                ..Self::of(std::slice::from_ref(&fixed.polygon))?
            });
        }

        let (_, pieces) = roof.faces.iter().find(|(id, _)| *id == face)?;

        Self::of(pieces)
    }

    /// The face's tilt and azimuth in degrees (ADR 17): the azimuth 0 facing south, −90 east,
    /// 90 west; a level face's 0.
    pub fn plane(&self) -> (f64, f64) {
        let steep = self.rise[0].hypot(self.rise[1]);

        if steep <= ALIGNED {
            return (0.0, 0.0);
        }

        // It faces downhill; +x is east, +z south.
        let [x, z] = [-self.rise[0] / steep, -self.rise[1] / steep];

        (steep.atan().to_degrees(), (-x).atan2(z).to_degrees())
    }

    /// The face's convex pieces seen from above.
    pub fn pieces(&self) -> &[Vec<Flat>] {
        &self.pieces
    }

    /// The face's height over the plan position `at`, on its plane.
    pub fn height(&self, [x, z]: Flat) -> f64 {
        let [cx, cy, cz] = self.corner;

        cy + self.rise[0] * (x - cx) + self.rise[1] * (z - cz)
    }

    /// How much shorter than on the roof a length up the face is seen from above: the cosine of
    /// its pitch along `up`, 1 on a level face.
    pub fn flattening(&self) -> f64 {
        let along = self.rise[0] * self.up[0] + self.rise[1] * self.up[1];

        1.0 / along.hypot(1.0)
    }

    /// The plan position `across` and `up` metres from `from`.
    pub fn place(&self, from: Flat, [across, up]: Flat) -> Flat {
        [
            from[0] + across * self.across[0] + up * self.up[0],
            from[1] + across * self.across[1] + up * self.up[1],
        ]
    }

    /// How far `at` lies across and up from `from`.
    pub fn local(&self, from: Flat, at: Flat) -> Flat {
        let [x, z] = [at[0] - from[0], at[1] - from[1]];

        [
            x * self.across[0] + z * self.across[1],
            x * self.up[0] + z * self.up[1],
        ]
    }

    /// Whether the convex `polygon` lies wholly on the face, seen from above, to a nanometre
    /// along its outline.
    pub fn holds(&self, polygon: &[Flat]) -> bool {
        let around: f64 = polygon
            .iter()
            .zip(polygon.iter().cycle().skip(1))
            .map(|(&a, &b)| length(a, b))
            .sum();

        self.off(polygon) <= NEAR * around
    }

    /// The area of the convex `polygon` that lies off the face, seen from above.
    pub fn off(&self, polygon: &[Flat]) -> f64 {
        let left = self
            .pieces
            .iter()
            .fold(vec![polygon.to_vec()], |left, piece| {
                left.iter().flat_map(|part| less(part, piece)).collect()
            });

        left.iter().map(|part| crate::flat::area(part)).sum()
    }

    /// The middle of the face's area, seen from above.
    pub fn middle(&self) -> Flat {
        let weighed = self.pieces.iter().map(|piece| {
            let area = crate::flat::area(piece);
            let [x, z] = crate::flat::middle(piece);

            [x * area, z * area, area]
        });
        let [x, z, area] = weighed.fold([0.0; 3], |sum, one| {
            [sum[0] + one[0], sum[1] + one[1], sum[2] + one[2]]
        });

        if area > 0.0 {
            [x / area, z / area]
        } else {
            [self.corner[0], self.corner[2]]
        }
    }

    /// How far the face reaches from `from`, at most, seen from above.
    pub fn reach(&self, from: Flat) -> f64 {
        let corners = self.pieces.iter().flatten();

        corners.map(|&at| length(from, at)).fold(0.0, f64::max)
    }
}

/// The convex `polygon` less what lies in the convex `piece`: for each of the piece's sides,
/// what is inside those before it and outside it.
fn less(polygon: &[Flat], piece: &[Flat]) -> Vec<Vec<Flat>> {
    let middle = crate::flat::middle(piece);
    let sides: Vec<(Flat, Flat)> = piece
        .iter()
        .copied()
        .zip(piece.iter().copied().cycle().skip(1))
        .filter(|&(a, b)| length(a, b) > 0.0)
        .collect();
    // Which way round the piece runs: its middle lies inside each side.
    let inward: f64 = sides.iter().map(|&(a, b)| cross(a, b, middle)).sum();
    let sign = if inward < 0.0 { -1.0 } else { 1.0 };
    let outside = sides.iter().enumerate().map(|(nth, &(a, b))| {
        let within = sides
            .iter()
            .take(nth)
            .fold(polygon.to_vec(), |kept, &(a, b)| {
                clip(&kept, |at| -sign * cross(a, b, at))
            });

        clip(&within, |at| sign * cross(a, b, at))
    });

    outside.filter(|part| part.len() > 2).collect()
}

/// A level face's up (ADR 35, *Laying frame*), as the `pv` crate lays its rows: across runs along
/// its longest edge, the way of the scene's x axis, or of its z axis for an edge square to it; of
/// edges as long to a centimetre, the one whose line runs nearest the x axis. Up is square to it,
/// to its left seen from above.
fn laid(pieces: &[Vec<Flat>]) -> Option<Flat> {
    let edges: Vec<[Flat; 2]> = pieces
        .iter()
        .flat_map(|piece| {
            let sides = piece.iter().zip(piece.iter().cycle().skip(1));

            sides.map(|(&a, &b)| [a, b])
        })
        .filter(|&[a, b]| length(a, b) > NEAR)
        .collect();
    let outline = edges.iter().map(|&edge| (outlined(&edges, edge), edge));
    let better = |(long, [a, b]): (f64, [Flat; 2]), (other, [c, d]): (f64, [Flat; 2])| {
        if (long - other).abs() > AS_LONG {
            return long > other;
        }

        unit(a, b)[1].abs() < unit(c, d)[1].abs() - ALIGNED
    };
    let (_, [a, b]) = outline.reduce(|best, one| if better(one, best) { one } else { best })?;
    let [x, z] = unit(a, b);
    let backward = x < -ALIGNED || (x.abs() <= ALIGNED && z < 0.0);
    let [x, z] = if backward { [-x, -z] } else { [x, z] };

    Some([z, -x])
}

/// How long the outline runs on the line of `edge`: where the edges on it, each counted forward
/// or back, do not cancel, as two pieces' shared side does.
fn outlined(edges: &[[Flat; 2]], [from, to]: [Flat; 2]) -> f64 {
    let along = unit(from, to);
    let at = |point: Flat| (point[0] - from[0]) * along[0] + (point[1] - from[1]) * along[1];
    let on = |point: Flat| cross(from, to, point).abs() <= INSIDE * length(from, to);
    let mut marks: Vec<(f64, i32)> = edges
        .iter()
        .filter(|&&[a, b]| on(a) && on(b))
        .flat_map(|&[a, b]| {
            let (start, end) = (at(a), at(b));

            if start < end {
                [(start, 1), (end, -1)]
            } else {
                [(end, -1), (start, 1)]
            }
        })
        .collect();

    marks.sort_by(|one, other| one.0.total_cmp(&other.0));

    let (mut count, mut last, mut long) = (0, f64::NEG_INFINITY, 0.0);

    for (place, step) in marks {
        if count != 0 {
            long += place - last;
        }

        count += step;
        last = place;
    }

    long
}

/// Whether the convex `polygon` and the outline `other` share any area, seen from above.
pub fn overlaps(polygon: &[Flat], other: &[Flat]) -> bool {
    let whole = crate::flat::area(polygon);

    cells(other).iter().any(|cell| {
        let left: f64 = less(polygon, cell)
            .iter()
            .map(|part| crate::flat::area(part))
            .sum();

        whole - left > SLIVER
    })
}
