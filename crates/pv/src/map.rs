//! Irradiance maps (ADR 37): a plane's year of light at points on it, by the year's run's shading
//! and sky model, without a pass over the year per point. The year's beam and circumsolar light on
//! the plane is binned once onto the shading table's sky grid; a point's irradiation is that sum
//! over the nodes whose sun reaches it, and the isotropic sky by its sky view.

use crate::estimate::sky;
use crate::perez::{Split, cos_incidence};
use crate::shade::{Casters, Outlines, Sheet, normal};
use crate::shading::{AZIMUTHS, ELEVATIONS, nearest, sun_at};
use crate::sky_view::Weights;
use crate::{Horizon, Location, Occluder, Plane, Point, Sun, Weather};

/// A plane and points on it, each lifted a little off it toward its front, as a module is.
#[derive(Debug, Clone, PartialEq)]
pub struct MapPlane {
    pub plane: Plane,
    pub points: Vec<Point>,
}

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
    mapped(sky, occluders, planes, |casters, sheet, points, shaded| {
        casters.shade(sheet, points, shaded);
    })
}

/// The same with every point tested against every caster: what finding the points a caster's
/// shadow may fall on must never change.
#[cfg(test)]
pub fn irradiance_maps_exhaustively(
    sky: &MapSky,
    occluders: &[Occluder],
    planes: &[MapPlane],
) -> Vec<Vec<f64>> {
    mapped(sky, occluders, planes, |casters, _, points, shaded| {
        for (at, &point) in points.iter().enumerate() {
            if casters.block(point) {
                shaded(at);
            }
        }
    })
}

/// The maps, each node's shaded points found by `shading`: it calls its last argument once with
/// each point of a plane's the casters under one sun shade.
fn mapped(
    sky: &MapSky,
    occluders: &[Occluder],
    planes: &[MapPlane],
    shading: impl Fn(&Casters, (&mut Sheet, &Outlines), &[Point], &mut dyn FnMut(usize)),
) -> Vec<Vec<f64>> {
    let binned = bin(sky, planes);
    let mut sheets: Vec<Sheet> = planes
        .iter()
        .map(|plane| Sheet::of(normal(plane.plane), &plane.points))
        .collect();
    let mut closed: Vec<Vec<Closed>> = planes
        .iter()
        .map(|plane| vec![Closed::default(); plane.points.len()])
        .collect();
    for node in 0..ELEVATIONS * AZIMUTHS {
        let sun = sun_at(node);
        let mut casters = None;
        let each = planes.iter().zip(&binned).zip(&mut sheets).zip(&mut closed);
        for (((plane, bins), sheet), closed) in each {
            let Some(lost) = bins.at(node, plane.plane, sun) else {
                continue;
            };
            let (casters, outlines) = casters.get_or_insert_with(|| {
                let casters = Casters::under(sun, occluders);
                let outlines = casters.outlines();
                (casters, outlines)
            });
            shading(casters, (sheet, outlines), &plane.points, &mut |at| {
                close(closed, at, lost);
            });
        }
    }
    binned
        .iter()
        .zip(&closed)
        .map(|(bins, closed)| closed.iter().map(|c| bins.irradiation(*c)).collect())
        .collect()
}

/// Adds `lost` to what the `at`th point lost.
fn close(closed: &mut [Closed], at: usize, lost: Closed) {
    if let Some(closed) = closed.get_mut(at) {
        closed.beam += lost.beam;
        closed.open += lost.open;
    }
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
    /// What a point loses where the casters under the sun at `node` shade it: none where the
    /// node brings `plane` nothing, or where the plane faces away from it, as the shading table
    /// shades no module at a node behind its plane.
    fn at(&self, node: usize, plane: Plane, sun: Sun) -> Option<Closed> {
        if cos_incidence(plane, sun) <= 0.0 {
            return None;
        }
        let beam = self.beam.get(node).copied().unwrap_or(0.0);
        let open = self.weights.open.get(node).copied().unwrap_or(0.0);
        (beam > 0.0 || open > 0.0).then_some(Closed { beam, open })
    }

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
