//! The PV layout (ADR 17): module types and strings wired to inverters' MPPT inputs.
//!
//! The layout module owns the `module_type`, `pv_string`, `layout`, `layout_string`,
//! `layout_document` and `layout_string_key` tables. Ids are never reused; a layout keeps one
//! version per instant it applies from, and each stored change appends to the change log (ADR 19).
//! Its scene is the geometry engine's document (ADR 30), which a change over the API sets alone.
//! The document is the one writer of the strings and the devices' inverter and battery types
//! (ADR 34): a version's string rows are derived from it on save.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::{Arc, Mutex, PoisonError, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::Json;
use axum::extract::rejection::{JsonRejection, QueryRejection};
use axum::extract::{Query, State};
use axum::http::StatusCode;
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use sunreye_catalogue::modules as catalogue;
pub use sunreye_catalogue::modules::Datasheet;
use sunreye_profile::{Inverter, Profile};
use sunreye_pv as pv;
use tokio::sync::watch;
use utoipa::{IntoParams, ToSchema};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Clock, Code, Problem, ProblemDetails, Refused, internal};
use crate::bakes::OcclusionBakes;
use crate::bus::DeviceId;
use crate::changes::{self, Action, Entry, Subject};
use crate::storage::{Database, Error};

mod by_form;
mod document;
pub use by_form::{Draft, StringDraft};
#[cfg(test)]
mod tests;

const BODY: Problem = Problem {
    status: StatusCode::BAD_REQUEST,
    code: Code::RequestBody,
};
const QUERY: Problem = Problem {
    status: StatusCode::BAD_REQUEST,
    code: Code::RequestQuery,
};
const NONE: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::LayoutNone,
};
/// Who changes the layout: the one admin (ADR 9).
const ACTOR: &str = "admin";

/// Why a layout or module type was refused.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Refusal {
    /// The string names no known inverter.
    Device,
    /// The inverter's profile declares no such MPPT input.
    Input,
    /// An id no string ever had, or one named twice.
    String,
    ModuleType,
    /// A value out of its physical range: a string's by its position, else the datasheet's.
    Value {
        string: Option<usize>,
        field: &'static str,
    },
    /// The geometry engine does not read the document: an unknown format version or field, or
    /// one that does not hold together (ADR 30).
    Document,
    /// Modules need a new place: off their face, across its setback, or over a roof item or
    /// another module (ADR 31). Their scene ids.
    ModulePlace(Vec<u64>),
}

impl From<Refusal> for Refused {
    fn from(refusal: Refusal) -> Self {
        let pointer = match &refusal {
            Refusal::Value { string, field } => Some(string.map_or_else(
                || format!("/{field}"),
                |at| format!("/strings/{at}/{field}"),
            )),
            Refusal::Document | Refusal::ModulePlace(_) => Some("/document".to_owned()),
            Refusal::Device | Refusal::Input | Refusal::String | Refusal::ModuleType => None,
        };
        let problem = Problem::from(&refusal);
        let ids = if let Refusal::ModulePlace(ids) = refusal {
            ids
        } else {
            Vec::new()
        };
        Self {
            problem,
            pointer,
            series: None,
            ids,
            regions: Vec::new(),
        }
    }
}

impl From<&Refusal> for Problem {
    fn from(refusal: &Refusal) -> Self {
        let code = match refusal {
            Refusal::Device => Code::LayoutDevice,
            Refusal::Input => Code::LayoutInput,
            Refusal::String => Code::LayoutString,
            Refusal::ModuleType => Code::LayoutModuleType,
            Refusal::Value { .. } => Code::LayoutValue,
            Refusal::Document => Code::LayoutDocument,
            Refusal::ModulePlace(_) => Code::LayoutModulePlace,
        };
        Self {
            status: StatusCode::UNPROCESSABLE_ENTITY,
            code,
        }
    }
}

/// The inverters strings may be wired to, by device, with their profiles. Clones share one set,
/// which the devices module replaces as devices change.
#[derive(Debug, Clone, Default)]
pub struct Inverters(Arc<RwLock<HashMap<DeviceId, Arc<Profile>>>>);

impl FromIterator<(DeviceId, Arc<Profile>)> for Inverters {
    fn from_iter<I: IntoIterator<Item = (DeviceId, Arc<Profile>)>>(iter: I) -> Self {
        Self(Arc::new(RwLock::new(iter.into_iter().collect())))
    }
}

