//! A roof face as modules lie on it (ADR 34): across and up its outline in metres on the roof,
//! seen from the front, from the outline's lower left. Across runs level, up the fall line, as
//! the face's [`Frame`] has them.

use crate::Id;
use crate::flat::{Flat, INSIDE, cross, length};
use crate::roof::{self, Frame, Roof};
use crate::scene::{Building, Part};

pub struct Sheet {
    pub frame: Frame,
    /// The plan position of the outline's lower left, across and up.
    origin: Flat,
    /// The outline's edges, each from and to, on the sheet: the pieces' sides no other piece
    /// shares.
    pub outline: Vec<[Flat; 2]>,
}

impl Sheet {
    /// The sheet of the roof face or fixed face `face` of `part`; none where it is gone or
    /// stands upright.
    pub fn of(building: &Building, part: &Part, face: Id) -> Option<Self> {
        Self::on(part, &roof::of(building, part), face)
    }

    /// The sheet of `face` of `part`, whose roof is `roof`.
    pub fn on(part: &Part, roof: &Roof, face: Id) -> Option<Self> {
        let frame = Frame::on(part, roof, face)?;
        let corner = *frame.pieces().first()?.first()?;
        let local = |at: Flat| {
            let [across, up] = frame.local(corner, at);

            [across, up / frame.flattening()]
        };
        let corners = frame.pieces().iter().flatten().map(|&at| local(at));
        let [low_across, low_up] = corners.fold([f64::MAX; 2], |[across, up], at| {
            [across.min(at[0]), up.min(at[1])]
        });
        let origin = frame.place(corner, [low_across, low_up * frame.flattening()]);
        let mut sheet = Self {
            frame,
            origin,
            outline: Vec::new(),
        };

        sheet.outline = outline(sheet.frame.pieces())
            .into_iter()
            .map(|ends| ends.map(|at| sheet.at(at)))
            .collect();

        Some(sheet)
    }

    /// Where the plan position `at` lies on the sheet.
    pub fn at(&self, at: Flat) -> Flat {
        let [across, up] = self.frame.local(self.origin, at);

        [across, up / self.frame.flattening()]
    }

    /// The plan position of the sheet's `at`.
    pub fn plan(&self, [across, up]: Flat) -> Flat {
        self.frame
            .place(self.origin, [across, up * self.frame.flattening()])
    }

    /// The point on the roof of the sheet's `at`, `lift` metres above it: x, y, z.
    pub fn point(&self, at: Flat, lift: f64) -> [f64; 3] {
        let [x, z] = self.plan(at);

        [x, self.frame.height([x, z]) + lift, z]
    }

    /// A metre across and a metre up the sheet, on the roof: x, y, z.
    pub fn axes(&self) -> [[f64; 3]; 2] {
        let way = |to: Flat| {
            let [from, to] = [self.point([0.0, 0.0], 0.0), self.point(to, 0.0)];

            [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
        };

        [way([1.0, 0.0]), way([0.0, 1.0])]
    }
}

/// The sides of the convex `pieces` that no other piece runs back along: the outline of what
/// they cover, a side two pieces share only in part left with what they do not share.
fn outline(pieces: &[Vec<Flat>]) -> Vec<[Flat; 2]> {
    let sides: Vec<[Flat; 2]> = pieces
        .iter()
        .flat_map(|piece| {
            let ends = piece.iter().zip(piece.iter().cycle().skip(1));

            ends.map(|(&from, &to)| [from, to])
        })
        .filter(|&[from, to]| length(from, to) > 0.0)
        .collect();

    sides
        .iter()
        .flat_map(|&[from, to]| {
            let long = length(from, to);
            let along = |at: Flat| {
                ((at[0] - from[0]) * (to[0] - from[0]) + (at[1] - from[1]) * (to[1] - from[1]))
                    / long
            };
            let on = |at: Flat| cross(from, to, at).abs() <= INSIDE * long;
            // What other sides cover of this one, running back along it.
            let mut covered: Vec<[f64; 2]> = sides
                .iter()
                .filter(|&&[a, b]| on(a) && on(b) && along(b) < along(a))
                .map(|&[a, b]| [along(b).max(0.0), along(a).min(long)])
                .filter(|[low, high]| high > low)
                .collect();

            covered.sort_by(|one, other| one[0].total_cmp(&other[0]));

            let mut left = Vec::new();
            let mut start = 0.0;

            for [low, high] in covered {
                if low > start + INSIDE {
                    left.push([start, low]);
                }

                start = f64::max(start, high);
            }

            if long > start + INSIDE {
                left.push([start, long]);
            }

            left.into_iter().map(move |[low, high]| {
                let at = |share: f64| crate::flat::between(from, to, share / long);

                [at(low), at(high)]
            })
        })
        .collect()
}
