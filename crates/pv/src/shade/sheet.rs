//! A map's points on one plane under one sun (ADR 37): each caster is tested only against the
//! points it may stand in front of, by the test a module's sample takes. A point a caster shades
//! lies, seen along the sun's ray, inside the outline of the caster's part in front of the plane;
//! so it lies in that part's shadow cast along the ray onto the plane. The points are kept in
//! cells in the plane, and a caster's shadow finds the cells it covers. Where the sun grazes the
//! plane, shadows run long, so the points are laid out square to the ray instead and a caster's
//! outline finds them. No point is missed, and every other point is spared the test.

use super::{CLEARANCE, Caster, Casters, FACING, SLACK, Shape, cross, sub};
use crate::Point;

/// The sun's cosine onto the plane below which the points are laid out square to the ray: a
/// shadow cast onto the plane is as long as its caster over this.
const GRAZING: f64 = 0.1;
/// Metres a cell spans at least along each axis.
const SMALLEST: f64 = 1e-3;
/// Metres bounds are widened by, against rounding: far beyond it, far within a sample's spacing.
const MARGIN: f64 = 1e-6;

/// The smallest and the largest place along each axis.
type Bounds = [[f64; 2]; 2];

/// Points on one plane, in cells along two directions square to each other.
pub struct Sheet {
    normal: Point,
    /// A point of the plane, and two directions in it, one long.
    origin: Point,
    axes: [Point; 2],
    /// The corners of a rectangle in the plane that holds every point.
    corners: [Point; 4],
    /// The points in cells in the plane.
    flat: Grid,
    /// The points laid out square to the ray under the last grazing sun.
    seen: Vec<[f64; 2]>,
    laid: Grid,
    /// The casters that may shade a point under the last sun, and their bounds.
    near: Vec<(usize, Bounds)>,
    /// Whether each point is shaded under the last sun.
    shaded: Vec<bool>,
}

/// Points by where they lie along two axes, in square cells: each cell's points are a run of
/// `order`, from `starts` of the cell to `starts` of the next.
#[derive(Default)]
struct Grid {
    low: [f64; 2],
    size: f64,
    columns: usize,
    rows: usize,
    order: Vec<usize>,
    starts: Vec<usize>,
}

/// Each caster's outline's bounds seen along the ray, square to it along `axes`.
pub struct Outlines {
    axes: [Point; 2],
    bounds: Vec<Bounds>,
}

impl Sheet {
    /// `points`, on one plane facing `normal`, one long.
    pub fn of(normal: Point, points: &[Point]) -> Self {
        let origin = points.first().copied().unwrap_or_default();
        let across = square_to(normal);
        let axes = [across, cross(normal, across)];
        let along: Vec<[f64; 2]> = points.iter().map(|&p| on(axes, sub(p, origin))).collect();
        let [low, high] = bounds(&along);
        let corner = |a: f64, b: f64| offset(offset(origin, axes[0], a), axes[1], b);
        let mut flat = Grid::default();
        flat.fill(&along);
        Self {
            normal,
            origin,
            axes,
            corners: [
                corner(low[0], low[1]),
                corner(high[0], low[1]),
                corner(high[0], high[1]),
                corner(low[0], high[1]),
            ],
            flat,
            seen: Vec::with_capacity(points.len()),
            laid: Grid::default(),
            near: Vec::new(),
            shaded: vec![false; points.len()],
        }
    }

    /// Where `q`, in front of the plane, casts its shadow along `ray` onto it, `facing` the
    /// ray's cosine onto it, along its axes.
    fn cast(&self, q: Point, ray: Point, facing: f64) -> [f64; 2] {
        let to = sub(q, self.origin);
        on(self.axes, offset(to, ray, -dot(to, self.normal) / facing))
    }
}