impl Inverters {
    #[must_use]
    pub fn profile(&self, device: DeviceId) -> Option<Arc<Profile>> {
        let inverters = crate::read(&self.0);
        inverters.get(&device).cloned()
    }

    /// The device's limits: from its inverter type in `types` when it has one, else from its
    /// profile, whole and never mixed (ADR 27). None when neither describes its DC side.
    #[must_use]
    pub fn limits(&self, device: DeviceId, types: Option<&Types>) -> Option<Limits> {
        if let Some(typed) = types.and_then(|t| t.inverter_types.get(&device.0)) {
            return Some(Limits {
                max_input_voltage: typed.max_input_voltage,
                ac_rating: Some(typed.ac_rating),
                efficiency: Some(typed.efficiency),
                inputs: typed.limits(),
            });
        }
        let profile = self.profile(device)?;
        profile.inverter().map(Limits::of)
    }

    /// Each device's profile limits as the scene's plant takes them (ADR 34), for the inverters
    /// without a type of their own.
    #[must_use]
    pub fn scene_limits(&self) -> BTreeMap<u32, sunreye_scene::Limits> {
        crate::read(&self.0)
            .iter()
            .filter_map(|(device, profile)| {
                let inverter = profile.inverter()?;
                Some((
                    device.0,
                    sunreye_scene::Limits {
                        max_input_voltage: inverter.max_input_voltage,
                        ac_rating: inverter.ac_rating,
                        inputs: inverter
                            .mppt
                            .iter()
                            .map(|m| pv::MpptInput {
                                max_current: m.max_current,
                                min_voltage: m.min_voltage,
                                max_voltage: m.max_voltage,
                                start_voltage: m.start_voltage,
                            })
                            .collect(),
                    },
                ))
            })
            .collect()
    }

    /// Every device a string may name: each with a profile, in id order.
    #[must_use]
    pub fn devices(&self) -> Vec<DeviceId> {
        let mut devices: Vec<DeviceId> = crate::read(&self.0).keys().copied().collect();
        devices.sort_unstable_by_key(|d| d.0);
        devices
    }

    /// Replaces the set for every clone.
    pub fn replace(&self, inverters: impl IntoIterator<Item = (DeviceId, Arc<Profile>)>) {
        let inverters = inverters.into_iter().collect();
        *crate::write(&self.0) = inverters;
    }
}

/// An inverter's limits as a layout reads them (ADR 17, 27).
#[derive(Debug, Clone, PartialEq)]
pub struct Limits {
    /// Volts.
    pub max_input_voltage: f64,
    /// Watts of AC output.
    pub ac_rating: Option<f64>,
    /// The European weighted efficiency, in %. Only an inverter type has one: no profile
    /// declares it.
    pub efficiency: Option<f64>,
    /// The MPPT inputs from 1, in order.
    pub inputs: Vec<pv::MpptLimits>,
}

impl Limits {
    fn of(inverter: &Inverter) -> Self {
        Self {
            max_input_voltage: inverter.max_input_voltage,
            ac_rating: inverter.ac_rating,
            efficiency: None,
            inputs: inverter
                .mppt
                .iter()
                .map(|m| pv::MpptLimits {
                    max_current: m.max_current,
                    min_voltage: m.min_voltage,
                    max_voltage: m.max_voltage,
                    start_voltage: m.start_voltage,
                })
                .collect(),
        }
    }
}

/// The inverter and battery types a version's devices carry, by device id, copied by value
/// (ADR 27). Stored as this JSON, which refuses a member this build does not know (ADR 25).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Types {
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub inverter_types: BTreeMap<u32, pv::InverterType>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub battery_types: BTreeMap<u32, pv::BatteryType>,
}

#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
pub struct ModuleType {
    /// Stable; never reused.
    pub id: u32,
    #[serde(flatten)]
    pub datasheet: Datasheet,
}

/// Where a string sits and what it is made of.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Wiring {
    pub name: String,
    /// The string's module type, by value (ADR 34): what its forecast and checks read.
    pub datasheet: Datasheet,
    /// The library's module type a string stored before by-value types named, while its
    /// datasheet is that one's; none for a string the document brought (ADR 34).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub module_type: Option<u32>,
    /// The inverter's device id.
    pub device: u32,
    /// The MPPT input, from 1, as the `pv.mppt.*` index.
    pub input: u32,
    pub modules: u16,
    /// How many of its modules have an optimizer.
    pub optimized: u16,
    /// Their optimizer type, by value: its first optimized module's (ADR 34). None for a string
    /// without placed modules, whose optimizers are ADR 17's, 99 % and no limits.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub optimizer_type: Option<pv::OptimizerType>,
    /// Degrees from horizontal.
    pub tilt: f64,
    /// Degrees: 0 south, −90 east, 90 west.
    pub azimuth: f64,
    /// Wiring, soiling and mismatch, in %.
    pub loss: f64,
}

