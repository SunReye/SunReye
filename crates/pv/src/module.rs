//! The module kind of the plan (ADR 34): a module's substrings under one sky. It hands up their
//! light, which its string joins in series with its neighbours', or, with an optimizer, its own
//! maximum power.

use crate::diode::{Diode, fit};
use crate::perez::{Light, Split, cos_incidence};
use crate::shade::Casters;
use crate::string::{Curve, Shared, circuits};
use crate::{ModuleType, Place, Plane, Sky, cell_temperature};

/// Martin and Ruiz 2001, pvlib's default for glass-fronted modules.
const MARTIN_RUIZ_AR: f64 = 0.16;
/// pvlib's `martin_ruiz_diffuse` sky factor stays within 0.951–0.957 from 0° to 90° tilt.
const DIFFUSE_IAM: f64 = 0.95;
/// ADR 17: an optimized module delivers its own maximum power less 1 %.
const OPTIMIZER: f64 = 0.99;

/// The optical stages a tally holds.
pub const LIGHT: usize = 6;

/// A module type as a plan holds it: its datasheet and the circuit fitted to it, once.
#[derive(Debug)]
pub struct Kind {
    pub datasheet: ModuleType,
    /// None where the datasheet has no circuit: its modules give nothing.
    pub reference: Option<Diode>,
}

impl Kind {
    pub fn of(datasheet: &ModuleType) -> Self {
        Self {
            datasheet: *datasheet,
            reference: fit(datasheet),
        }
    }

    /// How many substrings its bypass diodes split a module into.
    pub fn parts(&self) -> u8 {
        self.datasheet.bypass_diodes.max(1)
    }
}

/// A module of a plan, or several alike: the same type on the same plane, unplaced, as a string
/// without placed modules counts them (ADR 34).
#[derive(Debug)]
pub struct Module {
    /// Its type, among the plan's.
    pub kind: usize,
    pub plane: Plane,
    /// Without a place nothing shades it.
    pub place: Option<Place>,
    /// ADR 17's optimizer, until optimizers are a kind of their own.
    pub optimized: bool,
    /// How many modules it stands for; more than one only without a place.
    pub like: u32,
    /// Where its substrings start among the plan's, in plan order: its place in a row of the
    /// shading table and among the sky views.
    pub first: usize,
}

/// What a module hands up its DC port under one sky.
pub struct Dc {
    pub lit: Lit,
    /// With an optimizer: tracked on its own.
    pub own: Option<Own>,
    /// How many modules alike it stands for.
    pub like: u32,
}

/// A module at its own maximum power point.
pub struct Own {
    /// Its substrings by the circuits they share.
    pub shared: Vec<Shared>,
    /// Amperes and watts at its peak.
    pub current: f64,
    pub power: f64,
    /// What its optimizer passes on of that power, of 1.
    pub efficiency: f64,
}

impl Module {
    /// Its curve upward: its substrings' light under `sky`, and its own peak where it has an
    /// optimizer. Its operating point comes down to its string alone, and it has no check of
    /// its own.
    pub fn up(&self, kind: &Kind, sky: &Sky, light: Rays) -> Dc {
        let lit = self.lit(kind, sky, light);
        let own = match (&kind.reference, self.optimized) {
            (Some(reference), true) => {
                let shared = circuits(reference, &kind.datasheet, lit.lights().collect());
                let (current, power) = Curve::peak_of(&shared);
                Some(Own {
                    shared,
                    current,
                    power,
                    efficiency: OPTIMIZER,
                })
            }
            _ => None,
        };
        Dc {
            lit,
            own,
            like: self.like,
        }
    }

    /// Its substrings under one sky, each with its own sky view: the effective irradiance each
    /// takes, in W/m², with its light at each optical stage, and its cells' temperature. A
    /// shaded substring loses its beam and the circumsolar part of its diffuse light, which come
    /// from the same patch of sky.
    fn lit(&self, kind: &Kind, sky: &Sky, Rays { shade, open }: Rays) -> Lit {
        let split = Split::of(self.plane, sky);
        let parts = usize::from(kind.parts());
        let views: Vec<f64> = open.of(self.first, parts).collect();
        let beam = split.beam * incidence_loss(cos_incidence(self.plane, sky.sun));
        let mut shaded = vec![false; parts];
        if open.sun && (beam > 0.0 || split.circumsolar > 0.0) {
            shade.mark(&kind.datasheet, self, &mut shaded);
        }
        // The scene's shade, of beam or of sky, leaves the cells' warmth: modules alike stay alike.
        let open_sky = Light {
            sun: open.sun,
            view: open.warming(self.first),
        };
        let warming =
            if open.sun { split.beam } else { 0.0 } + split.sky_diffuse(open_sky) + split.ground;
        let cell = cell_temperature(warming, sky.temperature, sky.wind);
        let parts = views
            .iter()
            .zip(&shaded)
            .map(|(&view, &shaded)| part(&split, beam, open, (open_sky.view, view), shaded))
            .collect();
        Lit { parts, cell }
    }
}

