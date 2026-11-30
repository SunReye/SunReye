//! A layout's output under one weather instant (ADR 17): today's entry onto the plan (ADR 34),
//! compiled from the layout and nested back as the layout nests.

use crate::module::{Open, Rays, Shade};
use crate::plan::Nodes;
use crate::shade::Casters;
use crate::{
    Estimate, Horizon, Layout, Location, Occluder, ShadingTable, Sky, SkyViews, Weather,
    sun_position,
};

pub const SECONDS_PER_DAY: i64 = 86_400;

#[must_use]
pub fn estimate(layout: &Layout, weather: &Weather) -> Estimate {
    LayoutPlan::of(layout).estimate(weather)
}

/// The same under the horizon profile the caller supplies, laid over `layout` once (ADR 17).
#[must_use]
pub fn estimate_with(layout: &Layout, views: &SkyViews, weather: &Weather) -> Estimate {
    LayoutPlan::of(layout).estimate_with(views, weather)
}

/// A layout's plan, compiled once (ADR 34): a caller estimating many instants of one layout, as
/// the solar forecast does each layout version's targets, holds it instead of compiling the
/// layout at each.
#[derive(Debug)]
pub struct LayoutPlan {
    location: Location,
    occluders: Vec<Occluder>,
    plan: Nodes,
}

impl LayoutPlan {
    #[must_use]
    pub fn of(layout: &Layout) -> Self {
        Self {
            location: layout.location,
            occluders: layout.occluders.clone(),
            plan: Nodes::of(layout),
        }
    }

    /// Its sky views under the horizon profile, refreshing `table` for it first, as
    /// `SkyViews::new` lays them over its layout.
    pub fn sky_views<'a>(
        &self,
        table: &mut ShadingTable,
        horizon: Option<&'a Horizon>,
    ) -> SkyViews<'a> {
        SkyViews::over(&self.plan, &self.occluders, table, horizon)
    }

    /// Its estimate under `weather`, its shade traced at the sun.
    #[must_use]
    pub fn estimate(&self, weather: &Weather) -> Estimate {
        self.under(weather, |_| Open::SKY)
    }

    /// The same under the sky views laid over it.
    #[must_use]
    pub fn estimate_with(&self, views: &SkyViews, weather: &Weather) -> Estimate {
        self.under(weather, |sky| views.open(sky.sun))
    }

    /// Its estimate, its shade traced at the sun, under what `open` leaves of the sky.
    fn under<'a>(&self, weather: &Weather, open: impl Fn(&Sky) -> Open<'a>) -> Estimate {
        let sky = sky(self.location, weather);
        let casters = Casters::under(sky.sun, &self.occluders);
        let rays = Rays {
            shade: Shade::Traced(&casters),
            open: open(&sky),
        };
        self.plan.nested(&self.plan.step(&sky, rays, None))
    }
}

/// The weather at `location`.
pub fn sky(location: Location, weather: &Weather) -> Sky {
    Sky {
        sun: sun_position(weather.unix, location),
        day_of_year: day_of_year(weather.unix.div_euclid(SECONDS_PER_DAY)),
        ghi: weather.ghi,
        dni: weather.dni,
        dhi: weather.dhi,
        temperature: weather.temperature,
        wind: weather.wind,
    }
}

/// 0 for January to 11 for December, for the UTC day `days` after 1970-01-01 (Hinnant's
/// civil-from-days).
pub fn month(days: i64) -> usize {
    let shifted = days + 719_468;
    let of_era = shifted - shifted.div_euclid(146_097) * 146_097;
    let year_of_era = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    // From March, 0.
    let from_march = (5 * of_year + 2) / 153;
    usize::try_from((from_march + 2) % 12).unwrap_or(0)
}

/// 1 to 366, for the UTC day `days` after 1970-01-01 (Hinnant's civil-from-days).
pub fn day_of_year(days: i64) -> u16 {
    let shifted = days + 719_468;
    let era = shifted.div_euclid(146_097);
    let of_era = shifted - era * 146_097;
    let year_of_era = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    // Days since 1 March.
    let of_year = of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let year = year_of_era + era * 400 + i64::from(of_year >= 306);
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let since_january = if of_year >= 306 {
        of_year - 306
    } else {
        of_year + 59 + i64::from(leap)
    };
    u16::try_from(since_january + 1).unwrap_or(1)
}
