//! Inverter, battery, optimizer and micro-inverter types (ADRs 27, 34): one model's datasheet
//! values, which a device carries a copy of. A field this schema does not know is refused, so an
//! older core never misreads a newer plan (ADR 25).

use serde::{Deserialize, Serialize};

use crate::{AcSide, MpptLimits};

/// One inverter model's datasheet values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InverterType {
    pub maker: String,
    pub model: String,
    /// The country of the maker's registered seat, ISO 3166-1 alpha-2.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker_country: Option<String>,
    /// The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub made_in: Option<String>,
    /// Volts.
    pub max_input_voltage: f64,
    /// Watts of AC output at its rating.
    pub ac_rating: f64,
    /// The European weighted efficiency, in %.
    pub efficiency: f64,
    /// The MPPT inputs, numbered from 1 in order, as `pv.mppt.*` indices.
    pub inputs: Vec<MpptInput>,
}

/// One MPPT input's limits on a datasheet.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MpptInput {
    /// Amperes.
    pub max_current: f64,
    /// The voltage window, in volts.
    pub min_voltage: f64,
    pub max_voltage: f64,
    /// Volts.
    pub start_voltage: f64,
}

/// One battery model's datasheet values.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BatteryType {
    pub maker: String,
    pub model: String,
    /// The country of the maker's registered seat, ISO 3166-1 alpha-2.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker_country: Option<String>,
    /// The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub made_in: Option<String>,
    /// Watt-hours.
    pub usable_capacity: f64,
    /// Watts.
    pub charge_power: f64,
    pub discharge_power: f64,
    /// In %.
    pub round_trip_efficiency: f64,
}

/// One optimizer model's datasheet values (ADR 34): it serves one, two or four modules.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptimizerType {
    pub maker: String,
    pub model: String,
    /// The country of the maker's registered seat, ISO 3166-1 alpha-2.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker_country: Option<String>,
    /// The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub made_in: Option<String>,
    /// 1, 2 or 4.
    pub modules_served: u8,
    /// Volts and amperes of one input as the datasheet prints them: with inputs in series, the
    /// modules' together.
    pub max_input_voltage: f64,
    pub max_input_current: f64,
    /// Watts it takes in all.
    pub max_input_power: f64,
    /// Volts and amperes.
    pub max_output_voltage: f64,
    pub max_output_current: f64,
    pub conversion: Conversion,
    /// How the inputs of one serving several modules run; one serving a module has one input.
    pub inputs: Tracking,
    /// Its weighted efficiency, in %.
    pub efficiency: f64,
}

/// One micro-inverter model's datasheet values (ADR 34): it serves one, two or four modules, one
/// input each.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MicroInverterType {
    pub maker: String,
    pub model: String,
    /// The country of the maker's registered seat, ISO 3166-1 alpha-2.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub maker_country: Option<String>,
    /// The country of manufacture, ISO 3166-1 alpha-2, only where the datasheet states one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub made_in: Option<String>,
    /// 1, 2 or 4.
    pub modules_served: u8,
    /// One per module served, in the order its modules are attached.
    pub inputs: Vec<MicroInverterInput>,
    /// Whether its modules run in series into one tracker, within its first input's limits as
    /// the datasheet prints them, or each is tracked on its own input.
    pub tracking: Tracking,
    /// Watts of AC output at its rating.
    pub ac_rating: f64,
    /// Its weighted efficiency, in %.
    pub efficiency: f64,
    /// The most that may share one AC circuit (ADR 34).
    pub max_on_circuit: u32,
}

/// One micro-inverter input's limits on a datasheet.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MicroInverterInput {
    /// The MPPT window, in volts.
    pub mppt_min_voltage: f64,
    pub mppt_max_voltage: f64,
    /// Volts.
    pub start_voltage: f64,
    /// The most volts the input takes, above the window's top.
    pub max_voltage: f64,
    /// Amperes.
    pub max_current: f64,
}

/// Whether an optimizer only lowers its modules' voltage, or lowers and raises it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub enum Conversion {
    Buck,
    BuckAndBoost,
}

/// Whether an optimizer's or a micro-inverter's modules run in series into one tracker, or each
/// has its own.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase")]
pub enum Tracking {
    Series,
    Tracked,
}

impl OptimizerType {
    /// The first value out of its physical range, by its field's name.
    #[must_use]
    pub fn unphysical(&self) -> Option<String> {
        origin(
            &self.maker,
            &self.model,
            self.maker_country.as_deref(),
            self.made_in.as_deref(),
        )
        .or_else(|| {
            [
                ("modulesServed", matches!(self.modules_served, 1 | 2 | 4)),
                ("maxInputVoltage", positive(self.max_input_voltage)),
                ("maxInputCurrent", positive(self.max_input_current)),
                ("maxInputPower", positive(self.max_input_power)),
                ("maxOutputVoltage", positive(self.max_output_voltage)),
                ("maxOutputCurrent", positive(self.max_output_current)),
                ("efficiency", percent(self.efficiency)),
            ]
            .into_iter()
            .find_map(|(field, within)| (!within).then_some(field))
        })
        .map(str::to_owned)
    }
}