/// A substring of a plane that takes `beam` through its glass where the sun reaches it, under
/// what `open` leaves of the sky: its plane's view above the horizon alone and its own, and
/// whether the scene shades it.
fn part(
    split: &Split,
    beam: f64,
    open: Open,
    (horizon_view, view): (f64, f64),
    shaded: bool,
) -> Part {
    let sun = open.sun && !shaded;
    let diffuse = (split.sky_diffuse(Light { sun, view }) + split.ground) * DIFFUSE_IAM;
    let glass = if sun { beam + diffuse } else { diffuse };
    let effective = glass * open.clean;
    let seen = |sun: bool, view| {
        (if sun { split.beam } else { 0.0 }) + split.sky_diffuse(Light { sun, view }) + split.ground
    };
    Part {
        effective,
        light: [
            seen(true, 1.0),
            seen(open.sun, horizon_view),
            seen(sun, horizon_view),
            seen(sun, view),
            glass,
            effective,
        ],
    }
}

/// What reaches a plan's modules under one sky: the scene's beam shade and what a horizon and
/// the scene leave of the sky.
#[derive(Clone, Copy)]
pub struct Rays<'a> {
    pub shade: Shade<'a>,
    pub open: Open<'a>,
}

/// Where a plan's shaded substrings come from.
#[derive(Clone, Copy)]
pub enum Shade<'a> {
    /// Traced toward the sky's sun.
    Traced(&'a Casters),
    /// Looked up: how much of each of the plan's substrings lies in shade, in plan order.
    Looked(&'a [u8]),
}

impl Shade<'_> {
    /// Marks each substring of `module`, in `shaded`, that loses its beam.
    fn mark(self, module_type: &ModuleType, module: &Module, shaded: &mut [bool]) {
        match self {
            Self::Traced(casters) => {
                if let Some(place) = module.place {
                    casters.mark(module_type, module.plane, place, shaded);
                }
            }
            Self::Looked(looked) => {
                let of_module = looked
                    .get(module.first..module.first + shaded.len())
                    .unwrap_or_default();
                for (mark, &looked) in shaded.iter_mut().zip(of_module) {
                    *mark = looked > 0;
                }
            }
        }
    }
}

/// What a horizon and the scene leave a plan's substrings of the sky (ADR 17).
#[derive(Clone, Copy)]
pub struct Open<'a> {
    /// The sun stands above the horizon.
    pub sun: bool,
    /// Each substring's sky view, in plan order; empty for the whole sky.
    pub views: &'a [f64],
    /// Each substring's plane's view above the horizon alone, the same indexing: what its cells
    /// warm by.
    pub warming: &'a [f64],
    /// What soiling leaves of the light reaching the cells, of 1.
    pub clean: f64,
}

impl Open<'_> {
    /// No horizon, and no diffuse shade.
    pub const SKY: Open<'static> = Open {
        sun: true,
        views: &[],
        warming: &[],
        clean: 1.0,
    };

    /// The sky view of each of the `parts` substrings from the plan's `first`th on.
    fn of(self, first: usize, parts: usize) -> impl Iterator<Item = f64> {
        let views = self.views.get(first..first + parts).unwrap_or_default();
        (0..parts).map(move |part| views.get(part).copied().unwrap_or(1.0))
    }

    /// The view the cells of the module whose substrings start at the plan's `first`th warm by,
    /// which is also its plane's view above the horizon alone.
    fn warming(self, first: usize) -> f64 {
        self.warming.get(first).copied().unwrap_or(1.0)
    }
}

/// A module's substrings under one sky and their cells' temperature.
pub struct Lit {
    pub parts: Vec<Part>,
    pub cell: f64,
}

impl Lit {
    /// Each substring's effective irradiance and its cells' temperature.
    pub fn lights(&self) -> impl Iterator<Item = (f64, f64)> + '_ {
        self.parts.iter().map(|part| (part.effective, self.cell))
    }
}

/// A substring's effective irradiance and its light at each optical stage of the loss chain, in
/// W/m².
pub struct Part {
    pub effective: f64,
    pub light: [f64; LIGHT],
}

/// The fraction of beam light the glass lets through.
fn incidence_loss(cos_aoi: f64) -> f64 {
    if cos_aoi <= 0.0 {
        return 0.0;
    }

    (1.0 - (-cos_aoi / MARTIN_RUIZ_AR).exp()) / (1.0 - (-1.0 / MARTIN_RUIZ_AR).exp())
}
