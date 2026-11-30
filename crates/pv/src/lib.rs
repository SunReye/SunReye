//! The PV model: pure `estimate(layout, weather)`, built natively and for WASM (ADR 17).
//!
//! Angles are in degrees. Azimuths follow ADR 17: 0 = south, −90 = east, 90 = west.

mod ac_circuit;
mod cautious;
mod chain;
mod clear_sky;
mod device_types;
mod diode;
mod estimate;
mod horizon;
mod inverter;
mod micro_inverter;
mod module;
mod mppt;
mod optimizer;
mod perez;
mod plan;
mod plant;
mod shade;
mod shading;
mod sizing;
mod sky_view;
mod string;
mod stringing;
mod sun;
mod temperature;
mod typical;
mod warranty;
mod year;

pub use cautious::{Basis, Cautious, cautious, irradiation};
pub use chain::{Chain, Loss, Step};
pub use clear_sky::{Irradiance, clear_sky, clear_weather};
pub use device_types::{
    BatteryType, Conversion, InverterType, MicroInput, MicroInverterType, MpptInput,
    OptimizerInputs, OptimizerType,
};
pub use estimate::{estimate, estimate_with};
pub use horizon::{Horizon, HorizonRefused};
pub use mppt::input_output;
pub use perez::plane_irradiance;
pub use plant::{
    InputPower, InverterPower, MicroPower, Plan, Plant, PlantAcCircuit, PlantInverter,
    PlantMicroInverter, PlantModule, PlantOptimizer, PlantString, Results, Warning, Wiring,
};
pub use shading::ShadingTable;
pub use sizing::{HOT, InverterLimits, longest_string, peak_voltage};
pub use sky_view::SkyViews;
pub use stringing::{Cut, CutString, Unwired, cut_strings};
pub use sun::sun_position;
pub use temperature::cell_temperature;
pub use typical::{
    FEWEST_YEARS, TYPICAL_YEAR, Typical, TypicalRefused, quarter_hours, typical_year,
};
pub use warranty::Warranty;
pub use year::{
    AcCable, AcYear, Cable, Energy, InputYear, InverterYear, RunInputs, Year, year, year_run,
    year_with,
};

/// The cell temperature in °C a string's open-circuit voltage is checked at (ADR 20).
pub const COLD: f64 = -10.0;

/// A string's open-circuit voltage at a cell temperature in °C, by the datasheet's voltage
/// coefficient: what sizing checks against an inverter's maximum DC input voltage (ADR 20).
#[must_use]
pub fn open_circuit_voltage(module: &ModuleType, modules: u16, temperature: f64) -> f64 {
    let per_module =
        module.voc * (module.voltage_coefficient / 100.0).mul_add(temperature - 25.0, 1.0);
    per_module * f64::from(modules)
}

/// The orientation of a module's surface.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Plane {
    /// From horizontal.
    pub tilt: f64,
    pub azimuth: f64,
}

/// The sun's position.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sun {
    pub zenith: f64,
    pub azimuth: f64,
}

/// A place on earth in degrees, north and east positive.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Location {
    pub latitude: f64,
    pub longitude: f64,
}

impl Location {
    /// To 0.01° (about 1 km): what a plant's location is stored at and leaves the home at, and
    /// the rounded location a typical year belongs to (ADR 17).
    #[must_use]
    pub fn rounded(self) -> Self {
        let round = |degrees: f64| (degrees * 100.0).round() / 100.0;
        Self {
            latitude: round(self.latitude),
            longitude: round(self.longitude),
        }
    }
}

/// The weather at one instant, irradiance in W/m².
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Sky {
    pub sun: Sun,
    /// 1 to 366; the sun–earth distance scales extraterrestrial irradiance.
    pub day_of_year: u16,
    pub ghi: f64,
    pub dni: f64,
    pub dhi: f64,
    /// Air temperature in °C.
    pub temperature: f64,
    /// Wind speed in m/s, when the weather source has it.
    pub wind: Option<f64>,
}

/// Irradiance on a plane in W/m², before incidence-angle loss.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlaneIrradiance {
    pub beam: f64,
    pub sky_diffuse: f64,
    pub ground_diffuse: f64,
}

/// The datasheet values the model uses.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ModuleType {
    /// Volts and amperes at the maximum power point.
    pub vmp: f64,
    pub imp: f64,
    /// Open-circuit volts and short-circuit amperes.
    pub voc: f64,
    pub isc: f64,
    /// Of Voc and Isc, in %/K.
    pub voltage_coefficient: f64,
    pub current_coefficient: f64,
    /// Metres.
    pub width: f64,
    pub height: f64,
    /// Each splits the module into one more substring along its long side.
    pub bypass_diodes: u8,
}

/// A point in metres: east, north and up from the scene's origin.
pub type Point = [f64; 3];

/// Where a module sits in the scene (ADR 20).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Place {
    pub centre: Point,
    /// Long side across the slope; otherwise it runs up the slope.
    pub landscape: bool,
}