impl Grid {
    /// Fills it with `places`, in about as many cells.
    fn fill(&mut self, places: &[[f64; 2]]) {
        let [low, high] = bounds(places);
        let [wide, tall] = [high[0] - low[0], high[1] - low[1]];
        #[expect(
            clippy::cast_precision_loss,
            reason = "a map's points are far below 2^52"
        )]
        let count = places.len().max(1) as f64;
        let size = (wide * tall / count)
            .sqrt()
            .max(wide.max(tall) / count)
            .max(SMALLEST);
        let along = |extent: f64| cell(extent, size).map_or(1, |last| last + 1);
        (self.low, self.size) = (low, size);
        (self.columns, self.rows) = (along(wide), along(tall));
        let cells = self.columns * self.rows;
        // Counted, summed to each cell's end, then placed back to front: each cell's points a
        // run of `order` from its start.
        self.starts.clear();
        self.starts.resize(cells + 1, 0);
        for &at in places {
            if let Some(count) = self.of(at).and_then(|c| self.starts.get_mut(c)) {
                *count += 1;
            }
        }
        let mut sum = 0;
        for end in self.starts.iter_mut().take(cells) {
            sum += *end;
            *end = sum;
        }
        if let Some(last) = self.starts.last_mut() {
            *last = sum;
        }
        self.order.clear();
        self.order.resize(sum, 0);
        for (n, &at) in places.iter().enumerate().rev() {
            let Some(end) = self.of(at).and_then(|c| self.starts.get_mut(c)) else {
                continue;
            };
            *end -= 1;
            if let Some(place) = self.order.get_mut(*end) {
                *place = n;
            }
        }
    }

    /// The cell `at` lies in.
    fn of(&self, [a, b]: [f64; 2]) -> Option<usize> {
        let (column, row) = (
            cell(a - self.low[0], self.size)?,
            cell(b - self.low[1], self.size)?,
        );
        (column < self.columns && row < self.rows).then_some(row * self.columns + column)
    }

    /// The points in the cells that `bounds` touch.
    fn within(&self, [low, high]: Bounds) -> impl Iterator<Item = usize> + '_ {
        let [[from_a, from_b], [to_a, to_b], [first_a, first_b]] = [low, high, self.low];
        let span = |(from, to): (f64, f64), count: usize| {
            if to < 0.0 {
                return 0..0;
            }
            let first = cell(from, self.size).unwrap_or(0).min(count);
            let last = cell(to, self.size).map_or(0, |last| last + 1).min(count);
            first..last
        };
        let columns = span((from_a - first_a, to_a - first_a), self.columns);
        let rows = span((from_b - first_b, to_b - first_b), self.rows);
        // A row's run of cells is a run of `order`.
        rows.flat_map(move |row| {
            let starts = (
                self.starts.get(row * self.columns + columns.start),
                self.starts.get(row * self.columns + columns.end),
            );
            let run = match starts {
                (Some(&from), Some(&to)) => self.order.get(from..to),
                _ => None,
            };
            run.unwrap_or_default().iter().copied()
        })
    }
}

impl Casters {
    /// Calls `shaded` once with each of `points`, which `sheet` was laid over, that the casters
    /// shade.
    pub fn shade(
        &self,
        (sheet, outlines): (&mut Sheet, &Outlines),
        points: &[Point],
        mut shaded: impl FnMut(usize),
    ) {
        let ray = self.toward_sun;
        let facing = dot(sheet.normal, ray);
        let seen = sheet.corners.map(|corner| on(outlines.axes, corner));
        let around = widened(bounds(&seen), MARGIN);
        let grazing = facing < GRAZING;
        let mut near = std::mem::take(&mut sheet.near);
        near.clear();
        let casters = self.casters.iter().zip(&outlines.bounds).enumerate();
        for (k, (caster, &whole)) in casters {
            if !overlap(whole, around) {
                continue;
            }
            let found = if grazing {
                front(caster, sheet, facing, |q| on(outlines.axes, q), 0.0)
            } else {
                front(
                    caster,
                    sheet,
                    facing,
                    |q| sheet.cast(q, ray, facing),
                    facing,
                )
            };
            near.extend(found.map(|bounds| (k, bounds)));
        }
        if !near.is_empty() {
            if grazing {
                sheet.seen.clear();
                sheet
                    .seen
                    .extend(points.iter().map(|&p| on(outlines.axes, p)));
                sheet.laid.fill(&sheet.seen);
            }
            let grid = if grazing { &sheet.laid } else { &sheet.flat };
            self.test(grid, (&near, points), &mut sheet.shaded, &mut shaded);
        }
        sheet.near = near;
    }

