//! A wall as what stands on it meets it (ADR 30, 35): metres along its wall-line edge from the
//! edge's start, and heights. Worked out from its part's roof, never stored.

use crate::Id;
use crate::flat::{self, Flat, NEAR};
use crate::roof::{self, Roof};
use crate::scene::{Building, Part, Standing};

pub struct Wall {
    from: Flat,
    /// The level direction the edge runs, one long: seen from outside, to the right.
    pub along: Flat,
    /// The level direction out of the building, one long.
    pub out: Flat,
    pub length: f64,
    /// Its part's eave height above what the part stands on.
    pub eave: f64,
    /// Its foot's height at the edge's start and at its end: level, or along the face it is on.
    foot: [f64; 2],
    /// Where a wall stands: a part on a face has none where the face rises through its roof.
    stretches: Vec<Stretch>,
    /// Its part stands on the ground: a door stands in no other wall.
    pub grounded: bool,
    /// Its part is open (ADR 30): no wall is built here, and nothing stands in it.
    pub open: bool,
}

/// One stretch of wall: from where to where along the edge, and its top edge's corners between,
/// each metres along and a height, in the edge's order.
struct Stretch {
    span: [f64; 2],
    top: Vec<[f64; 2]>,
}

impl Wall {
    /// The wall over `edge` of `part`, whose roof is `roof`; none where the edge is none of the
    /// part's wall line.
    pub fn of(building: &Building, part: &Part, roof: &Roof, edge: Id) -> Option<Self> {
        let side = part.wall_line.iter().find(|side| side.edge == edge)?;
        let [from, to] = building.ends(building.edge(side.edge)?)?;
        let along = flat::unit(from, to);
        let run = |&[x, _, z]: &[f64; 3]| (x - from[0]) * along[0] + (z - from[1]) * along[1];
        let pieces = roof.walls.iter().find(|wall| wall.0 == edge);
        // A piece runs from its foot at its start to its foot at its end, then back by its top.
        let stretches = pieces
            .map_or(&[][..], |wall| &wall.1)
            .iter()
            .filter_map(|piece| {
                let [begun, end] = [run(piece.first()?), run(piece.get(1)?)];
                let top = piece.iter().skip(2).rev();

                Some(Stretch {
                    span: [begun, end],
                    top: top.map(|corner| [run(corner), corner[1]]).collect(),
                })
            });

        Some(Self {
            from,
            along,
            out: flat::outward(from, to),
            length: flat::length(from, to),
            eave: part.eave_height,
            foot: [from, to].map(|at| roof::foot(building, part, at)),
            stretches: stretches.collect(),
            grounded: part.standing == Standing::Ground,
            open: part.open,
        })
    }

    /// The place `along` metres from the edge's start, `height` high and `out` metres out of
    /// the wall: x, y, z.
    pub fn place(&self, along: f64, height: f64, out: f64) -> [f64; 3] {
        [
            self.from[0] + along * self.along[0] + out * self.out[0],
            height,
            self.from[1] + along * self.along[1] + out * self.out[1],
        ]
    }

    /// The height of its foot `along` metres from the edge's start.
    pub fn foot(&self, along: f64) -> f64 {
        let [start, end] = self.foot;

        if self.length > 0.0 {
            start + (end - start) * along / self.length
        } else {
            start
        }
    }

    /// The height of its foot where it is highest between `from` and `to` along the edge: what
    /// stands on the wall there stands on that.
    pub fn floor(&self, [from, to]: [f64; 2]) -> f64 {
        self.foot(from).max(self.foot(to))
    }

    /// The height of its top edge where it is lowest between `from` and `to` along the edge;
    /// none where no wall stands all the way between them.
    pub fn top(&self, [from, to]: [f64; 2]) -> Option<f64> {
        let under =
            |stretch: &&Stretch| stretch.span[0] <= from + NEAR && to <= stretch.span[1] + NEAR;
        let stretch = self.stretches.iter().find(under)?;
        let between = stretch
            .top
            .iter()
            .filter(|corner| from < corner[0] && corner[0] < to);
        let ends = [from, to].map(|along| stretch.at(along));

        between.map(|corner| corner[1]).chain(ends).reduce(f64::min)
    }
}

impl Stretch {
    /// The top edge's height `along` metres from the edge's start, within the stretch.
    fn at(&self, along: f64) -> f64 {
        let corners = self.top.iter().zip(self.top.iter().skip(1));
        let mut over = corners.filter(|(from, to)| from[0] <= along && along <= to[0]);
        let nearest = |one: &&[f64; 2], other: &&[f64; 2]| {
            (one[0] - along).abs().total_cmp(&(other[0] - along).abs())
        };

        match over.find(|(from, to)| to[0] > from[0]) {
            Some((from, to)) => from[1] + (to[1] - from[1]) * (along - from[0]) / (to[0] - from[0]),
            // A rounding past the stretch's end: its nearest corner's.
            None => self
                .top
                .iter()
                .min_by(nearest)
                .map_or(0.0, |corner| corner[1]),
        }
    }
}
