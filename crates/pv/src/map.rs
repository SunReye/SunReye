//! Irradiance maps (ADR 37): a plane's year of light at points on it, by the year's run's shading
//! and sky model, without a pass over the year per point. The year's beam and circumsolar light on
//! the plane is binned once onto the shading table's sky grid; a point's irradiation is that sum
//! over the nodes whose sun reaches it, and the isotropic sky by its sky view.

use std::collections::BTreeMap;

use crate::estimate::sky;
use crate::perez::{Split, cos_incidence};
use crate::shade::{Casters, Face, Near, dot, normal, sub};
use crate::shading::{AZIMUTHS, ELEVATIONS, nearest, sun_at};
use crate::sky_view::Weights;
use crate::{Horizon, Location, Occluder, Plane, Point, Weather};

/// A plane and points on it, each lifted a little off it toward its front, as a module is.
#[derive(Debug, Clone, PartialEq)]
pub struct MapPlane {
    pub plane: Plane,
    pub points: Vec<Point>,
}

/// Metres a patch of a plane's points spans at most along each axis: the casters that can reach
/// a patch are found once per node, and each of its points is tested against those alone.
const PATCH: f64 = 2.0;

/// What a map is run under, as a year's run: where the plant stands, the weather, each sample
/// held for `step` seconds, and the horizon profile the caller supplies, if any.
#[derive(Debug, Clone, Copy)]
pub struct MapSky<'a> {
    pub location: Location,
    pub weather: &'a [Weather],
    pub step: i64,
    pub horizon: Option<&'a Horizon>,
}

/// Each point's irradiation under `sky` in kWh/m², shaded by `occluders`.
///
/// It is the year's run's light on a substring there before the glass takes its share.
#[must_use]
pub fn irradiance_maps(sky: &MapSky, occluders: &[Occluder], planes: &[MapPlane]) -> Vec<Vec<f64>> {
    let binned = bin(sky, planes);
    let patched: Vec<Patched> = planes.iter().map(Patched::of).collect();
    let mut closed: Vec<Vec<Closed>> = planes
        .iter()
        .map(|plane| vec![Closed::default(); plane.points.len()])
        .collect();
    for node in 0..ELEVATIONS * AZIMUTHS {
        let sun = sun_at(node);
        let mut casters = None;
        let each = planes.iter().zip(&binned).zip(&patched).zip(&mut closed);
        for (((plane, bins), patched), closed) in each {
            let beam = bins.beam.get(node).copied().unwrap_or(0.0);
            // The table closes a node of the sky only where the plane faces it.
            let facing = cos_incidence(plane.plane, sun) > 0.0;
            let open = if facing {
                bins.weights.open.get(node).copied().unwrap_or(0.0)
            } else {
                0.0
            };
            if beam <= 0.0 && open <= 0.0 {
                continue;
            }
            let casters = casters.get_or_insert_with(|| Casters::under(sun, occluders));
            patched.close(casters, &plane.points, Closed { beam, open }, closed);
        }
    }
    binned
        .iter()
        .zip(&closed)
        .map(|(bins, closed)| closed.iter().map(|c| bins.irradiation(*c)).collect())
        .collect()
}

/// A plane's year of light, in Wh/m².
struct Binned {
    /// Beam and circumsolar light by the node nearest its sun.
    beam: Vec<f64>,
    /// The same from a sun below the grid's horizon, which no node shades.
    low: f64,
    /// The isotropic sky and its horizon band, the whole sky seen.
    isotropic: f64,
    /// Ground-reflected light, and what the year's run's floor at no sky diffuse adds back where
    /// the horizon band takes more than the sky gives (Perez's F2 below 0).
    rest: f64,
    weights: Weights,
}

impl Binned {
    /// Of a point that lost the beam and the sky view `closed`, in kWh/m².
    fn irradiation(&self, closed: Closed) -> f64 {
        let beam: f64 = self.beam.iter().sum::<f64>() + self.low - closed.beam;
        let sky = self.weights.view(closed.open) * self.isotropic;
        (beam + sky + self.rest) / 1000.0
    }
}

