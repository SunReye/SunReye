//! The datasheet catalogue's format and checks (ADR 27).
//!
//! Inverter, battery, optimizer and micro-inverter types copied from a maker's datasheet, under the
//! module catalogue's rules (ADR 17). This repository holds the format; the collected entries are
//! `SunReye Plan`'s (ADR 25).

use serde::{Deserialize, Serialize};

use sunreye_pv::{BatteryType, InverterType, MicroInverterType, MpptInput, OptimizerType};

use crate::Invalid;

/// One inverter model: the type picking it adds, and the profile that reads it, where one exists.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct InverterEntry {
    pub inverter: InverterType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<ProfileLink>,
}

/// One battery model: the type picking it adds, and the profile that reads it, where one exists.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BatteryEntry {
    pub battery: BatteryType,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<ProfileLink>,
}

/// One optimizer model (ADR 34): the type picking it adds. No profile reads an optimizer.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct OptimizerEntry {
    pub optimizer: OptimizerType,
}

/// One micro-inverter model (ADR 34): the type picking it adds. No profile reads a micro-inverter.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct MicroInverterEntry {
    pub micro_inverter: MicroInverterType,
}

/// The profile, and its variant where the family has one per model (ADR 5), that reads an
/// entry's model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "openapi", derive(utoipa::ToSchema))]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProfileLink {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub variant: Option<String>,
}

impl ProfileLink {
    /// A blank id, or a variant id that is no profile's (ADR 5).
    fn malformed(&self) -> Option<String> {
        let variant = |v: &str| {
            (1..=16).contains(&v.len())
                && v.bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        };
        let field = if self.id.trim().is_empty() {
            "id"
        } else if !self.variant.as_deref().is_none_or(variant) {
            "variant"
        } else {
            return None;
        };
        Some(format!("profile/{field}"))
    }
}

impl InverterEntry {
    /// # Errors
    /// A value is out of its range or inconsistent with another.
    pub fn check(&self) -> Result<(), Invalid> {
        let t = &self.inverter;
        let field = seat(t.maker_country.as_ref())
            .or_else(|| t.unphysical())
            .or_else(|| implausible_inverter(t))
            .map(|field| format!("inverter/{field}"))
            .or_else(|| self.profile.as_ref()?.malformed());
        refuse(&t.model, field)
    }
}

impl BatteryEntry {
    /// # Errors
    /// A value is out of its range or inconsistent with another.
    pub fn check(&self) -> Result<(), Invalid> {
        let t = &self.battery;
        let field = seat(t.maker_country.as_ref())
            .or_else(|| t.unphysical())
            .or_else(|| implausible_battery(t))
            .map(|field| format!("battery/{field}"))
            .or_else(|| self.profile.as_ref()?.malformed());
        refuse(&t.model, field)
    }
}

impl OptimizerEntry {
    /// # Errors
    /// A value is out of its range.
    pub fn check(&self) -> Result<(), Invalid> {
        let t = &self.optimizer;
        let field = seat(t.maker_country.as_ref())
            .or_else(|| unprinted_optimizer(t))
            .map(|field| format!("optimizer/{field}"));
        refuse(&t.model, field)
    }
}

impl MicroInverterEntry {
    /// # Errors
    /// A value is out of its range.
    pub fn check(&self) -> Result<(), Invalid> {
        let t = &self.micro_inverter;
        let field = seat(t.maker_country.as_ref())
            .or_else(|| unprinted_micro_inverter(t))
            .map(|field| format!("microInverter/{field}"));
        refuse(&t.model, field)
    }
}

/// The first value of an optimizer type that no datasheet prints, impossible or implausible, by
/// its field's name: what a catalogue entry and a type typed by hand are both held to (ADR 34).
#[must_use]
pub fn unprinted_optimizer(t: &OptimizerType) -> Option<String> {
    t.unphysical().or_else(|| implausible_optimizer(t))
}

