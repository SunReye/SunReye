//! Irradiance maps (ADR 37): each roof face's year of light in kWh/m², sampled on a square grid
//! in its plane aligned to its eave, by the year's run's shading and sky model, keyed by the
//! face's id. A map needs no modules.
//!
//! Every point is in the scene's coordinates (metres: +x east, +y up, -z north).

use serde::Deserialize;
use sunreye_pv::{Horizon, Location, MapPlane, MapSky, Occluder, Plane, irradiance_maps};

use crate::flat::{Flat, cross};
use crate::items::pane::FIELD;
use crate::plant::east_north_up;
use crate::results::Steps;
use crate::roof::{self, Frame};
use crate::scene::Scene;
use crate::{Code, Id, Refusal};

/// Metres between a map's samples, where the scene stays within `CAP`.
pub const SPACING: f64 = 0.5;
/// The most samples on faces a scene's maps take: past it every map is coarsened alike.
pub const CAP: usize = 10_000;

/// What the maps are run under: where the plant stands, the weather at a fixed step and the far
/// horizon, as a year's run is given them.
#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MapRun {
    /// Degrees, north and east positive.
    pub latitude: f64,
    pub longitude: f64,
    pub weather: Steps,
    /// The far horizon as `[azimuth, elevation]` pairs, one per degree from −180 going east
    /// (ADR 17).
    #[serde(default)]
    pub horizon: Option<Vec<[f64; 2]>>,
}

/// Every face's map, in the scene's order of buildings, parts and faces.
#[derive(Clone, Debug, PartialEq)]
pub struct Maps {
    pub faces: Vec<FaceMap>,
}

/// A face's map: `columns` along its eave by `rows` up its slope, each sample `spacing` square.
///
/// Sample (column, row) spans `column` to `column + 1` samples along `across` from `origin` and
/// `row` to `row + 1` along `up`, its value read at its middle and kept at
/// `row × columns + column`.
#[derive(Clone, Debug, PartialEq)]
pub struct FaceMap {
    pub id: Id,
    /// A corner of the grid, on the face's plane.
    pub origin: [f64; 3],
    /// Along the eave and up the face's plane, one long; a level face's as it lays modules.
    pub across: [f64; 3],
    pub up: [f64; 3],
    /// Metres.
    pub spacing: f64,
    pub columns: u32,
    pub rows: u32,
    /// kWh/m² a year; NaN where a sample's middle lies off the face.
    pub values: Vec<f64>,
}

/// The maps of every face of `scene` shaded by `occluders`, under `run`.
///
/// # Errors
/// `invalid_number` for weather or a horizon of another shape, as a year's run refuses them.
pub fn of(scene: &Scene, occluders: &[Occluder], run: &MapRun) -> Result<Maps, Refusal> {
    let weather = run.weather.samples()?;
    let horizon = run
        .horizon
        .as_deref()
        .map(Horizon::new)
        .transpose()
        .map_err(|_| Refusal::of(Code::InvalidNumber))?;
    let sheets = sheets(scene);
    let spacing = spacing(&sheets);
    let grids: Vec<Grid> = sheets.iter().map(|sheet| sheet.grid(spacing)).collect();
    let planes: Vec<MapPlane> = grids
        .iter()
        .zip(&sheets)
        .map(|(grid, sheet)| MapPlane {
            plane: sheet.plane,
            points: grid.lifted(sheet),
        })
        .collect();
    let location = Location {
        latitude: run.latitude,
        longitude: run.longitude,
    };
    let sky = MapSky {
        location,
        weather: &weather,
        step: run.weather.step,
        horizon: horizon.as_ref(),
    };
    let values = irradiance_maps(&sky, occluders, &planes);
    let faces = grids
        .into_iter()
        .zip(&sheets)
        .zip(values)
        .map(|((grid, sheet), values)| grid.map(sheet, spacing, &values))
        .collect();
    Ok(Maps { faces })
}

/// Where face `id`'s silhouette is seen from (ADR 37, #1002): its plane and its middle, lifted off
/// it as a module lies, in `pv`'s frame. None for an id that is no face.
pub fn centre(scene: &Scene, id: Id) -> Option<(Plane, [f64; 3])> {
    let sheet = sheets(scene).into_iter().find(|sheet| sheet.id == id)?;

    Some((
        sheet.plane,
        east_north_up(offset(sheet.from, sheet.normal, FIELD)),
    ))
}

/// The spacing every map takes: `SPACING`, or wider where the scene's samples would pass `CAP`.
fn spacing(sheets: &[Sheet]) -> f64 {
    let count = |spacing| -> usize { sheets.iter().map(|s| s.grid(spacing).on.len()).sum() };
    let at_most = count(SPACING);
    if at_most <= CAP {
        return SPACING;
    }
    #[expect(
        clippy::cast_precision_loss,
        reason = "sample counts are far below 2^52"
    )]
    let mut spacing = SPACING * (at_most as f64 / CAP as f64).sqrt();
    // A face's outline rounds its count up and down: widen until the scene stays within.
    while count(spacing) > CAP {
        spacing *= 1.01;
    }
    spacing
}

/// A face as its map lies on it: its plane, its axes in space and its extent along them.
struct Sheet {
    id: Id,
    plane: Plane,
    frame: Frame,
    /// A point of the face, from which `low` and `high` are measured along `across` and `up`.
    from: [f64; 3],
    across: [f64; 3],
    up: [f64; 3],
    /// Out of its front.
    normal: [f64; 3],
    low: Flat,
    high: Flat,
}

