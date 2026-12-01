//! The document as the one writer of strings (ADR 34): the core's rows are derived from it, and
//! the strings a plant stored before the editor are written into it. The core maps the
//! document's key and each scene string id to its own string id; a stored string with no entry
//! under a document's key was never written into it, one with an entry but absent from it was
//! deleted.

use std::collections::BTreeMap;
use std::fmt::Write as _;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use sunreye_scene::{AddString, AddType, Engine, Id, Kind, NewType, Operation, Property, Set};

use super::{Datasheet, PvString, Types, Wiring};

/// The key and the devices' types of a stored document, read without the engine: every read of
/// the versions takes them.
#[derive(Deserialize)]
struct Carried {
    #[serde(default)]
    key: Option<String>,
    scene: CarriedScene,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CarriedScene {
    #[serde(default)]
    inverter_types: BTreeMap<u32, sunreye_pv::InverterType>,
    #[serde(default)]
    battery_types: BTreeMap<u32, sunreye_pv::BatteryType>,
}

/// What `document` carries; none where it does not read.
fn carried(document: Option<&str>) -> Option<Carried> {
    document.and_then(|document| serde_json::from_str::<Carried>(document).ok())
}

/// The key `document` names; none where it names none or does not read.
fn key(document: Option<&str>) -> Option<String> {
    carried(document).and_then(|carried| carried.key)
}

/// The devices' types `document` carries; none where it does not read.
pub(super) fn types(document: Option<&str>) -> Types {
    carried(document)
        .map(|carried| Types {
            inverter_types: carried.scene.inverter_types,
            battery_types: carried.scene.battery_types,
        })
        .unwrap_or_default()
}

/// Whether `document` names its key and every string of `strings` is mapped under it: written
/// in, or deleted since.
pub(super) fn complete(
    db: &Connection,
    document: Option<&str>,
    strings: &[PvString],
) -> rusqlite::Result<bool> {
    let Some(key) = key(document) else {
        return Ok(false);
    };
    let mapped = mapped(db, &key)?;

    Ok(strings.iter().all(|string| mapped.contains(&string.id)))
}

/// Each scene string of `document` mapped under its key to one of `strings`, by scene id: the
/// core's string id a live view reads the string's power by (#985). None without a key.
pub(super) fn scenes(
    db: &Connection,
    document: Option<&str>,
    strings: &[PvString],
) -> rusqlite::Result<BTreeMap<u64, u32>> {
    let Some(key) = key(document) else {
        return Ok(BTreeMap::new());
    };
    let mut held = db.prepare("SELECT scene, string FROM layout_string_key WHERE key = ?1")?;
    let pairs = held.query_map([key], |row| {
        Ok((row.get::<_, i64>(0)?, row.get::<_, u32>(1)?))
    })?;
    let mut scenes = BTreeMap::new();

    for pair in pairs {
        let (scene, string) = pair?;

        if let Ok(scene) = u64::try_from(scene)
            && strings.iter().any(|held| held.id == string)
        {
            scenes.insert(scene, string);
        }
    }

    Ok(scenes)
}

/// `document` under a new key, each map entry of its old key copied to it: an editor still open
/// on it holds the old key and its counter, so the scene ids a write-in issues go under a key it
/// never names (ADR 34). A document without a key is as it was.
pub(super) fn rekeyed(db: &Connection, document: &str) -> rusqlite::Result<String> {
    let Ok(mut value) = serde_json::from_str::<serde_json::Value>(document) else {
        return Ok(document.to_owned());
    };
    let Some(old) = value.get("key").and_then(serde_json::Value::as_str) else {
        return Ok(document.to_owned());
    };
    let key = random_key();

    db.execute(
        "INSERT INTO layout_string_key (key, scene, string)
         SELECT ?2, scene, string FROM layout_string_key WHERE key = ?1",
        params![old, key],
    )?;
    if let Some(held) = value.get_mut("key") {
        *held = serde_json::Value::String(key);
    }

    Ok(value.to_string())
}

/// Gives the document in `engine` a key where it has none and writes into it each of `strings`
/// never written in under that key, typed with its count and plane, mapped to its id.
pub(super) fn write_in(
    db: &Connection,
    engine: &mut Engine,
    strings: &[PvString],
) -> rusqlite::Result<()> {
    if engine.key().is_none() {
        engine.give_key(&random_key()).ok();
    }

    let key = engine.key().unwrap_or_default().to_owned();
    let mapped = mapped(db, &key)?;

    for string in strings.iter().filter(|string| !mapped.contains(&string.id)) {
        let Some(scene) = written(engine, &string.wiring) else {
            continue;
        };

        db.execute(
            "INSERT INTO layout_string_key (key, scene, string) VALUES (?1, ?2, ?3)",
            params![key, scene_id(scene), string.id],
        )?;
    }

    Ok(())
}

/// The core's strings of the document in `engine`, each a string it can store: on an input,
/// of a type, with modules and a plane, then each of `current` never written into a document of
/// its key, as it is. A string new to the core takes a fresh id; a typed one in `current` keeps
/// its optimized count, a scene-wired one counts its modules' optimizers and takes its first
/// optimized module's type; one in `current` keeps the library type it names while its
/// datasheet is unchanged. The
/// module type is the document's, by value: the library is left as it is.
pub(super) fn derive(
    db: &Connection,
    engine: &Engine,
    current: &[PvString],
) -> rusqlite::Result<Vec<PvString>> {
    let key = engine.key();
    let unwritten = match key {
        Some(key) => {
            let mapped = mapped(db, key)?;

            current
                .iter()
                .filter(|string| !mapped.contains(&string.id))
                .cloned()
                .collect()
        }
        None => current.to_vec(),
    };
    let mut strings = written_rows(db, engine, current)?;

    strings.extend(unwritten);

    Ok(strings)
}

/// The rows of the strings the document in `engine` holds.
fn written_rows(
    db: &Connection,
    engine: &Engine,
    current: &[PvString],
) -> rusqlite::Result<Vec<PvString>> {
    let key = engine.key().unwrap_or_default();
    let mut strings = Vec::new();

    for wired in engine.strings() {
        let (Some(device), Some(input), Some(datasheet), Some(tilt), Some(azimuth)) = (
            wired.device,
            wired.input,
            wired.module_type,
            wired.tilt,
            wired.azimuth,
        ) else {
            continue;
        };
        let Ok(modules) = u16::try_from(wired.count) else {
            continue;
        };

        if modules == 0 {
            continue;
        }

        let id = string_id(db, key, wired.id)?;
        let kept = current.iter().find(|string| string.id == id);
        // Scene-wired, its optimizers are its modules'; typed, it keeps its count, ADR 17's.
        let (optimized, optimizer_type) = if wired.placed {
            let count = u16::try_from(wired.optimized).unwrap_or(u16::MAX);

            (count.min(modules), wired.optimizer_type)
        } else {
            let count = kept.map_or(0, |string| string.wiring.optimized.min(modules));

            (count, None)
        };
        let module_type = kept
            .filter(|string| string.wiring.datasheet == datasheet)
            .and_then(|string| string.wiring.module_type);

        strings.push(PvString {
            id,
            wiring: Wiring {
                name: wired.name,
                datasheet,
                module_type,
                device,
                input,
                modules,
                optimized,
                optimizer_type,
                tilt,
                azimuth,
                loss: wired.loss,
            },
        });
    }

    Ok(strings)
}

/// The core's ids of the strings mapped under `key`.
fn mapped(db: &Connection, key: &str) -> rusqlite::Result<Vec<u32>> {
    db.prepare("SELECT string FROM layout_string_key WHERE key = ?1")?
        .query_map([key], |row| row.get(0))?
        .collect()
}

/// The core's id of scene string `scene` of the document `key`, issued where it has none.
fn string_id(db: &Connection, key: &str, scene: Id) -> rusqlite::Result<u32> {
    let known: Option<u32> = db
        .query_row(
            "SELECT string FROM layout_string_key WHERE key = ?1 AND scene = ?2",
            params![key, scene_id(scene)],
            |row| row.get(0),
        )
        .optional()?;

    if let Some(id) = known {
        return Ok(id);
    }

    db.execute("INSERT INTO pv_string DEFAULT VALUES", [])?;

    let id = u32::try_from(db.last_insert_rowid()).unwrap_or(u32::MAX);

    db.execute(
        "INSERT INTO layout_string_key (key, scene, string) VALUES (?1, ?2, ?3)",
        params![key, scene_id(scene), id],
    )?;

    Ok(id)
}

/// Writes `wiring` into the document in `engine` as a typed string of its datasheet; its scene
/// id.
fn written(engine: &mut Engine, wiring: &Wiring) -> Option<Id> {
    let named = AddString {
        name: wiring.name.clone(),
    };
    let added = engine
        .apply(&Operation::AddString(named))
        .or_else(|_| {
            let named = AddString {
                name: "String".to_owned(),
            };

            engine.apply(&Operation::AddString(named))
        })
        .ok()?;
    let id = *added.created.first()?;
    let module_type = document_type(engine, &wiring.datasheet);
    let values = [
        Property::Device(Some(wiring.device)),
        Property::Input(Some(wiring.input)),
        Property::Loss(Some(wiring.loss)),
        Property::ModuleType(module_type),
        Property::Count(Some(u32::from(wiring.modules))),
        Property::Tilt(Some(wiring.tilt)),
        Property::Azimuth(Some(wiring.azimuth)),
    ];

    for property in values {
        let set = Set {
            ids: vec![id],
            property,
        };

        // A value the engine would refuse is one the core never stored: it is left unset.
        engine.apply(&Operation::Set(set)).ok();
    }

    Some(id)
}

/// The document's module type of `datasheet`, added by value where it has none.
fn document_type(engine: &mut Engine, datasheet: &Datasheet) -> Option<Id> {
    let types = engine
        .elements()
        .into_iter()
        .filter(|e| e.kind == Kind::ModuleType);
    let held = types.map(|element| element.id).find(|&id| {
        let reading = engine.read(&[id]).ok();
        let derived = reading.as_ref().and_then(|reading| reading.derived.get(&id));

        matches!(derived, Some(sunreye_scene::Derived::ModuleType { datasheet: held }) if held == datasheet)
    });

    held.or_else(|| {
        let added = AddType {
            r#type: NewType::Module(datasheet.clone()),
        };

        engine
            .apply(&Operation::AddType(added))
            .ok()
            .and_then(|answer| answer.created.first().copied())
    })
}

/// A scene id as SQLite stores it: a document's counter stays far below 2⁶³.
fn scene_id(id: Id) -> i64 {
    i64::try_from(id.0).unwrap_or(i64::MAX)
}

/// A document's key: 128 random bits in hex.
fn random_key() -> String {
    let mut bytes = [0_u8; 16];

    getrandom::fill(&mut bytes).ok();

    bytes.iter().fold(String::new(), |mut key, byte| {
        write!(key, "{byte:02x}").ok();
        key
    })
}
