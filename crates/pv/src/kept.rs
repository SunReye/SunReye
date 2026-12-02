//! What a plan keeps of its years' runs (ADR 37, #998): each unit's year under a hash of exactly
//! what it reads, so a run computes afresh only the units an edit changed, and answers to the bit
//! what a run with nothing kept answers.

use std::fmt::Debug;
use std::hash::{DefaultHasher, Hasher};
use std::sync::Arc;

use crate::plan::{Nodes, Unit};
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

/// The years a plan keeps: each unit's under its key, from the last run, all under the hash of
/// what every unit of that run read alike.
#[derive(Debug, Default)]
pub struct KeptYears {
    run: u64,
    units: Vec<(u64, Arc<UnitYear>)>,
}

impl KeptYears {
    /// The year kept under `key` for a run whose shared reads hash to `run`; none for another run.
    pub fn get(&self, run: u64, key: u64) -> Option<Arc<UnitYear>> {
        if self.run != run {
            return None;
        }
        self.units
            .iter()
            .find(|(kept, _)| *kept == key)
            .map(|(_, year)| Arc::clone(year))
    }

    /// Keeps the years of a run whose shared reads hash to `run`, in place of those kept.
    pub fn keep(&mut self, run: u64, units: Vec<(u64, Arc<UnitYear>)>) {
        *self = Self { run, units };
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
    digest.of(&shading.occluders);
    digest.finish()
}