/// Modules in series on one plane; strings on one MPPT input are in parallel.
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
pub struct PvString {
    /// Stable; never reused. The `pv.string.power` index.
    pub id: u32,
    #[serde(flatten)]
    pub wiring: Wiring,
}

/// The document of a scene without a building, as the engine saves it.
fn empty_document() -> String {
    sunreye_scene::Engine::default().save().unwrap_or_default()
}

/// One layout version.
#[derive(Debug, Clone, PartialEq)]
pub struct Version {
    pub applies_from: SystemTime,
    pub strings: Vec<PvString>,
    pub types: Types,
    /// The geometry engine's document, as the engine saves it; none in a version stored before
    /// it, whose scene of the old shape is not read (ADR 30, *Start fresh*). It holds `types`.
    pub document: Option<String>,
}

impl Version {
    /// The ids of the strings that share their MPPT input, by inverter device: their
    /// `pv.string.power` is estimated, not measured (ADR 17).
    #[must_use]
    pub fn estimated(&self) -> BTreeMap<u32, Vec<u32>> {
        let mut estimated: BTreeMap<u32, Vec<u32>> = BTreeMap::new();
        for string in &self.strings {
            let w = &string.wiring;
            let shared = self.strings.iter().any(|s| {
                s.id != string.id && s.wiring.device == w.device && s.wiring.input == w.input
            });
            if shared {
                estimated.entry(w.device).or_default().push(string.id);
            }
        }
        estimated
    }
}

/// A string whose open-circuit voltage in the cold exceeds its inverter's maximum DC input
/// voltage: saved all the same, since the plant may already exist (ADR 20).
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct Warning {
    pub string: u32,
    /// Volts at −10 °C.
    pub open_circuit_voltage: f64,
    /// Volts, from the inverter's profile.
    pub max_input_voltage: f64,
}

/// The version in force at `at`; `versions` in the order [`Layouts::versions`] returns.
#[must_use]
pub fn in_force(versions: &[Version], at: SystemTime) -> Option<&Version> {
    versions.iter().rev().find(|v| v.applies_from <= at)
}

/// The layout feature module; clones share one.
#[derive(Debug, Clone)]
pub struct Layouts {
    database: Database,
    inverters: Inverters,
    changed: Arc<watch::Sender<()>>,
    plan: Arc<Mutex<Option<pv::Plan>>>,
    /// The stored strings, by layout and string, whose optimizer type was found unreadable and
    /// warned of: each once.
    unreadable: Arc<Mutex<BTreeSet<StoredString>>>,
}

impl Layouts {
    #[must_use]
    pub fn new(database: Database, inverters: Inverters) -> Self {
        Self {
            database,
            inverters,
            changed: Arc::new(watch::channel(()).0),
            plan: Arc::default(),
            unreadable: Arc::default(),
        }
    }

    /// The plan every run of the model shares (ADR 17): the last one compiled, which keeps its
    /// shading table and traces it again only for a scene other than the last one run. One plan,
    /// never one per version: Home's memory is bounded (ADR 38).
    #[must_use]
    pub fn plan(&self) -> Arc<Mutex<Option<pv::Plan>>> {
        Arc::clone(&self.plan)
    }

    /// Marked changed by each layout change.
    #[must_use]
    pub fn changes(&self) -> watch::Receiver<()> {
        self.changed.subscribe()
    }

    #[must_use]
    pub const fn inverters(&self) -> &Inverters {
        &self.inverters
    }

    /// Every module type, by id.
    ///
    /// # Errors
    /// The file cannot be read.
    pub async fn module_types(&self) -> Result<Vec<ModuleType>, Error> {
        self.database.run(read_module_types).await
    }

    /// Every version, by the instant it applies from, a later change after an earlier one.
    ///
    /// # Errors
    /// The file cannot be read.
    pub async fn versions(&self) -> Result<Vec<Version>, Error> {
        let (versions, unreadable) = self.database.run(read_checked).await?;
        let mut warned = self
            .unreadable
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        for (layout, string) in unreadable {
            if warned.insert((layout, string)) {
                // Another build's format: the string is reckoned with ADR 17's optimizer.
                tracing::warn!(
                    layout,
                    string,
                    "stored optimizer type unreadable, 99 % assumed"
                );
            }
        }
        Ok(versions)
    }