/// One module of a string.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Module {
    pub plane: Plane,
    /// Without a place nothing shades it.
    pub place: Option<Place>,
}

/// What casts beam shade: blocks, roofs, carports, boxes and hedges as triangles, broadleaf
/// crowns as spheres, conifer crowns as upright cones, chimneys, poles and trunks as upright
/// cylinders.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Occluder {
    Triangle([Point; 3]),
    Sphere {
        centre: Point,
        radius: f64,
    },
    Cylinder {
        base: Point,
        radius: f64,
        height: f64,
    },
    /// `radius` at its base, narrowing to its apex `height` above.
    Cone {
        base: Point,
        radius: f64,
        height: f64,
    },
}

/// Modules of one type in series.
#[derive(Debug, Clone, PartialEq)]
pub struct PvString {
    pub module: ModuleType,
    pub modules: Vec<Module>,
    /// Its optimizers, each over modules of the string; a module is under at most one.
    pub optimizers: Vec<ModuleOptimizer>,
    /// Wiring, soiling and mismatch a run is not given otherwise, on its current, in %: the loss
    /// chain's string loss (ADR 17).
    pub loss: f64,
}

/// An optimizer of a layout's string and the modules of the string it serves, by their place in
/// it (ADR 34).
#[derive(Debug, Clone, PartialEq)]
pub struct ModuleOptimizer {
    pub kind: OptimizerType,
    pub modules: Vec<usize>,
}

impl PvString {
    /// A string entered by form: every module on one plane, unplaced, without optimizers.
    #[must_use]
    pub fn on_one_plane(module: ModuleType, plane: Plane, modules: u16, loss: f64) -> Self {
        let modules = (0..modules)
            .map(|_| Module { plane, place: None })
            .collect();
        Self {
            module,
            modules,
            optimizers: Vec::new(),
            loss,
        }
    }

    /// Its first `count` modules under optimizers of `kind`, in order, as many to each as it
    /// serves, the last perhaps fewer.
    #[must_use]
    pub fn optimized(mut self, kind: &OptimizerType, count: u16) -> Self {
        let count = usize::from(count).min(self.modules.len());
        let served = usize::from(kind.modules_served.max(1));
        self.optimizers = (0..count)
            .step_by(served)
            .map(|from| ModuleOptimizer {
                kind: kind.clone(),
                modules: (from..(from + served).min(count)).collect(),
            })
            .collect();
        self
    }
}

/// One MPPT input's limits, from the inverter profile (ADR 5).
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MpptLimits {
    /// Amperes.
    pub max_current: f64,
    /// The voltage window, in volts.
    pub min_voltage: f64,
    pub max_voltage: f64,
    /// Volts.
    pub start_voltage: f64,
}

/// A plant's wiring: inverters, their MPPT inputs and the strings in parallel on each.
#[derive(Debug, Clone, PartialEq)]
pub struct Layout {
    pub location: Location,
    pub inverters: Vec<Inverter>,
    /// The scene's shade casters, in the frame of the modules' places.
    pub occluders: Vec<Occluder>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Inverter {
    pub inputs: Vec<Input>,
    /// From its inverter type; without one a year's run reports no AC side (ADR 27).
    pub ac: Option<AcSide>,
}

/// An inverter type's AC rating and efficiency, which a year's run turns DC into AC with.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AcSide {
    /// Watts.
    pub rating: f64,
    /// The European weighted efficiency, in %.
    pub efficiency: f64,
}

/// One MPPT input and its strings in parallel.
#[derive(Debug, Clone, PartialEq)]
pub struct Input {
    /// From the inverter profile; without them nothing is capped (ADR 5).
    pub limits: Option<MpptLimits>,
    pub strings: Vec<PvString>,
}

/// The weather at one instant, irradiance in W/m².
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Weather {
    /// Seconds since 1970, UTC.
    pub unix: i64,
    pub ghi: f64,
    pub dni: f64,
    pub dhi: f64,
    /// Air temperature in °C.
    pub temperature: f64,
    /// Wind speed in m/s, when the weather source has it.
    pub wind: Option<f64>,
}

/// A layout's output at one instant, in the layout's order.
#[derive(Debug, Clone, PartialEq)]
pub struct Estimate {
    pub inverters: Vec<InverterEstimate>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct InverterEstimate {
    /// Watts, the sum of its inputs. The AC rating caps a forecast, not the model, so a
    /// learner sees what a clipped hour would have produced (ADR 17).
    pub power: f64,
    pub inputs: Vec<InputEstimate>,
}

/// An MPPT input's operating point and each string's share of its power, in watts.
#[derive(Debug, Clone, PartialEq)]
pub struct InputEstimate {
    pub current: f64,
    pub voltage: f64,
    pub power: f64,
    pub strings: Vec<f64>,
}

#[cfg(test)]
mod tests;
