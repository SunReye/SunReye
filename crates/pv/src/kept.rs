//! What a plan keeps of its years' runs (ADR 37, #998): each unit's year under a hash of exactly
//! what it reads, so a run computes afresh only the units an edit changed, and answers to the bit
//! what a run with nothing kept answers.

use std::fmt::Debug;
use std::hash::{DefaultHasher, Hasher};
use std::sync::Arc;

use crate::bytes::{Reader, Writer};
use crate::plan::{Nodes, Unit};
use crate::shade::{Face, Near, toward};
use crate::shading::sun_at;
use crate::sky_view::Views;
use crate::unit_year::UnitYear;
use crate::{Horizon, Location, Occluder, ShadingTable, Weather};

/// A hash fed what a part of a run reads: values by their debug form, which writes each float so
/// that it reads back to the bit, and floats and bytes as they are.
pub struct Digest(DefaultHasher);

impl Digest {
    pub fn new() -> Self {
        Self(DefaultHasher::new())
    }

    /// Feeds `value`'s every field.
    pub fn of(&mut self, value: &impl Debug) -> &mut Self {
        self.0.write(format!("{value:?}").as_bytes());
        self.0.write_u8(0x1f);
        self
    }

    pub fn floats(&mut self, floats: &[f64]) -> &mut Self {
        for float in floats {
            self.0.write_u64(float.to_bits());
        }
        self
    }

    pub fn bytes(&mut self, bytes: &[u8]) -> &mut Self {
        self.0.write_usize(bytes.len());
        self.0.write(bytes);
        self
    }

    pub fn finish(&self) -> u64 {
        self.0.finish()
    }
}

/// How many runs' years a plan keeps: a Web Worker runs each of its months alone (#999), and a
/// year has twelve.
const RUNS: usize = 12;

/// Which layout of bytes [`KeptYears::export`] writes: the WASM build that reads them is the
/// browser's key, so this only guards against bytes of something else.
const FORMAT: u64 = 0x5359_4b45_5054_0001;

/// The years a plan keeps from its last runs, newest first: each unit's under its key, all under
/// the hash of what every unit of that run read alike.
#[derive(Debug, Default)]
pub struct KeptYears {
    runs: Vec<(u64, Units)>,
}

/// A run's units' years, each under its key.
type Units = Vec<(u64, Arc<UnitYear>)>;

impl KeptYears {
    /// The year kept under `key` for a run whose shared reads hash to `run`.
    pub fn get(&self, run: u64, key: u64) -> Option<Arc<UnitYear>> {
        let (_, units) = self.runs.iter().find(|(kept, _)| *kept == run)?;
        units
            .iter()
            .find(|(kept, _)| *kept == key)
            .map(|(_, year)| Arc::clone(year))
    }

    /// The years kept, as the browser keeps them between sessions (#999).
    pub fn export(&self) -> Vec<u8> {
        let mut out = Writer::default();
        out.u64(FORMAT).count(self.runs.len());
        for (run, units) in &self.runs {
            out.u64(*run).count(units.len());
            for (key, year) in units {
                out.u64(*key);
                year.write(&mut out);
            }
        }
        out.done()
    }

    /// The years [`Self::export`] wrote; none where the bytes are not them.
    pub fn import(bytes: &[u8]) -> Option<Self> {
        let mut read = Reader::new(bytes);
        (read.u64()? == FORMAT).then_some(())?;
        let runs = (0..read.count()?)
            .map(|_| {
                let run = read.u64()?;
                let units = (0..read.count()?)
                    .map(|_| Some((read.u64()?, Arc::new(UnitYear::read(&mut read)?))))
                    .collect::<Option<_>>()?;
                Some((run, units))
            })
            .collect::<Option<Vec<_>>>()?;
        read.ended().then_some(Self { runs })
    }

    /// Keeps the years of a run whose shared reads hash to `run`, in place of what that run kept
    /// before, and forgets the oldest run past twelve.
    pub fn keep(&mut self, run: u64, units: Units) {
        self.runs.retain(|(kept, _)| *kept != run);
        self.runs.insert(0, (run, units));
        self.runs.truncate(RUNS);
    }
}

/// The hash of what every unit of a run reads alike: where, the weather and its step, the horizon
/// and the soiling.
pub fn run_key(
    location: Location,
    (weather, step): (&[Weather], i64),
    horizon: Option<&Horizon>,
    soiling: Option<f64>,
) -> u64 {
    let mut digest = Digest::new();
    digest.of(&location).of(&step).of(&horizon).of(&soiling);
    for sample in weather {
        digest.of(&sample.unix).floats(&[
            sample.ghi,
            sample.dni,
            sample.dhi,
            sample.temperature,
            sample.wind.unwrap_or(f64::NAN),
        ]);
        digest.of(&sample.wind.is_some());
    }
    digest.finish()
}

/// What shades a plan: its table, the views laid over it and the casters.
pub struct Shading<'a> {
    pub table: &'a ShadingTable,
    pub views: &'a Views,
    pub occluders: &'a [Occluder],
}

/// The hash of what `unit` of `plan` reads beside what every unit reads: its nodes, each with
/// what it holds by value, its substrings' rows of the shading table, their sky views, and the
/// casters a step may trace them against.
pub fn unit_key(plan: &Nodes, unit: &Unit, shading: &Shading) -> u64 {
    let mut digest = Digest::new();
    plan.describe(unit.nodes.clone(), &mut digest);
    let substrings = plan.substrings_of(unit.modules.clone());
    shading.table.describe(substrings.clone(), &mut digest);
    shading.views.describe(substrings, &mut digest);
    let mut casters: Vec<u64> = traced_against(plan, unit, shading)
        .into_iter()
        .map(|occluder| Digest::new().of(occluder).finish())
        .collect();
    casters.sort_unstable();
    digest.of(&casters);
    digest.finish()
}

/// A chord of the unit sphere at least as long as the farthest a sun in a cell of the shading
/// table's grid stands from its corners: the cell's diagonal, 2° by 2°, is 0.049.
const CELL: f64 = 0.05;

/// The occluders a step may trace `unit`'s modules against at the sun itself: those that may
/// shade one of them under a sun in a cell of the grid whose corners disagree on it.
fn traced_against<'a>(plan: &Nodes, unit: &Unit, shading: &Shading<'a>) -> Vec<&'a Occluder> {
    // Each module's face with the rays toward the suns at its edges' nodes: a ray is the same
    // for every occluder, and what else the bound reads is the same under every sun.
    let modules: Vec<_> = plan
        .modules()
        .skip(unit.modules.start)
        .take(unit.modules.len())
        .filter_map(|(module_type, module)| {
            let face = Face::of(module_type, module.plane, module.place?);
            let edges = shading.table.edges((module_type, module));
            let rays: Vec<_> = edges.into_iter().map(|node| toward(sun_at(node))).collect();
            (!rays.is_empty()).then_some((face, rays))
        })
        .collect();
    let may = |occluder: &&Occluder| {
        modules.iter().any(|(face, rays)| {
            Near::of(occluder, face, CELL)
                .is_some_and(|near| rays.iter().any(|&ray| near.under(ray)))
        })
    };
    shading.occluders.iter().filter(may).collect()
}
