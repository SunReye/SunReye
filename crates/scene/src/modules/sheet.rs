//! A roof face as modules lie on it (ADR 34): across and up its outline in metres on the roof,
//! seen from the front, from the outline's lower left. Across runs level, up the fall line, as
//! the face's [`Frame`] has them.

use crate::Id;
use crate::flat::{Flat, INSIDE, cross, length};
use crate::roof::{self, Frame, Roof};
use crate::scene::{Building, Part};

pub struct Sheet {
    surface: Surface,
    /// The outline's edges, each from and to, on the sheet: the pieces' sides no other piece
    /// shares.
    pub outline: Vec<[Flat; 2]>,
}

enum Surface {
    Roof {
        frame: Frame,
        /// The plan position of the outline's lower left, across and up.
        origin: Flat,
    },
    Upright(Upright),
}

/// A railing side as modules hang on it (ADR 35): a vertical rectangle, across running along it
/// seen from outside, to the right, and up running straight up from the balcony's floor.
pub struct Upright {
    /// The plan position across 0 lies at, x and z.
    pub from: Flat,
    /// The level direction across runs, one long.
    pub across: Flat,
    /// The level direction out of the railing, one long: across × up.
    pub out: Flat,
    /// The height of the balcony's floor, where up is 0.
    pub base: f64,
    /// Metres the side runs across, and up from its floor.
    pub size: Flat,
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
            surface: Surface::Roof { frame, origin },
            outline: Vec::new(),
        };

        sheet.outline = outline(sheet.frame()?.pieces())
            .into_iter()
            .map(|ends| ends.map(|at| sheet.at(at)))
            .collect();

        Some(sheet)
    }

    /// The sheet of a railing side, `size` across and up its outline's lower left.
    pub fn upright(upright: Upright) -> Self {
        let [across, up] = upright.size;

        Self {
            outline: vec![
                [[0.0, 0.0], [across, 0.0]],
                [[across, 0.0], [across, up]],
                [[across, up], [0.0, up]],
                [[0.0, up], [0.0, 0.0]],
            ],
            surface: Surface::Upright(upright),
        }
    }

    /// The roof face's frame; none for a railing side.
    pub const fn frame(&self) -> Option<&Frame> {
        match &self.surface {
            Surface::Roof { frame, .. } => Some(frame),
            Surface::Upright(_) => None,
        }
    }

    /// The railing side's own; none for a roof face.
    pub const fn upright_of(&self) -> Option<&Upright> {
        match &self.surface {
            Surface::Roof { .. } => None,
            Surface::Upright(upright) => Some(upright),
        }
    }

    /// Where the plan position `at` lies on the sheet; on a railing side, along it, at its
    /// floor.
    pub fn at(&self, at: Flat) -> Flat {
        match &self.surface {
            Surface::Roof { frame, origin } => {
                let [across, up] = frame.local(*origin, at);

                [across, up / frame.flattening()]
            }
            Surface::Upright(upright) => [along(upright, at), 0.0],
        }
    }

    /// The plan position of the sheet's `at`.
    pub fn plan(&self, [across, up]: Flat) -> Flat {
        match &self.surface {
            Surface::Roof { frame, origin } => {
                frame.place(*origin, [across, up * frame.flattening()])
            }
            Surface::Upright(upright) => [
                upright.from[0] + across * upright.across[0],
                upright.from[1] + across * upright.across[1],
            ],
        }
    }

    /// Where a press at the plan position `at` puts the middle of a module `size` across and up:
    /// on a roof face where it is pressed; on a railing side along it, its lower edge at the
    /// floor.
    pub fn pressed(&self, at: Flat, size: Flat) -> Flat {
        match &self.surface {
            Surface::Roof { .. } => self.at(at),
            Surface::Upright(upright) => [along(upright, at), size[1] / 2.0],
        }
    }

    /// Where the place `at` lies on the sheet after a move by the plan offset `by`: on a
    /// railing side along it alone, never off it.
    pub fn moved(&self, at: Flat, by: Flat) -> Flat {
        match &self.surface {
            Surface::Roof { .. } => {
                let [plan_x, plan_z] = self.plan(at);

                self.at([plan_x + by[0], plan_z + by[1]])
            }
            Surface::Upright(upright) => [
                at[0] + by[0] * upright.across[0] + by[1] * upright.across[1],
                at[1],
            ],
        }
    }

    /// The point on the sheet's `at`, `lift` metres off it: above a roof face, out from a
    /// railing side. x, y, z.
    pub fn point(&self, at: Flat, lift: f64) -> [f64; 3] {
        match &self.surface {
            Surface::Roof { frame, .. } => {
                let [x, z] = self.plan(at);

                [x, frame.height([x, z]) + lift, z]
            }
            Surface::Upright(upright) => {
                let [x, z] = self.plan(at);

                [
                    lift.mul_add(upright.out[0], x),
                    upright.base + at[1],
                    lift.mul_add(upright.out[1], z),
                ]
            }
        }
    }

    /// A metre across and a metre up the sheet, on the roof: x, y, z.
    pub fn axes(&self) -> [[f64; 3]; 2] {
        let way = |to: Flat| {
            let [from, to] = [self.point([0.0, 0.0], 0.0), self.point(to, 0.0)];

            [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
        };

        [way([1.0, 0.0]), way([0.0, 1.0])]
    }

    /// The sheet's tilt and azimuth in degrees (ADR 17): a roof face's; a railing side's 90 and
    /// the way it faces, 0 south, −90 east, 90 west.
    pub fn plane(&self) -> (f64, f64) {
        match &self.surface {
            Surface::Roof { frame, .. } => frame.plane(),
            Surface::Upright(upright) => {
                let [x, z] = upright.out;

                (90.0, (-x).atan2(z).to_degrees() + 0.0)
            }
        }
    }
}

/// How far along `upright` the plan position `at` lies.
fn along(upright: &Upright, at: Flat) -> f64 {
    (at[0] - upright.from[0]) * upright.across[0] + (at[1] - upright.from[1]) * upright.across[1]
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