    /// Tests each of `points` in `grid` against each caster `near` whose bounds hold its cell.
    fn test(
        &self,
        grid: &Grid,
        (near, points): (&[(usize, Bounds)], &[Point]),
        marks: &mut Vec<bool>,
        shaded: &mut impl FnMut(usize),
    ) {
        let ray = self.toward_sun;
        marks.clear();
        marks.resize(points.len(), false);
        for &(k, bounds) in near {
            let Some(caster) = self.casters.get(k) else {
                continue;
            };
            for at in grid.within(bounds) {
                mark(caster, (points, at), ray, marks);
            }
        }
        for (at, _) in marks.iter().enumerate().filter(|&(_, &mark)| mark) {
            shaded(at);
        }
    }

    /// Whether any caster blocks the ray from `point`: every caster tested.
    #[cfg(test)]
    pub fn block(&self, point: Point) -> bool {
        self.casters
            .iter()
            .any(|c| c.blocks(point, self.toward_sun))
    }

    /// Each caster's whole outline seen along the ray: what every sheet's `shade` under this sun
    /// reads.
    pub fn outlines(&self) -> Outlines {
        let across = square_to(self.toward_sun);
        let axes = [across, cross(self.toward_sun, across)];
        let bounds = self
            .casters
            .iter()
            .map(|caster| match &caster.shape {
                Shape::Triangle(triangle) => {
                    widened(bounds(&triangle.corners.map(|q| on(axes, q))), MARGIN)
                }
                Shape::Sphere { .. } | Shape::Cylinder { .. } | Shape::Cone { .. } => {
                    let at = on(axes, caster.centre);
                    widened([at, at], caster.radius + MARGIN)
                }
            })
            .collect();
        Outlines { axes, bounds }
    }
}

/// Marks the `at`th of `points` where `caster` blocks its ray and nothing marked it before.
fn mark(caster: &Caster, (points, at): (&[Point], usize), ray: Point, marks: &mut [bool]) {
    if let (Some(&point), Some(mark)) = (points.get(at), marks.get_mut(at)) {
        *mark = *mark || caster.blocks(point, ray);
    }
}

/// The bounds, by `place`, of `caster`'s part in front of `sheet`'s plane where the sun stands
/// clear of it at `facing`; none where it lies wholly behind, as a module's own plane rules a
/// caster out. A ball reaches its radius over `stretch`, the cosine its shadow stretches by where
/// it is cast onto the plane, or its radius where it is not (0).
fn front(
    caster: &Caster,
    sheet: &Sheet,
    facing: f64,
    place: impl Fn(Point) -> [f64; 2],
    stretch: f64,
) -> Option<Bounds> {
    let height = |q: Point| dot(sub(q, sheet.origin), sheet.normal);
    // A ray from a point counts from CLEARANCE on, by then that far over the plane per `facing`.
    let floor = if facing < FACING {
        f64::NEG_INFINITY
    } else {
        CLEARANCE.mul_add(facing / 2.0, -SLACK)
    };
    match &caster.shape {
        Shape::Triangle(triangle) => {
            let mut found: Option<Bounds> = None;
            in_front(triangle.corners, (height, floor), |q| {
                let [a, b] = place(q);
                let [low, high] = found.unwrap_or([[a, b]; 2]);
                found = Some([
                    [low[0].min(a), low[1].min(b)],
                    [high[0].max(a), high[1].max(b)],
                ]);
            });
            found.map(|found| widened(found, MARGIN))
        }
        Shape::Sphere { .. } | Shape::Cylinder { .. } | Shape::Cone { .. } => {
            if height(caster.centre) + caster.radius < floor {
                return None;
            }
            let at = place(caster.centre);
            let reach = if stretch > 0.0 {
                caster.radius / stretch
            } else {
                caster.radius
            };
            Some(widened([at, at], reach + MARGIN))
        }
    }
}

