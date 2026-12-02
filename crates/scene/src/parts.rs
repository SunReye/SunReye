//! A year's run split by UTC month (ADR 37, #999): each Web Worker runs its months alone on its
//! own engine, and the parts merge into the bytes of one run.

use serde::{Deserialize, Serialize};
use sunreye_pv::{PlantYear, utc_month};

use crate::results::{Lifetime, YearResults, YearRun};
use crate::scene::Scene;
use crate::{Code, Refusal};

/// A year's run over some of its UTC months, in the plant's order: what a Web Worker answers.
///
/// It is merged with the other months' by [`crate::Engine::merge_years`], and crosses as text
/// that is never parsed on the way: a parse in JavaScript would lose a negative zero's sign.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct YearPart {
    /// The UTC months it ran, 0 for January.
    pub months: Vec<u8>,
    year: PlantYear,
}

impl YearPart {
    pub(crate) const fn new(months: Vec<u8>, year: PlantYear) -> Self {
        Self { months, year }
    }
}

/// `run`'s samples in `months`.
///
/// # Errors
/// `invalid_number` for a month past December, or a run whose weather is no number.
pub fn samples_in(run: &YearRun, months: &[u8]) -> Result<Vec<sunreye_pv::Weather>, Refusal> {
    if months.iter().any(|&month| month >= 12) {
        return Err(Refusal::of(Code::InvalidNumber));
    }
    let mut samples = run.samples()?;
    samples.retain(|sample| {
        u8::try_from(utc_month(sample.unix)).is_ok_and(|month| months.contains(&month))
    });
    Ok(samples)
}

/// The year `parts` make together under `scene`'s ids, with each year's yield by `warranty`.
///
/// # Errors
/// `invalid_number` without a part.
pub fn merged(
    scene: &Scene,
    plant: &sunreye_pv::Plant,
    parts: &[YearPart],
    warranty: Option<Lifetime>,
) -> Result<YearResults, Refusal> {
    let parts: Vec<(&[u8], &PlantYear)> = parts
        .iter()
        .map(|part| (part.months.as_slice(), &part.year))
        .collect();
    let year = PlantYear::merged(&parts).ok_or(Refusal::of(Code::InvalidNumber))?;
    Ok(YearResults::of(scene, plant, &year, warranty))
}