/// Each plane's year of light, binned.
fn bin(
    &MapSky {
        location,
        weather,
        step,
        horizon,
    }: &MapSky,
    planes: &[MapPlane],
) -> Vec<Binned> {
    let mut binned: Vec<Binned> = planes
        .iter()
        .map(|plane| Binned {
            beam: vec![0.0; ELEVATIONS * AZIMUTHS],
            low: 0.0,
            isotropic: 0.0,
            rest: 0.0,
            weights: Weights::under(plane.plane, horizon),
        })
        .collect();
    // Each plane's view above the horizon alone: an unshaded point's, as an unshaded substring's.
    let views: Vec<f64> = binned.iter().map(|bins| bins.weights.view(0.0)).collect();
    #[expect(
        clippy::cast_precision_loss,
        reason = "a step is seconds, far below 2^52"
    )]
    let hours = step as f64 / 3600.0;
    for sample in weather {
        // Dark: nothing to model, as the year's run skips it.
        if sample.ghi <= 0.0 && sample.dni <= 0.0 && sample.dhi <= 0.0 {
            continue;
        }
        let sky = sky(location, sample);
        let elevation = 90.0 - sky.sun.zenith;
        let sun = horizon.is_none_or(|h| elevation >= h.elevation(sky.sun.azimuth));
        let node = (elevation >= 0.0).then(|| nearest(elevation, sky.sun.azimuth));
        for ((bins, plane), &view) in binned.iter_mut().zip(planes).zip(&views) {
            let split = Split::of(plane.plane, &sky);
            let (beam, circumsolar) = if sun {
                (split.beam, split.circumsolar)
            } else {
                (0.0, 0.0)
            };
            let from_sun = (beam + circumsolar) * hours;
            match node.and_then(|node| bins.beam.get_mut(node)) {
                Some(bin) => *bin += from_sun,
                None => bins.low += from_sun,
            }
            let linear = view.mul_add(split.isotropic, circumsolar);
            bins.isotropic = split.isotropic.mul_add(hours, bins.isotropic);
            bins.rest = (split.ground + linear.max(0.0) - linear).mul_add(hours, bins.rest);
        }
    }
    binned
}

/// What a point lost: the beam and circumsolar light of the nodes it is shaded from, in Wh/m²,
/// and their share of its plane's open sky.
#[derive(Debug, Clone, Copy, Default)]
struct Closed {
    beam: f64,
    open: f64,
}

/// A plane's points in patches near one another, and the face around them all.
struct Patched {
    whole: Face,
    patches: Vec<(Face, Vec<usize>)>,
}

impl Patched {
    fn of(plane: &MapPlane) -> Self {
        let normal = normal(plane.plane);
        let mut cells: BTreeMap<[i64; 3], Vec<usize>> = BTreeMap::new();
        for (at, point) in plane.points.iter().enumerate() {
            #[expect(
                clippy::cast_possible_truncation,
                reason = "a scene's metres over a patch's are far within i64"
            )]
            let cell = point.map(|x| (x / PATCH).floor() as i64);
            cells.entry(cell).or_default().push(at);
        }
        let around =
            |points: &[usize]| face(normal, points.iter().filter_map(|&at| plane.points.get(at)));
        let all: Vec<usize> = (0..plane.points.len()).collect();
        Self {
            whole: around(&all),
            patches: cells
                .into_values()
                .map(|points| (around(&points), points))
                .collect(),
        }
    }

    /// Adds `lost` to each point the casters under one sun shade.
    fn close(&self, casters: &Casters, points: &[Point], lost: Closed, closed: &mut [Closed]) {
        let near = casters.near(&self.whole);
        if near.is_empty() {
            return;
        }
        for (patch, of_patch) in &self.patches {
            let near = near.within(patch);
            if near.is_empty() {
                continue;
            }
            for &at in of_patch {
                close_at(&near, (points, at), lost, closed);
            }
        }
    }
}

/// Adds `lost` to the `at`th point where the casters `near` it shade it.
fn close_at(near: &Near, (points, at): (&[Point], usize), lost: Closed, closed: &mut [Closed]) {
    let shaded = points.get(at).is_some_and(|&point| near.blocks(point));
    if let (true, Some(closed)) = (shaded, closed.get_mut(at)) {
        closed.beam += lost.beam;
        closed.open += lost.open;
    }
}

/// The face around `points` on a plane facing `normal`: their middle and the farthest from it.
fn face<'a>(normal: Point, points: impl Iterator<Item = &'a Point> + Clone) -> Face {
    let (sum, count) = points.clone().fold(([0.0; 3], 0.0), |(sum, count), p| {
        ([sum[0] + p[0], sum[1] + p[1], sum[2] + p[2]], count + 1.0)
    });
    let centre = if count > 0.0 {
        sum.map(|x| x / count)
    } else {
        sum
    };
    let reach = points
        .map(|&p| dot(sub(p, centre), sub(p, centre)).sqrt())
        .fold(0.0, f64::max);
    Face {
        centre,
        normal,
        reach,
    }
}