/// Hands `corner` each corner of the part of the triangle `corners` at least `floor` above the
/// plane, by `height`.
fn in_front(
    corners: [Point; 3],
    (height, floor): (impl Fn(Point) -> f64, f64),
    mut corner: impl FnMut(Point),
) {
    if floor.is_infinite() {
        corners.into_iter().for_each(corner);
        return;
    }
    let edges = corners.iter().zip(corners.iter().cycle().skip(1));
    for (&from, &to) in edges {
        let (h, next) = (height(from) - floor, height(to) - floor);
        if h >= 0.0 {
            corner(from);
        }
        if (h >= 0.0) != (next >= 0.0) {
            corner(offset(from, sub(to, from), h / (h - next)));
        }
    }
}

/// Whether two bounds share any place.
fn overlap([low, high]: Bounds, [other_low, other_high]: Bounds) -> bool {
    low[0] <= other_high[0]
        && other_low[0] <= high[0]
        && low[1] <= other_high[1]
        && other_low[1] <= high[1]
}

/// `q` along `axes`.
fn on([across, up]: [Point; 2], q: Point) -> [f64; 2] {
    [dot(q, across), dot(q, up)]
}

/// A direction square to `ray`, one long: level where the ray is not upright.
fn square_to(ray: Point) -> Point {
    let level = cross(ray, [0.0, 0.0, 1.0]);
    let long = dot(level, level).sqrt();
    if long > 1e-6 {
        level.map(|x| x / long)
    } else {
        [1.0, 0.0, 0.0]
    }
}

/// The smallest and largest of `places` along each axis.
fn bounds(places: &[[f64; 2]]) -> Bounds {
    let start = [[f64::INFINITY; 2], [f64::NEG_INFINITY; 2]];
    let [low, high] = places.iter().fold(start, |[low, high], &[a, b]| {
        [
            [low[0].min(a), low[1].min(b)],
            [high[0].max(a), high[1].max(b)],
        ]
    });
    if places.is_empty() {
        [[0.0; 2]; 2]
    } else {
        [low, high]
    }
}

fn widened([low, high]: Bounds, by: f64) -> Bounds {
    [low.map(|x| x - by), high.map(|x| x + by)]
}

/// The dot product unfused: wasm32 has no fused multiply-add, and a software one costs more than
/// the rounding it saves in bounds that `MARGIN` widens. Only bounds are found with it; every
/// point's test is the module's.
#[expect(
    clippy::suboptimal_flops,
    reason = "wasm32's fused multiply-add is a call into software"
)]
fn dot(a: Point, b: Point) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

/// `by` along `along` from `p`, unfused as `dot` is.
#[expect(
    clippy::suboptimal_flops,
    reason = "wasm32's fused multiply-add is a call into software"
)]
fn offset(p: Point, along: Point, by: f64) -> Point {
    [
        p[0] + by * along[0],
        p[1] + by * along[1],
        p[2] + by * along[2],
    ]
}

/// Which cell `size` long a place `along` an axis from the first cell's corner lies in; none
/// before it.
#[expect(
    clippy::cast_possible_truncation,
    clippy::cast_sign_loss,
    reason = "a scene's cells are far within usize"
)]
fn cell(along: f64, size: f64) -> Option<usize> {
    (along >= 0.0).then(|| (along / size).floor() as usize)
}