    /// Adds a module type with a fresh id.
    ///
    /// # Errors
    /// A datasheet value is not physical, or the file cannot be written.
    pub async fn add_module_type(&self, datasheet: Datasheet) -> Result<ModuleType, Refused> {
        if let Some(field) = datasheet.unphysical() {
            return Err(Refusal::Value {
                string: None,
                field,
            }
            .into());
        }
        let stored = datasheet.clone();
        let id = self
            .database
            .run(move |db| insert_module_type(db, &stored))
            .await
            .map_err(internal)?;
        Ok(ModuleType { id, datasheet })
    }

    /// Stores `document` as the layout from `applies_from` on, its string rows derived from it
    /// (ADR 34). The strings in force then that were never written into a document of its key
    /// carry on beside them, so a document made before strings were takes none away.
    ///
    /// # Errors
    /// The engine does not read the document, it holds strings but no key, or the file cannot be
    /// written.
    pub async fn draw(
        &self,
        applies_from: SystemTime,
        document: &str,
        changed: SystemTime,
    ) -> Result<Version, Refused> {
        let engine = placed(document)?;
        // Strings under no key could be mapped under none a later save names (ADR 34).
        if engine.key().is_none() && !engine.strings().is_empty() {
            return Err(Refusal::Document.into());
        }
        let stored = self
            .database
            .run(move |db| insert_document(db, applies_from, &engine, changed))
            .await
            .map_err(internal)?;
        Ok(self.stored(stored))
    }

    /// The version in force at `at` as the editor opens it (ADR 34): its document holding the
    /// strings it stored that were never written into it, mapped to their ids. A version without
    /// a document is served an otherwise empty one. The document so written is stored in place,
    /// so a second read serves the same.
    ///
    /// # Errors
    /// The file cannot be read or written.
    pub async fn served(&self, at: SystemTime) -> Result<Option<Version>, Error> {
        self.database.run(move |db| serve(db, at)).await
    }

    /// Each scene string of `version`'s document by scene id, to its string's id (#985).
    ///
    /// # Errors
    /// The file cannot be read.
    pub async fn scenes(&self, version: &Version) -> Result<BTreeMap<u64, u32>, Error> {
        let (document, strings) = (version.document.clone(), version.strings.clone());

        self.database
            .run(move |db| document::scenes(db, document.as_deref(), &strings))
            .await
    }

    /// The version a change answers with; a stored one marks the layout changed.
    fn stored(&self, (version, stored): (Version, bool)) -> Version {
        if stored {
            self.changed.send_replace(());
        }
        version
    }

    /// Each string of `version` whose open-circuit voltage at −10 °C exceeds its inverter's
    /// maximum DC input voltage (ADR 20), from its inverter type or else its profile (ADR 27).
    #[must_use]
    pub fn warnings(&self, version: &Version) -> Vec<Warning> {
        version
            .strings
            .iter()
            .filter_map(|string| {
                let w = &string.wiring;
                let limits = self
                    .inverters
                    .limits(DeviceId(w.device), Some(&version.types))?;
                let limit = limits.max_input_voltage;
                let voltage = pv::open_circuit_voltage(&w.datasheet.model(), w.modules, pv::COLD);
                (voltage > limit).then_some(Warning {
                    string: string.id,
                    open_circuit_voltage: voltage,
                    max_input_voltage: limit,
                })
            })
            .collect()
    }

    /// The module type and layout routes; viewers read them (ADR 20).
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new()
            .routes(routes!(list_module_types, add_module_type))
            .routes(routes!(module_catalogue))
            .routes(routes!(layout, change_layout))
    }
}

fn seconds(time: SystemTime) -> i64 {
    let since = time.duration_since(UNIX_EPOCH).unwrap_or_default();
    i64::try_from(since.as_secs()).unwrap_or(i64::MAX)
}

fn time(seconds: i64) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(u64::try_from(seconds).unwrap_or(0))
}

/// The engine holding `document`: refused where it does not read it (ADR 30), or while modules
/// need a new place, naming them (ADR 31).
fn placed(document: &str) -> Result<sunreye_scene::Engine, Refusal> {
    let mut engine = sunreye_scene::Engine::default();
    engine.load(document).map_err(|_| Refusal::Document)?;
    let unplaced = engine.unplaced().map_err(|_| Refusal::Document)?;
    if !unplaced.is_empty() {
        return Err(Refusal::ModulePlace(
            unplaced.iter().map(|id| id.0).collect(),
        ));
    }
    Ok(engine)
}

