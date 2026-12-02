//! The `pv` model over the plant at knots ten minutes apart, run on every core: the physics
//! scales a knot to the irradiance of each poll.

use sunreye_pv as pv;

use crate::home::Input;
use crate::plant::STRING_COUNT;
use crate::sky::Sky;

/// Seconds between knots.
pub const KNOT: i64 = 600;

/// The plant as the `pv` model takes it, where it stands, with each inverter's AC rating.
#[derive(Debug, Clone)]
pub struct Wiring {
    pub plant: pv::Plant,
    pub location: pv::Location,
    pub ratings: [f64; 2],
}

impl Wiring {
    /// The plant compiled: one per worker thread, since a plan keeps its sky views.
    #[must_use]
    pub fn plan(&self) -> pv::Plan {
        pv::Plan::compile(&self.plant)
    }
}

/// The model's output under one weather instant: each inverter's MPPT inputs and each string's
/// DC power, in the plant's string order.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct Knot {
    /// W/m² the model ran under.
    pub ghi: f64,
    pub inputs: [[Input; 2]; 2],
    pub strings: [f64; STRING_COUNT],
}

impl Knot {
    /// The model of `plan` under `weather`; dark without global irradiance.
    #[must_use]
    pub fn of(plan: &mut pv::Plan, wiring: &Wiring, weather: &pv::Weather) -> Self {
        let mut knot = Self {
            ghi: weather.ghi,
            ..Self::default()
        };
        if weather.ghi <= 0.0 {
            return knot;
        }
        let results = plan.traced_at(wiring.location, weather, None);
        for tracked in &results.inputs {
            let at = usize::try_from(tracked.input)
                .ok()
                .and_then(|n| n.checked_sub(1));
            let slot = knot
                .inputs
                .get_mut(tracked.inverter)
                .zip(at)
                .and_then(|(inputs, at)| inputs.get_mut(at));
            if let Some(slot) = slot {
                *slot = Input {
                    power: tracked.power,
                    voltage: tracked.voltage,
                    current: tracked.current,
                };
            }
        }
        for (string, power) in knot.strings.iter_mut().zip(&results.strings) {
            *string = *power;
        }
        knot
    }
}

/// Knots from a start, in time order.
#[derive(Debug, Clone, Default)]
pub struct Model {
    from: i64,
    knots: Vec<Knot>,
}

impl Model {
    /// The model under the measured sky at every knot from `from` to `to`, split over the
    /// machine's cores.
    #[must_use]
    pub fn run(wiring: &Wiring, sky: Sky, from: i64, to: i64) -> Self {
        let from = from.div_euclid(KNOT) * KNOT;
        let count = usize::try_from((to - from).div_euclid(KNOT) + 2).unwrap_or(0);
        let knots = parallel_with(
            count,
            || wiring.plan(),
            |plan, i| {
                let at = from + i64::try_from(i).unwrap_or(0) * KNOT;
                Knot::of(plan, wiring, &sky.at(at).weather())
            },
        );
        Self { from, knots }
    }

    /// The knot at or before `unix`; dark outside the span.
    #[must_use]
    pub fn at(&self, unix: i64) -> Knot {
        usize::try_from((unix - self.from).div_euclid(KNOT))
            .ok()
            .and_then(|i| self.knots.get(i))
            .copied()
            .unwrap_or_default()
    }
}

/// `make` of every index below `count`, in order, computed on every core.
pub fn parallel<T: Send + Default + Clone>(
    count: usize,
    make: impl Fn(usize) -> T + Sync,
) -> Vec<T> {
    parallel_with(count, || (), |(), i| make(i))
}

/// The same with a state each thread makes once with `init` and `make` takes along.
pub fn parallel_with<S, T: Send + Default + Clone>(
    count: usize,
    init: impl Fn() -> S + Sync,
    make: impl Fn(&mut S, usize) -> T + Sync,
) -> Vec<T> {
    let threads = std::thread::available_parallelism().map_or(1, std::num::NonZero::get);
    let mut out = vec![T::default(); count];
    let size = count.div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        for (chunk, part) in out.chunks_mut(size).enumerate() {
            let (init, make) = (&init, &make);
            scope.spawn(move || {
                let mut state = init();
                part.iter_mut()
                    .enumerate()
                    .for_each(|(i, slot)| *slot = make(&mut state, chunk * size + i));
            });
        }
    });
    out
}
