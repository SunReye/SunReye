//! A layout as a plant stored it before the editor (ADR 34): strings by form, each checked
//! against its inverter, beside a scene that may lack them. The synthetic plant and tests store
//! one so; a change over the API is a document.

use std::time::SystemTime;

use rusqlite::{Connection, OptionalExtension};
use serde::Deserialize;

use super::{
    DeviceId, Layouts, PvString, Refusal, Refused, Types, Version, Wiring, document,
    empty_document, in_force, internal, read_versions, seconds, store, time,
};

#[derive(Deserialize)]
pub struct StringDraft {
    /// A string kept from an earlier version; absent for a new string.
    pub id: Option<u32>,
    #[serde(flatten)]
    pub wiring: Wiring,
}

/// What a plant stored before the editor (ADR 34): every string by form, and a scene that may
/// lack them, as a v3 import writes it (ADR 18). A layout change over the API is a document.
pub struct Draft {
    pub strings: Vec<StringDraft>,
    /// The geometry engine's document (ADR 30).
    pub document: String,
}

impl Draft {
    /// The strings with an empty scene.
    #[must_use]
    pub fn new(strings: Vec<StringDraft>) -> Self {
        Self {
            strings,
            document: empty_document(),
        }
    }
}

/// Stores a version, issuing ids to new strings, in place of the one applying from the same
/// instant; refuses an unknown string or module type. An empty scene keeps the one in force. A version equal to the one in force then is
/// not stored: that one returns, with `false`.
fn insert_version(
    db: &Connection,
    applies_from: SystemTime,
    draft: Draft,
    changed: SystemTime,
) -> rusqlite::Result<Result<(Version, bool), Refusal>> {
    let Draft {
        strings: drafts,
        document,
    } = draft;
    let tx = db.unchecked_transaction()?;
    let strings = match issue(&tx, drafts)? {
        Ok(strings) => strings,
        Err(refusal) => return Ok(Err(refusal)),
    };
    // Strings by form with no scene keep the scene in force, the strings it was served included.
    let document = if document == empty_document() {
        let versions = read_versions(&tx)?;
        let current = in_force(&versions, applies_from).and_then(|v| v.document.clone());
        current.unwrap_or(document)
    } else {
        document
    };
    let version = Version {
        applies_from: time(seconds(applies_from)),
        strings,
        types: document::types(Some(&document)),
        document: Some(document),
    };
    let stored = store(&tx, version, changed)?;
    tx.commit()?;
    Ok(Ok(stored))
}

/// The drafts as strings, new ones with fresh ids; refuses an unknown string or module type.
fn issue(
    db: &Connection,
    drafts: Vec<StringDraft>,
) -> rusqlite::Result<Result<Vec<PvString>, Refusal>> {
    let mut strings: Vec<PvString> = Vec::with_capacity(drafts.len());
    for draft in drafts {
        let id = match string_id(db, draft.id, &strings)? {
            Ok(id) => id,
            Err(refusal) => return Ok(Err(refusal)),
        };
        let module = db
            .query_row(
                "SELECT 1 FROM module_type WHERE id = ?1",
                [draft.wiring.module_type],
                |_| Ok(()),
            )
            .optional()?;
        if module.is_none() {
            return Ok(Err(Refusal::ModuleType));
        }
        strings.push(PvString {
            id,
            wiring: draft.wiring,
        });
    }
    Ok(Ok(strings))
}

/// The document as the native engine saves it again, so what is stored is what an engine wrote:
/// refused where the engine does not read it (ADR 30, *Start fresh*), or while a module needs a
/// new place (ADR 31).
fn engine_saved(document: &str) -> Result<String, Refusal> {
    let mut engine = sunreye_scene::Engine::default();
    engine.load(document).map_err(|_| Refusal::Document)?;
    if !engine.unplaced().map_err(|_| Refusal::Document)?.is_empty() {
        return Err(Refusal::ModulePlace);
    }
    engine.save().map_err(|_| Refusal::Document)
}

/// A kept string's id, once per version, or a fresh one.
fn string_id(
    db: &Connection,
    kept: Option<u32>,
    strings: &[PvString],
) -> rusqlite::Result<Result<u32, Refusal>> {
    let Some(id) = kept else {
        db.execute("INSERT INTO pv_string DEFAULT VALUES", [])?;
        return Ok(Ok(u32::try_from(db.last_insert_rowid()).unwrap_or(u32::MAX)));
    };
    if strings.iter().any(|s| s.id == id) {
        return Ok(Err(Refusal::String));
    }
    let known = db
        .query_row("SELECT 1 FROM pv_string WHERE id = ?1", [id], |_| Ok(()))
        .optional()?;
    Ok(known.map(|()| id).ok_or(Refusal::String))
}

impl Layouts {
    /// Stores a version of strings by form applying from `applies_from`, as a plant stored them
    /// before the editor, in place of one from the same instant, unless it equals the version in
    /// force then; new strings get fresh ids. Its document need not hold them (ADR 34).
    ///
    /// # Errors
    /// A string names an unknown inverter, MPPT input, string id or module type, a value is out
    /// of range, the engine does not read the document, or the file cannot be written.
    pub async fn change(
        &self,
        applies_from: SystemTime,
        draft: Draft,
        changed: SystemTime,
    ) -> Result<Version, Refused> {
        let Draft { strings, document } = draft;
        let document = engine_saved(&document)?;
        let types = document::types(Some(&document));
        for (at, draft) in strings.iter().enumerate() {
            self.check(at, &draft.wiring, &types)?;
        }
        let draft = Draft { strings, document };
        let stored = self
            .database
            .run(move |db| insert_version(db, applies_from, draft, changed))
            .await
            .map_err(internal)??;
        Ok(self.stored(stored))
    }

    /// Refuses the wiring of the string at position `at`, its inputs read from its inverter's
    /// type in `types` or else its profile.
    fn check(&self, at: usize, wiring: &Wiring, types: &Types) -> Result<(), Refusal> {
        let device = DeviceId(wiring.device);
        if self.inverters.profile(device).is_none() {
            return Err(Refusal::Device);
        }
        // Without declared inputs (ADR 5) any input is taken and nothing is capped.
        let inputs = self
            .inverters
            .limits(device, Some(types))
            .map_or(usize::MAX, |l| l.inputs.len());
        let input = usize::try_from(wiring.input).unwrap_or(usize::MAX);
        if input == 0 || input > inputs {
            return Err(Refusal::Input);
        }
        let ranges = [
            ("modules", wiring.modules > 0),
            ("optimized", wiring.optimized <= wiring.modules),
            ("tilt", (0.0..=90.0).contains(&wiring.tilt)),
            ("azimuth", (-180.0..=180.0).contains(&wiring.azimuth)),
            ("loss", (0.0..100.0).contains(&wiring.loss)),
        ];
        match ranges.into_iter().find(|(_, within)| !within) {
            Some((field, _)) => Err(Refusal::Value {
                string: Some(at),
                field,
            }),
            None => Ok(()),
        }
    }
}