fn insert_module_type(db: &Connection, d: &Datasheet) -> rusqlite::Result<u32> {
    db.execute(
        "INSERT INTO module_type (name, pmax, vmp, imp, voc, isc, power_coefficient,
           voltage_coefficient, current_coefficient, width, height, bypass_diodes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![
            d.name,
            d.pmax,
            d.vmp,
            d.imp,
            d.voc,
            d.isc,
            d.power_coefficient,
            d.voltage_coefficient,
            d.current_coefficient,
            d.width,
            d.height,
            d.bypass_diodes
        ],
    )?;
    Ok(u32::try_from(db.last_insert_rowid()).unwrap_or(u32::MAX))
}

fn read_module_types(db: &Connection) -> rusqlite::Result<Vec<ModuleType>> {
    db.prepare(
        "SELECT id, name, pmax, vmp, imp, voc, isc, power_coefficient, voltage_coefficient,
           current_coefficient, width, height, bypass_diodes
         FROM module_type ORDER BY id",
    )?
    .query_map([], |row| {
        Ok(ModuleType {
            id: row.get(0)?,
            datasheet: Datasheet {
                name: row.get(1)?,
                pmax: row.get(2)?,
                vmp: row.get(3)?,
                imp: row.get(4)?,
                voc: row.get(5)?,
                isc: row.get(6)?,
                power_coefficient: row.get(7)?,
                voltage_coefficient: row.get(8)?,
                current_coefficient: row.get(9)?,
                width: row.get(10)?,
                height: row.get(11)?,
                bypass_diodes: row.get(12)?,
            },
        })
    })?
    .collect()
}

/// Stores the document in `engine` from `applies_from` on as sent, its string rows derived from
/// it beside the rows in force then that were never written into a document of its key, as
/// [`insert_version`] stores a version. The editor keeps its own document after Save, so the
/// core writes nothing into it here.
fn insert_document(
    db: &Connection,
    applies_from: SystemTime,
    engine: &sunreye_scene::Engine,
    changed: SystemTime,
) -> rusqlite::Result<(Version, bool)> {
    let tx = db.unchecked_transaction()?;
    let versions = read_versions(&tx)?;
    let current = in_force(&versions, applies_from).map_or(&[][..], |v| &v.strings);
    let strings = document::derive(&tx, engine, current)?;
    let document = engine.save().unwrap_or_default();
    let version = Version {
        applies_from: time(seconds(applies_from)),
        strings,
        types: document::types(Some(&document)),
        document: Some(document),
    };
    let stored = store(&tx, version, changed)?;
    tx.commit()?;
    Ok(stored)
}

/// The version in force at `at` with its stored strings written into its document, which is
/// stored in place where that changed it.
fn serve(db: &Connection, at: SystemTime) -> rusqlite::Result<Option<Version>> {
    let tx = db.unchecked_transaction()?;
    let versions = read_versions(&tx)?;
    let Some(mut version) = in_force(&versions, at).cloned() else {
        return Ok(None);
    };
    if document::complete(&tx, version.document.as_deref(), &version.strings)? {
        return Ok(Some(version));
    }
    let mut engine = sunreye_scene::Engine::default();
    let stored = match &version.document {
        Some(document) => document::rekeyed(&tx, document)?,
        None => empty_document(),
    };
    if engine.load(&stored).is_err() {
        return Ok(Some(version));
    }
    document::write_in(&tx, &mut engine, &version.strings)?;
    let document = engine.save().unwrap_or_default();
    tx.execute(
        "INSERT INTO layout_document (layout, document)
         SELECT id, ?2 FROM layout WHERE applies_from = ?1
         ON CONFLICT (layout) DO UPDATE SET document = excluded.document",
        params![seconds(version.applies_from), document],
    )?;
    tx.commit()?;
    version.document = Some(document);
    Ok(Some(version))
}

/// Writes `version` unless it equals the one in force at its instant: that one returns, with
/// `false`.
fn store(
    db: &Connection,
    version: Version,
    changed: SystemTime,
) -> rusqlite::Result<(Version, bool)> {
    let versions = read_versions(db)?;
    if let Some(current) = in_force(&versions, version.applies_from)
        && same(current, &version.strings)
        && current.types == version.types
        && current.document == version.document
    {
        return Ok((current.clone(), false));
    }
    write_version(db, &version, changed)?;
    Ok((version, true))
}