/// Every face a module may lie on, roof faces and fixed faces, in the scene's order.
fn sheets(scene: &Scene) -> Vec<Sheet> {
    let mut sheets = Vec::new();
    for building in &scene.buildings {
        for part in &building.parts {
            let roof = roof::of(building, part);
            let roofed = roof.faces.iter().map(|(id, _)| *id);
            let fixed = part.fixed_faces.iter().map(|face| face.id);
            let frames = roofed
                .chain(fixed)
                .filter_map(|id| Some((id, Frame::on(part, &roof, id)?)));
            sheets.extend(frames.map(|(id, frame)| Sheet::of(id, frame)));
        }
    }
    sheets
}

impl Sheet {
    fn of(id: Id, frame: Frame) -> Self {
        let (tilt, azimuth) = frame.plane();
        let in_space = |[x, z]: Flat| [x, frame.height([x, z]), z];
        let middle = frame.middle();
        let from = in_space(middle);
        let along = |[dx, dz]: Flat| {
            let to = in_space([middle[0] + dx, middle[1] + dz]);
            unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]])
        };
        let (across, up) = (along(frame.across), along(frame.up));
        let normal = unit(cross3(across, up));
        let normal = if normal[1] < 0.0 {
            normal.map(|x| -x)
        } else {
            normal
        };
        let measured = frame.pieces().iter().flatten().map(|&corner| {
            let at = in_space(corner);
            let to = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
            [dot3(to, across), dot3(to, up)]
        });
        let (low, high) = measured.fold(
            ([f64::INFINITY; 2], [f64::NEG_INFINITY; 2]),
            |(low, high), [a, b]| {
                (
                    [low[0].min(a), low[1].min(b)],
                    [high[0].max(a), high[1].max(b)],
                )
            },
        );
        Self {
            id,
            plane: Plane { tilt, azimuth },
            frame,
            from,
            across,
            up,
            normal,
            low,
            high,
        }
    }

    /// The point `[a, b]` along `across` and `up`, on the face's plane.
    const fn at(&self, [a, b]: Flat) -> [f64; 3] {
        offset(offset(self.from, self.across, a), self.up, b)
    }

    /// Whether `point`, on the face's plane, lies on the face, seen from above.
    fn holds(&self, [x, _, z]: [f64; 3]) -> bool {
        self.frame
            .pieces()
            .iter()
            .any(|piece| inside(piece, [x, z]))
    }

    /// Its grid at `spacing`.
    fn grid(&self, spacing: f64) -> Grid {
        let sized = |k: usize| {
            let long = self
                .high
                .get(k)
                .zip(self.low.get(k))
                .map_or(0.0, |(h, l)| h - l);
            #[expect(
                clippy::cast_possible_truncation,
                clippy::cast_sign_loss,
                reason = "a face's samples, rounded up, are far within u32"
            )]
            let count = (long / spacing - 1e-9).ceil().max(1.0) as u32;
            count
        };
        let (columns, rows) = (sized(0), sized(1));
        let middle = |n: u32, low: f64| (f64::from(n) + 0.5).mul_add(spacing, low);
        let on = (0..rows)
            .flat_map(|row| (0..columns).map(move |column| (column, row)))
            .enumerate()
            .filter_map(|(at, (column, row))| {
                let point = self.at([middle(column, self.low[0]), middle(row, self.low[1])]);
                self.holds(point).then_some((at, point))
            })
            .collect();
        Grid { columns, rows, on }
    }
}

/// A face's grid at one spacing: its size, and each sample on the face by its place among the
/// values with its middle.
struct Grid {
    columns: u32,
    rows: u32,
    on: Vec<(usize, [f64; 3])>,
}

impl Grid {
    /// Its samples on the face, lifted as a module is off it, in `pv`'s frame.
    fn lifted(&self, sheet: &Sheet) -> Vec<[f64; 3]> {
        let lift = |&(_, point)| east_north_up(offset(point, sheet.normal, FIELD));
        self.on.iter().map(lift).collect()
    }

    fn map(self, sheet: &Sheet, spacing: f64, values: &[f64]) -> FaceMap {
        let size = usize::try_from(self.columns * self.rows).unwrap_or(0);
        let mut all = vec![f64::NAN; size];
        for (&(at, _), &value) in self.on.iter().zip(values) {
            if let Some(sample) = all.get_mut(at) {
                *sample = value;
            }
        }
        FaceMap {
            id: sheet.id,
            origin: sheet.at(sheet.low),
            across: sheet.across,
            up: sheet.up,
            spacing,
            columns: self.columns,
            rows: self.rows,
            values: all,
        }
    }
}

/// Whether `at` lies within the convex `piece`, wound either way.
fn inside(piece: &[Flat], at: Flat) -> bool {
    let sides = piece.iter().zip(piece.iter().cycle().skip(1));
    let turns: Vec<f64> = sides.map(|(&a, &b)| cross(a, b, at)).collect();
    turns.iter().all(|&turn| turn >= 0.0) || turns.iter().all(|&turn| turn <= 0.0)
}

/// `by` along `along` from `point`.
const fn offset([x, y, z]: [f64; 3], [dx, dy, dz]: [f64; 3], by: f64) -> [f64; 3] {
    [by.mul_add(dx, x), by.mul_add(dy, y), by.mul_add(dz, z)]
}

fn unit(v: [f64; 3]) -> [f64; 3] {
    let long = dot3(v, v).sqrt();
    if long > 0.0 { v.map(|x| x / long) } else { v }
}

fn dot3(a: [f64; 3], b: [f64; 3]) -> f64 {
    a[0].mul_add(b[0], a[1].mul_add(b[1], a[2] * b[2]))
}

fn cross3(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [
        a[1].mul_add(b[2], -a[2] * b[1]),
        a[2].mul_add(b[0], -a[0] * b[2]),
        a[0].mul_add(b[1], -a[1] * b[0]),
    ]
}