/// The same of a micro-inverter type, as a JSON pointer below the type without its leading `/`.
#[must_use]
pub fn unprinted_micro_inverter(t: &MicroInverterType) -> Option<String> {
    t.unphysical().or_else(|| implausible_micro_inverter(t))
}

/// A type may leave its maker's seat out; a catalogue entry names it.
fn seat(maker_country: Option<&String>) -> Option<String> {
    maker_country.is_none().then(|| "makerCountry".to_owned())
}

/// The first value of a physical inverter type that a datasheet would not print, so a slip in
/// copying one shows: kilowatts for watts, a fraction for %.
fn implausible_inverter(t: &InverterType) -> Option<String> {
    let named = [
        // The low-voltage directive ends at 1500 V DC.
        (
            "maxInputVoltage",
            (30.0..=1500.0).contains(&t.max_input_voltage),
        ),
        ("acRating", (100.0..=500_000.0).contains(&t.ac_rating)),
        ("efficiency", (80.0..100.0).contains(&t.efficiency)),
    ]
    .into_iter()
    .find_map(|(field, within)| (!within).then(|| field.to_owned()));
    named.or_else(|| {
        let current = |i: &MpptInput| (1.0..=100.0).contains(&i.max_current);
        let at = t.inputs.iter().position(|i| !current(i))?;
        Some(format!("inputs/{at}/maxCurrent"))
    })
}

/// The first value of a physical optimizer type that a datasheet would not print.
fn implausible_optimizer(t: &OptimizerType) -> Option<String> {
    // The low-voltage directive ends at 1500 V DC.
    let volts = |v: f64| v <= 1500.0;
    let amperes = |a: f64| (1.0..=100.0).contains(&a);
    [
        ("maxInputVoltage", volts(t.max_input_voltage)),
        ("maxInputCurrent", amperes(t.max_input_current)),
        (
            "maxInputPower",
            (50.0..=10_000.0).contains(&t.max_input_power),
        ),
        ("maxOutputVoltage", volts(t.max_output_voltage)),
        ("maxOutputCurrent", amperes(t.max_output_current)),
        ("efficiency", (80.0..100.0).contains(&t.efficiency)),
    ]
    .into_iter()
    .find_map(|(field, within)| (!within).then(|| field.to_owned()))
}

/// The first value of a physical micro-inverter type that a datasheet would not print.
fn implausible_micro_inverter(t: &MicroInverterType) -> Option<String> {
    let named = [
        ("acRating", (100.0..=5000.0).contains(&t.ac_rating)),
        ("efficiency", (80.0..100.0).contains(&t.efficiency)),
        ("maxOnCircuit", t.max_on_circuit <= 100),
    ]
    .into_iter()
    .find_map(|(field, within)| (!within).then(|| field.to_owned()));
    named.or_else(|| {
        let at = t
            .inputs
            .iter()
            .position(|i| !(1.0..=100.0).contains(&i.max_current) || i.max_voltage > 1500.0)?;
        Some(format!("inputs/{at}/maxCurrent"))
    })
}

/// The first value of a physical battery type that a datasheet would not print.
fn implausible_battery(t: &BatteryType) -> Option<String> {
    // Charged or discharged in 15 minutes to 20 hours.
    let rate = |power: f64| {
        (100.0..=1_000_000.0).contains(&power)
            && (0.05..=4.0).contains(&(power / t.usable_capacity))
    };
    [
        (
            "usableCapacity",
            (100.0..=2_000_000.0).contains(&t.usable_capacity),
        ),
        ("chargePower", rate(t.charge_power)),
        ("dischargePower", rate(t.discharge_power)),
        (
            "roundTripEfficiency",
            (70.0..100.0).contains(&t.round_trip_efficiency),
        ),
    ]
    .into_iter()
    .find_map(|(field, within)| (!within).then(|| field.to_owned()))
}

fn refuse(model: &str, field: Option<String>) -> Result<(), Invalid> {
    field.map_or(Ok(()), |field| {
        Err(Invalid::Value {
            model: model.to_owned(),
            field,
        })
    })
}