impl MicroInverterType {
    /// The first value out of its physical range, as a JSON pointer below the type without its
    /// leading `/`.
    #[must_use]
    pub fn unphysical(&self) -> Option<String> {
        let named = origin(
            &self.maker,
            &self.model,
            self.maker_country.as_deref(),
            self.made_in.as_deref(),
        )
        .or_else(|| {
            [
                ("modulesServed", matches!(self.modules_served, 1 | 2 | 4)),
                (
                    "inputs",
                    self.inputs.len() == usize::from(self.modules_served),
                ),
                ("acRating", positive(self.ac_rating)),
                ("efficiency", percent(self.efficiency)),
                ("maxOnCircuit", self.max_on_circuit > 0),
            ]
            .into_iter()
            .find_map(|(field, within)| (!within).then_some(field))
        });
        if let Some(field) = named {
            return Some(field.to_owned());
        }
        self.inputs.iter().enumerate().find_map(|(at, input)| {
            let field = input.unphysical()?;
            Some(format!("inputs/{at}/{field}"))
        })
    }
}

impl MicroInverterInput {
    /// Its window lies inside what it takes, and it starts within it.
    fn unphysical(&self) -> Option<&'static str> {
        [
            ("maxCurrent", positive(self.max_current)),
            ("maxVoltage", positive(self.max_voltage)),
            (
                "mpptMinVoltage",
                positive(self.mppt_min_voltage) && self.mppt_min_voltage < self.mppt_max_voltage,
            ),
            (
                "mpptMaxVoltage",
                positive(self.mppt_max_voltage) && self.mppt_max_voltage <= self.max_voltage,
            ),
            (
                "startVoltage",
                positive(self.start_voltage) && self.start_voltage <= self.max_voltage,
            ),
        ]
        .into_iter()
        .find_map(|(field, within)| (!within).then_some(field))
    }
}

impl From<&MpptInput> for MpptLimits {
    fn from(input: &MpptInput) -> Self {
        Self {
            max_current: input.max_current,
            min_voltage: input.min_voltage,
            max_voltage: input.max_voltage,
            start_voltage: input.start_voltage,
        }
    }
}

impl From<&MicroInverterInput> for MpptLimits {
    fn from(input: &MicroInverterInput) -> Self {
        Self {
            max_current: input.max_current,
            min_voltage: input.mppt_min_voltage,
            max_voltage: input.mppt_max_voltage,
            start_voltage: input.start_voltage,
        }
    }
}

impl InverterType {
    /// Each MPPT input's limits, in order.
    #[must_use]
    pub fn limits(&self) -> Vec<MpptLimits> {
        self.inputs.iter().map(MpptLimits::from).collect()
    }

    /// Its AC rating and efficiency, for a year's run.
    #[must_use]
    pub const fn ac_side(&self) -> AcSide {
        AcSide {
            rating: self.ac_rating,
            efficiency: self.efficiency,
        }
    }

    /// The first value out of its physical range, as a JSON pointer below the type without its
    /// leading `/`.
    #[must_use]
    pub fn unphysical(&self) -> Option<String> {
        let named = origin(
            &self.maker,
            &self.model,
            self.maker_country.as_deref(),
            self.made_in.as_deref(),
        )
        .or_else(|| {
            [
                ("maxInputVoltage", positive(self.max_input_voltage)),
                ("acRating", positive(self.ac_rating)),
                ("efficiency", percent(self.efficiency)),
                ("inputs", !self.inputs.is_empty()),
            ]
            .into_iter()
            .find_map(|(field, within)| (!within).then_some(field))
        });
        if let Some(field) = named {
            return Some(field.to_owned());
        }
        self.inputs.iter().enumerate().find_map(|(at, input)| {
            let field = input.unphysical(self.max_input_voltage)?;
            Some(format!("inputs/{at}/{field}"))
        })
    }
}

impl MpptInput {
    /// Its window lies inside the inverter's maximum DC input voltage, and it starts within it.
    fn unphysical(&self, max_input_voltage: f64) -> Option<&'static str> {
        [
            ("maxCurrent", positive(self.max_current)),
            (
                "minVoltage",
                positive(self.min_voltage) && self.min_voltage < self.max_voltage,
            ),
            (
                "maxVoltage",
                positive(self.max_voltage) && self.max_voltage <= max_input_voltage,
            ),
            (
                "startVoltage",
                positive(self.start_voltage) && self.start_voltage <= self.max_voltage,
            ),
        ]
        .into_iter()
        .find_map(|(field, within)| (!within).then_some(field))
    }
}

impl BatteryType {
    /// The first value out of its physical range, by its field's name.
    #[must_use]
    pub fn unphysical(&self) -> Option<String> {
        origin(
            &self.maker,
            &self.model,
            self.maker_country.as_deref(),
            self.made_in.as_deref(),
        )
        .or_else(|| {
            [
                ("usableCapacity", positive(self.usable_capacity)),
                ("chargePower", positive(self.charge_power)),
                ("dischargePower", positive(self.discharge_power)),
                ("roundTripEfficiency", percent(self.round_trip_efficiency)),
            ]
            .into_iter()
            .find_map(|(field, within)| (!within).then_some(field))
        })
        .map(str::to_owned)
    }
}

/// The first of a type's names that is blank or a country that is no ISO 3166-1 alpha-2 code.
fn origin(
    maker: &str,
    model: &str,
    maker_country: Option<&str>,
    made_in: Option<&str>,
) -> Option<&'static str> {
    let country = |c: Option<&str>| {
        c.is_none_or(|c| c.len() == 2 && c.bytes().all(|b| b.is_ascii_uppercase()))
    };
    [
        ("maker", !maker.trim().is_empty()),
        ("model", !model.trim().is_empty()),
        ("makerCountry", country(maker_country)),
        ("madeIn", country(made_in)),
    ]
    .into_iter()
    .find_map(|(field, within)| (!within).then_some(field))
}

fn positive(value: f64) -> bool {
    value.is_finite() && value > 0.0
}

fn percent(value: f64) -> bool {
    value.is_finite() && value > 0.0 && value <= 100.0
}