/// Writes `version` in place of the one from its instant, with its change log entry.
fn write_version(db: &Connection, version: &Version, changed: SystemTime) -> rusqlite::Result<()> {
    let (layout, action) = replace_layout(db, version.applies_from, changed)?;
    for s in &version.strings {
        insert_string(db, layout, s)?;
    }
    if let Some(document) = &version.document {
        db.execute(
            "INSERT INTO layout_document (layout, document) VALUES (?1, ?2)",
            params![layout, document],
        )?;
    }
    let modules: u32 = version
        .strings
        .iter()
        .map(|s| u32::from(s.wiring.modules))
        .sum();
    let entry = Entry {
        subject: Subject::Layout,
        id: u32::try_from(layout).unwrap_or(u32::MAX),
        action,
        state: Some(serde_json::json!({ "strings": version.strings.len(), "modules": modules })),
        actor: ACTOR,
        changed,
        applies_from: version.applies_from,
    };
    changes::append(db, &entry)
}

/// Degrees within which a plane is the same: one may differ in its last bits from the one an
/// older build derived.
const ROUNDING: f64 = 1e-9;

/// Whether `version` has these strings, in any order.
fn same(version: &Version, strings: &[PvString]) -> bool {
    let by_id = |strings: &[PvString]| {
        let mut sorted = strings.to_vec();
        sorted.sort_by_key(|s| s.id);
        sorted
    };
    let close = |a: f64, b: f64| (a - b).abs() < ROUNDING;
    let alike = |a: &PvString, b: &PvString| {
        let (x, y) = (&a.wiring, &b.wiring);
        a.id == b.id
            && close(x.tilt, y.tilt)
            && close(x.azimuth, y.azimuth)
            && Wiring {
                tilt: y.tilt,
                azimuth: y.azimuth,
                ..x.clone()
            } == *y
    };
    version.strings.len() == strings.len()
        && by_id(&version.strings)
            .iter()
            .zip(&by_id(strings))
            .all(|(a, b)| alike(a, b))
}

/// The version applying from `applies_from`, emptied of its strings and document, or a new one.
fn replace_layout(
    db: &Connection,
    applies_from: SystemTime,
    changed: SystemTime,
) -> rusqlite::Result<(i64, Action)> {
    let existing: Option<i64> = db
        .query_row(
            "SELECT id FROM layout WHERE applies_from = ?1",
            [seconds(applies_from)],
            |row| row.get(0),
        )
        .optional()?;
    let Some(layout) = existing else {
        db.execute(
            "INSERT INTO layout (applies_from, changed, actor) VALUES (?1, ?2, ?3)",
            params![seconds(applies_from), seconds(changed), ACTOR],
        )?;
        return Ok((db.last_insert_rowid(), Action::Add));
    };
    db.execute(
        "UPDATE layout SET changed = ?2, actor = ?3 WHERE id = ?1",
        params![layout, seconds(changed), ACTOR],
    )?;
    db.execute("DELETE FROM layout_string WHERE layout = ?1", [layout])?;
    db.execute("DELETE FROM layout_document WHERE layout = ?1", [layout])?;
    Ok((layout, Action::Change))
}

fn insert_string(db: &Connection, layout: i64, s: &PvString) -> rusqlite::Result<()> {
    let w = &s.wiring;
    let d = &w.datasheet;
    let optimizer_type = w
        .optimizer_type
        .as_ref()
        .and_then(|datasheet| serde_json::to_string(datasheet).ok());
    db.execute(
        "INSERT INTO layout_string (layout, string, name, module_type, module_name, pmax, vmp, imp,
           voc, isc, power_coefficient, voltage_coefficient, current_coefficient, width, height,
           bypass_diodes, device, input, modules, optimized, tilt, azimuth, loss, optimizer_type)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18,
           ?19, ?20, ?21, ?22, ?23, ?24)",
        params![
            layout,
            s.id,
            w.name,
            w.module_type,
            d.name,
            d.pmax,
            d.vmp,
            d.imp,
            d.voc,
            d.isc,
            d.power_coefficient,
            d.voltage_coefficient,
            d.current_coefficient,
            d.width,
            d.height,
            d.bypass_diodes,
            w.device,
            w.input,
            w.modules,
            w.optimized,
            w.tilt,
            w.azimuth,
            w.loss,
            optimizer_type
        ],
    )?;
    Ok(())
}

/// A layout's row with its document, still as text.
struct Stored {
    id: i64,
    applies_from: i64,
    document: Option<String>,
}

/// Every version, by the instant it applies from.
fn read_versions(db: &Connection) -> rusqlite::Result<Vec<Version>> {
    read_checked(db).map(|(versions, _)| versions)
}

/// A stored string by its layout's row id and its own id.
type StoredString = (i64, u32);

/// The same, and each stored string whose optimizer type it could not read and so reckons with
/// none.
fn read_checked(db: &Connection) -> rusqlite::Result<(Vec<Version>, Vec<StoredString>)> {
    let mut strings = db.prepare(
        "SELECT string, name, module_type, device, input, modules, optimized, tilt, azimuth, loss,
           module_name, pmax, vmp, imp, voc, isc, power_coefficient, voltage_coefficient,
           current_coefficient, width, height, bypass_diodes, optimizer_type
         FROM layout_string WHERE layout = ?1 ORDER BY string",
    )?;
    let layouts: Vec<Stored> = db
        .prepare(
            "SELECT id, applies_from, document FROM layout
             LEFT JOIN layout_document ON layout_document.layout = id
             ORDER BY applies_from, id",
        )?
        .query_map([], |row| {
            Ok(Stored {
                id: row.get(0)?,
                applies_from: row.get(1)?,
                document: row.get(2)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    let mut unreadable = Vec::new();
    let versions = layouts
        .into_iter()
        .map(|stored| {
            let read: Vec<(PvString, bool)> = strings
                .query_map([stored.id], read_string)?
                .collect::<rusqlite::Result<_>>()?;
            let strings = read
                .into_iter()
                .map(|(string, readable)| {
                    if !readable {
                        unreadable.push((stored.id, string.id));
                    }
                    string
                })
                .collect();
            Ok(Version {
                applies_from: time(stored.applies_from),
                strings,
                types: document::types(stored.document.as_deref()),
                document: stored.document,
            })
        })
        .collect::<rusqlite::Result<_>>()?;
    Ok((versions, unreadable))
}

/// A `layout_string` row as its string, and whether its optimizer type, where it stores one,
/// was read: one another build wrote unreadably is none.
fn read_string(row: &rusqlite::Row<'_>) -> rusqlite::Result<(PvString, bool)> {
    let stored = row.get::<_, Option<String>>(22)?;
    let optimizer_type = stored
        .as_deref()
        .and_then(|json| serde_json::from_str(json).ok());
    let readable = stored.is_none() || optimizer_type.is_some();
    let string = PvString {
        id: row.get(0)?,
        wiring: Wiring {
            name: row.get(1)?,
            datasheet: Datasheet {
                name: row.get(10)?,
                pmax: row.get(11)?,
                vmp: row.get(12)?,
                imp: row.get(13)?,
                voc: row.get(14)?,
                isc: row.get(15)?,
                power_coefficient: row.get(16)?,
                voltage_coefficient: row.get(17)?,
                current_coefficient: row.get(18)?,
                width: row.get(19)?,
                height: row.get(20)?,
                bypass_diodes: row.get(21)?,
            },
            module_type: row.get(2)?,
            device: row.get(3)?,
            input: row.get(4)?,
            modules: row.get(5)?,
            optimized: row.get(6)?,
            optimizer_type,
            tilt: row.get(7)?,
            azimuth: row.get(8)?,
            loss: row.get(9)?,
        },
    };
    Ok((string, readable))
}

type LayoutState = State<(Layouts, Clock)>;

#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
struct ModuleTypes {
    module_types: Vec<ModuleType>,
}

#[utoipa::path(get, path = "/api/v1/module-types", responses(
    (status = 200, body = ModuleTypes),
    (status = 401, body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn list_module_types(State((layouts, _)): LayoutState) -> Result<Json<ModuleTypes>, Problem> {
    let module_types = layouts.module_types().await.map_err(internal)?;
    Ok(Json(ModuleTypes { module_types }))
}

/// The module catalogue's sheets, as the admin picks a datasheet to add as a module type.
#[derive(Serialize, ToSchema)]
struct ModuleCatalogue {
    sheets: Vec<sunreye_catalogue::Sheet>,
}

#[utoipa::path(get, path = "/api/v1/module-catalogue", responses(
    (status = 200, body = ModuleCatalogue),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn module_catalogue() -> Result<Json<ModuleCatalogue>, Problem> {
    let sheets = catalogue::bundled().map_err(internal)?;
    Ok(Json(ModuleCatalogue { sheets }))
}

/// Adds a module type from its datasheet, entered or copied from the module catalogue.
#[utoipa::path(post, path = "/api/v1/module-types", request_body = Datasheet, responses(
    (status = 201, body = ModuleType),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn add_module_type(
    State((layouts, _)): LayoutState,
    body: Result<Json<Datasheet>, JsonRejection>,
) -> Result<(StatusCode, Json<ModuleType>), Refused> {
    let Json(datasheet) = body.map_err(|_| BODY)?;
    let added = layouts.add_module_type(datasheet).await?;
    Ok((StatusCode::CREATED, Json(added)))
}

/// One layout version.
#[derive(Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
struct Layout {
    /// RFC 3339, UTC.
    applies_from: String,
    strings: Vec<PvString>,
    #[serde(flatten)]
    types: Types,
    /// The geometry engine's document (ADR 30), as the engine saves it: the editor loads it.
    /// None in a layout stored before it.
    #[serde(skip_serializing_if = "Option::is_none")]
    document: Option<String>,
    /// Each scene string of the document by its scene id, to the id of the string it is: what
    /// `pv.string.power` hangs on (ADR 34 *Two ids*, #985). None without a scene string.
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    #[schema(required = false)]
    scene_strings: BTreeMap<u64, u32>,
    warnings: Vec<Warning>,
}

impl Layout {
    fn new(version: &Version, warnings: Vec<Warning>, scene_strings: BTreeMap<u64, u32>) -> Self {
        Self {
            applies_from: jiff::Timestamp::try_from(version.applies_from)
                .map(|t| t.to_string())
                .unwrap_or_default(),
            strings: version.strings.clone(),
            types: version.types.clone(),
            document: version.document.clone(),
            scene_strings,
            warnings,
        }
    }
}

#[derive(Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
struct At {
    /// RFC 3339; now when absent.
    at: Option<String>,
}

/// The layout in force at an instant. Its document holds every string the version stores
/// (ADR 34): one stored before the editor is written in, typed with its count and plane.
#[utoipa::path(get, path = "/api/v1/layout", params(At), responses(
    (status = 200, body = Layout),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn layout(
    State((layouts, clock)): LayoutState,
    at: Result<Query<At>, QueryRejection>,
) -> Result<Json<Layout>, Problem> {
    let Query(At { at }) = at.map_err(|_| QUERY)?;
    let at = at.as_deref().map_or_else(|| Ok(clock()), instant)?;
    let version = layouts.served(at).await.map_err(internal)?.ok_or(NONE)?;
    let warnings = layouts.warnings(&version);
    let scenes = layouts.scenes(&version).await.map_err(internal)?;
    Ok(Json(Layout::new(&version, warnings, scenes)))
}

/// A layout change: the document from an instant on, the one writer of the strings and the
/// devices' types (ADR 34). A member this core does not know is refused, not dropped (ADR 25).
#[derive(Deserialize, ToSchema)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LayoutChange {
    /// RFC 3339.
    applies_from: String,
    /// The geometry engine's document (ADR 30), as the engine saves it. One of a format version
    /// or with a field the engine does not know is refused.
    document: String,
}

/// Changes the layout from an instant on: its string rows are derived from the document.
#[utoipa::path(put, path = "/api/v1/layout", request_body = LayoutChange, responses(
    (status = 200, body = Layout),
    (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
))]
async fn change_layout(
    State((layouts, clock, bakes)): State<(Layouts, Clock, OcclusionBakes)>,
    body: Result<Json<LayoutChange>, JsonRejection>,
) -> Result<Json<Layout>, Refused> {
    let Json(change) = body.map_err(|_| BODY)?;
    let applies_from = instant(&change.applies_from).map_err(|_| BODY)?;
    let version = layouts
        .draw(applies_from, &change.document, clock())
        .await?;
    // The version is stored: a bake no kept version matches goes, and a failure to delete it
    // leaves the Save done (ADR 35).
    if let Err(e) = bakes.prune(&layouts).await {
        tracing::warn!("occlusion bakes not pruned: {e}");
    }
    let warnings = layouts.warnings(&version);
    let scenes = layouts.scenes(&version).await.map_err(internal)?;
    Ok(Json(Layout::new(&version, warnings, scenes)))
}

fn instant(text: &str) -> Result<SystemTime, Problem> {
    let instant: jiff::Timestamp = text.parse().map_err(|_| QUERY)?;
    Ok(instant.into())
}
