//! Engine handles (ADR 30): each owns one scene for the session, named by a number.
//!
//! A reply is a frame: the header's length as a little-endian `u32`, the header as JSON, then the
//! meshes' bytes. The header is `{"ok": …}`, `{"refused": {"code", "ids"}}` for a refusal the
//! person may meet, or `{"error": "…"}` for a call the host got wrong. A mesh in it names its
//! positions (`f32`) and indices (`u32`) as a byte offset into the bytes and a count, its tint
//! where it has one, and an item's its finishes, each with how many indices it takes.

use std::cell::RefCell;
use std::hash::{DefaultHasher, Hasher};
use std::rc::Rc;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sunreye_pv::{Horizon, Location, Weather, sun_position};
use sunreye_scene::{
    Answer, Engine, Fitting, Id, Landing, Lifetime, Limits, MapRun, Maps, Neighbour, Operation,
    Ray, Reach, Reading, Refusal, YearPart, YearRun,
};

thread_local! {
    /// Handle `n` is engine `n - 1`: 0 names none, and no engine is closed before the session is.
    static ENGINES: RefCell<Vec<Engine>> = const { RefCell::new(Vec::new()) };
}

/// A handle to a new engine with an empty scene; 0 if there is none to give.
pub fn open() -> u32 {
    ENGINES.with(|engines| {
        engines.try_borrow_mut().map_or(0, |mut engines| {
            engines.push(Engine::default());
            u32::try_from(engines.len()).unwrap_or(0)
        })
    })
}

pub fn load(handle: u32, document: &[u8]) -> Vec<u8> {
    with(handle, |engine| match std::str::from_utf8(document) {
        Ok(document) => changed(engine.load(document)),
        Err(error) => failed(&error),
    })
}

pub fn save(handle: u32) -> Vec<u8> {
    with(handle, |engine| match engine.save() {
        Ok(document) => frame(&json!({ "ok": document }), &[]),
        Err(refusal) => refused(&refusal),
    })
}

/// The occlusion bake's key (ADR 35) of the scene and the neighbours handed.
pub fn bake_key(handle: u32) -> Vec<u8> {
    with(handle, |engine| match engine.bake_key() {
        Ok(key) => frame(&json!({ "ok": key }), &[]),
        Err(refusal) => refused(&refusal),
    })
}

/// The modules and rack fields that need a new place, which a Save is refused while any does.
pub fn unplaced(handle: u32) -> Vec<u8> {
    with(handle, |engine| told(engine.unplaced()))
}

pub fn apply(handle: u32, operation: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Operation>(operation) {
        Ok(operation) => changed(engine.apply(&operation)),
        Err(reply) => reply,
    })
}

pub fn begin(handle: u32, operation: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Operation>(operation) {
        Ok(operation) => changed(engine.begin(&operation)),
        Err(reply) => reply,
    })
}

pub fn preview(handle: u32, operation: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Operation>(operation) {
        Ok(operation) => changed(engine.preview(&operation)),
        Err(reply) => reply,
    })
}

pub fn commit(handle: u32) -> Vec<u8> {
    with(handle, |engine| changed(engine.commit()))
}

pub fn cancel(handle: u32) -> Vec<u8> {
    with(handle, |engine| changed(engine.cancel()))
}

pub fn undo(handle: u32) -> Vec<u8> {
    with(handle, |engine| changed(engine.undo()))
}

pub fn redo(handle: u32) -> Vec<u8> {
    with(handle, |engine| changed(engine.redo()))
}

pub fn read(handle: u32, ids: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Vec<Id>>(ids) {
        Ok(ids) => match engine.read(&ids) {
            Ok(reading) => {
                let (fields, bytes) = drawn(&reading);
                frame(&json!({ "ok": fields }), &bytes)
            }
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// The smallest rectangle around the points of the ids given.
pub fn rectangle(handle: u32, ids: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Vec<Id>>(ids) {
        Ok(ids) => match engine.rectangle(&ids) {
            Ok(rectangle) => frame(&json!({ "ok": rectangle }), &[]),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// The roof of a face no module may lie on, as triangles.
pub fn kept_free(handle: u32, face: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Id>(face) {
        Ok(face) => match engine.kept_free(face) {
            Ok(triangles) => frame(&json!({ "ok": triangles }), &[]),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// Where a tap in Lay row would lay its module, and why it would not fit.
pub fn landing(handle: u32, landing: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Landing>(landing) {
        Ok(landing) => match engine.landing(&landing) {
            Ok(landed) => frame(&json!({ "ok": landed }), &[]),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// How many of the modules a Wire drag crossed fit what they would be wired into.
pub fn fit(handle: u32, fitting: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Fitting>(fitting) {
        Ok(fitting) => match engine.fit(&fitting) {
            Ok(fit) => frame(&json!({ "ok": fit }), &[]),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// Takes the profile limits of the inverters without a type, by device id; never saved.
pub fn hand(handle: u32, limits: &[u8]) -> Vec<u8> {
    with(handle, |engine| {
        match parsed::<std::collections::BTreeMap<u32, Limits>>(limits) {
            Ok(limits) => {
                engine.hand(limits);
                frame(&json!({ "ok": null }), &[])
            }
            Err(reply) => reply,
        }
    })
}

/// How many MPPT inputs an inverter has, from its type or else its profile; `null` where
/// neither lists them.
pub fn inputs(handle: u32, device: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<u32>(device) {
        Ok(device) => frame(&json!({ "ok": engine.inputs(device) }), &[]),
        Err(reply) => reply,
    })
}

/// What a ray strikes first, or `null`; answered during a drag too.
pub fn pick(handle: u32, ray: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Ray>(ray) {
        Ok(ray) => told(engine.pick(&ray)),
        Err(reply) => reply,
    })
}

/// The points and edges within reach of a place; answered during a drag too.
pub fn nearby(handle: u32, reach: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Reach>(reach) {
        Ok(reach) => told(engine.nearby(&reach)),
        Err(reply) => reply,
    })
}

/// Where the plant's strings are over a limit its types or profiles give; answered during a drag
/// too.
pub fn check(handle: u32) -> Vec<u8> {
    with(handle, |engine| {
        frame(&json!({ "ok": engine.check() }), &[])
    })
}

/// Where and when the plant's electrical results are asked for: the weather at one instant, in
/// `pv`'s own units, or `clear` for the time slider's clear sky in its place (ADR 35), and the
/// place the plant stands, which a scene does not know (ADR 34).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Instant {
    latitude: f64,
    longitude: f64,
    unix: i64,
    #[serde(default)]
    clear: bool,
    ghi: Option<f64>,
    dni: Option<f64>,
    dhi: Option<f64>,
    temperature: Option<f64>,
    #[serde(default)]
    wind: Option<f64>,
    /// The far horizon as `[azimuth, elevation]` pairs, one per degree from −180 (ADR 17).
    #[serde(default)]
    horizon: Option<Vec<[f64; 2]>>,
}

/// The plant's electrical results at one instant (ADR 37): the scene compiled into `pv`'s plant,
/// its plan run under the weather and horizon given, its shade read off the table the engine
/// keeps. It edits nothing; answered during a drag too. A horizon of another shape is the host's
/// error.
pub fn results(handle: u32, instant: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Instant>(instant) {
        Ok(at) => {
            let horizon = match at.horizon.as_deref().map(Horizon::new).transpose() {
                Ok(horizon) => horizon,
                Err(refused) => return failed(&refused),
            };
            let place = Location {
                latitude: at.latitude,
                longitude: at.longitude,
            };
            let results = match (at.clear, at.ghi, at.dni, at.dhi, at.temperature) {
                (true, None, None, None, None) if at.wind.is_none() => {
                    engine.clear_results(place, at.unix, horizon.as_ref())
                }
                (false, Some(ghi), Some(dni), Some(dhi), Some(temperature)) => {
                    let weather = Weather {
                        unix: at.unix,
                        ghi,
                        dni,
                        dhi,
                        temperature,
                        wind: at.wind,
                    };
                    engine.results(place, &weather, horizon.as_ref())
                }
                _ => return failed(&"an instant takes ghi, dni, dhi and temperature, or clear"),
            };

            frame(&json!({ "ok": results }), &[])
        }
        Err(reply) => reply,
    })
}

/// When and where the sun is asked for (ADR 35, #1003).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct SunAsked {
    latitude: f64,
    longitude: f64,
    unix: i64,
}

/// Where the sun stands at an instant over a place, as `pv` reckons it for the shading table: its
/// zenith, and its azimuth from south, west positive, in degrees. The time slider moves the
/// studio's sun by it, so the drawn shadows are the ones the plant is run under. It reads no
/// scene; engine `handle` must be open.
pub fn sun(handle: u32, asked: &[u8]) -> Vec<u8> {
    with(handle, |_| match parsed::<SunAsked>(asked) {
        Ok(at) => {
            let place = Location {
                latitude: at.latitude,
                longitude: at.longitude,
            };
            let sun = sun_position(at.unix, place);

            frame(
                &json!({ "ok": { "zenith": sun.zenith, "azimuth": sun.azimuth } }),
                &[],
            )
        }
        Err(reply) => reply,
    })
}

/// The plant's year's run (ADR 37): a year's results under the scene's ids, or the refusal that
/// names what the run is given that the scene lacks or that is no number. It edits nothing;
/// answered during a drag too.
pub fn year(handle: u32, run: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<YearRun>(run) {
        Ok(run) => told(engine.year(&run)),
        Err(reply) => reply,
    })
}

thread_local! {
    /// The last year's run parsed, under the hash of its text: a Worker sends the same run with
    /// each of its months (#999), and its weather is most of a megabyte.
    static RUN: RefCell<Option<(u64, Rc<YearRun>)>> = const { RefCell::new(None) };
}

/// `text` parsed as a year's run, or the one parsed last from the same text.
fn cached(text: &[u8]) -> Result<Rc<YearRun>, Vec<u8>> {
    let mut hasher = DefaultHasher::new();
    hasher.write(text);
    let hash = hasher.finish();
    let kept = RUN.with(|run| {
        run.borrow()
            .as_ref()
            .filter(|(kept, _)| *kept == hash)
            .map(|(_, run)| Rc::clone(run))
    });
    if let Some(run) = kept {
        return Ok(run);
    }
    let run = Rc::new(parsed::<YearRun>(text)?);
    RUN.with(|kept| *kept.borrow_mut() = Some((hash, Rc::clone(&run))));
    Ok(run)
}

/// The plant's year's run over some of its UTC months (ADR 37, #999): the input is how many
/// months, each month (0 for January), then the run's text. The header names the months; the
/// part follows it as text, which the host hands to `year_merge` unread.
pub fn year_part(handle: u32, input: &[u8]) -> Vec<u8> {
    let Some((&count, rest)) = input.split_first() else {
        return failed(&"a year's part names no months");
    };
    let Some((months, run)) = rest.split_at_checked(usize::from(count)) else {
        return failed(&"a year's part lacks its months");
    };
    let run = match cached(run) {
        Ok(run) => run,
        Err(reply) => return reply,
    };
    with(handle, |engine| match engine.year_part(&run, months) {
        Ok(part) => match serde_json::to_vec(&part) {
            Ok(text) => frame(&json!({ "ok": { "months": months } }), &text),
            Err(error) => failed(&error),
        },
        Err(refusal) => refused(&refusal),
    })
}

/// Which share of the shading table to trace, of how many, and the most cells to trace for it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Tracing {
    share: usize,
    shares: usize,
    #[serde(default)]
    at_most: Option<usize>,
}

/// One share of the scene's shading table (ADR 37, #1009): the header says whether what shading
/// reads changed since the table the engine keeps and how many cells the share traced, and the
/// share's bytes follow it. `null` once it traced more than `atMost` cells; a share that is none
/// of `shares` is refused.
pub fn trace_part(handle: u32, tracing: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Tracing>(tracing) {
        Ok(Tracing {
            share,
            shares,
            at_most,
        }) => match engine.trace_part(share, shares, at_most.unwrap_or(usize::MAX)) {
            Ok(Some(part)) => frame(
                &json!({ "ok": { "traced": part.traced, "cells": part.cells } }),
                &part.table,
            ),
            Ok(None) => frame(&json!({ "ok": null }), &[]),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// The shading table and each unit's year the engine keeps (ADR 37, #999), as the browser stores
/// them between sessions: the table's bytes, then the years', the header naming the table's
/// length. Empty before a run.
pub fn kept(handle: u32, _input: &[u8]) -> Vec<u8> {
    with(handle, |engine| {
        let (table, years) = (engine.kept_table(), engine.kept_years());
        frame(
            &json!({ "ok": { "table": table.len() } }),
            &[table, years].concat(),
        )
    })
}

/// Hands the engine a table and years `kept` gave on the same scene: the table's length as a
/// little-endian `u32`, its bytes, then the years'. Answers whether it took both.
pub fn keep(handle: u32, input: &[u8]) -> Vec<u8> {
    let Some((length, rest)) = input.split_first_chunk::<4>() else {
        return failed(&"kept layers lack the table's length");
    };
    let Some((table, years)) = usize::try_from(u32::from_le_bytes(*length))
        .ok()
        .and_then(|length| rest.split_at_checked(length))
    else {
        return failed(&"kept layers are shorter than their table");
    };
    with(handle, |engine| {
        frame(&json!({ "ok": engine.keep(table, years) }), &[])
    })
}

/// What `year_merge` reads: the parts' texts as the engines wrote them, and the warranty.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Merging {
    parts: Vec<YearPart>,
    warranty: Option<Lifetime>,
}

/// The year the parts make together (ADR 37, #999): the same to the bit as a year's run over all
/// their months, under the scene's ids, or `invalid_number` without a part.
pub fn year_merge(handle: u32, merging: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Merging>(merging) {
        Ok(Merging { parts, warranty }) => told(engine.merge_years(&parts, warranty)),
        Err(reply) => reply,
    })
}

/// Every roof face's irradiance map (ADR 37), or the refusal of weather or a horizon of another
/// shape. A map's values follow the header as `f32`, NaN off the face, named by a byte offset and
/// a count as a mesh's positions are. It edits nothing; answered during a drag too.
pub fn maps(handle: u32, run: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<MapRun>(run) {
        Ok(run) => match engine.maps(&run) {
            Ok(maps) => {
                let (faces, bytes) = mapped(&maps);
                frame(&json!({ "ok": { "faces": faces } }), &bytes)
            }
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// Each face's map as the header names it, and their values' bytes one after the other.
fn mapped(maps: &Maps) -> (Vec<Value>, Vec<u8>) {
    let mut bytes = Vec::new();
    let faces = maps
        .faces
        .iter()
        .map(|map| {
            let values = [bytes.len(), map.values.len()];

            #[expect(
                clippy::cast_possible_truncation,
                reason = "kWh/m² a year as the views draw them: f32 holds them to 1e-7"
            )]
            bytes.extend(map.values.iter().flat_map(|&v| (v as f32).to_le_bytes()));

            json!({
                "id": map.id, "origin": map.origin, "across": map.across, "up": map.up,
                "spacing": map.spacing, "columns": map.columns, "rows": map.rows,
                "values": values,
            })
        })
        .collect();

    (faces, bytes)
}

/// What the scene closes of the sky seen from the module or roof face `id` (ADR 37, #1002): the
/// header names the id and the grid, and the shade, a byte a node, follows it. It edits nothing;
/// answered during a drag too.
pub fn silhouette(handle: u32, id: &[u8]) -> Vec<u8> {
    with(handle, |engine| match parsed::<Id>(id) {
        Ok(id) => match engine.silhouette(id) {
            Ok(seen) => frame(
                &json!({ "ok": { "id": seen.id, "columns": seen.columns, "rows": seen.rows } }),
                &seen.shade,
            ),
            Err(refusal) => refused(&refusal),
        },
        Err(reply) => reply,
    })
}

/// Takes the buildings around the plant (ADR 33), in place of those handed before; never saved.
pub fn surround(handle: u32, neighbours: &[u8]) -> Vec<u8> {
    with(handle, |engine| {
        match parsed::<Vec<Neighbour>>(neighbours) {
            Ok(neighbours) => {
                engine.surround(neighbours);
                frame(&json!({ "ok": null }), &[])
            }
            Err(reply) => reply,
        }
    })
}

/// `results` as the host reads them, in the plant's orders.
/// Every element of the scene; answered during a drag too.
pub fn elements(handle: u32) -> Vec<u8> {
    with(handle, |engine| {
        frame(&json!({ "ok": engine.elements() }), &[])
    })
}

/// Every flow line of the scene (#984); answered during a drag too.
pub fn lines(handle: u32) -> Vec<u8> {
    with(handle, |engine| {
        frame(&json!({ "ok": engine.lines() }), &[])
    })
}

fn with(handle: u32, call: impl FnOnce(&mut Engine) -> Vec<u8>) -> Vec<u8> {
    ENGINES.with(|engines| {
        let Ok(mut engines) = engines.try_borrow_mut() else {
            return failed(&"engine in use");
        };
        let engine = usize::try_from(handle)
            .ok()
            .and_then(|handle| handle.checked_sub(1))
            .and_then(|index| engines.get_mut(index));

        engine.map_or_else(|| failed(&"no such engine"), call)
    })
}

fn parsed<T: DeserializeOwned>(input: &[u8]) -> Result<T, Vec<u8>> {
    serde_json::from_slice(input).map_err(|error| failed(&error))
}

fn changed(answer: Result<Answer, Refusal>) -> Vec<u8> {
    match answer {
        Ok(answer) => {
            let (mut fields, bytes) = drawn(&answer.changed);

            if let Some(fields) = fields.as_object_mut() {
                fields.insert("created".into(), json!(answer.created));
                fields.insert("deleted".into(), json!(answer.deleted));
                fields.insert("warnings".into(), json!(answer.warnings));
                fields.insert("lines".into(), json!(answer.lines));
            }

            frame(&json!({ "ok": fields }), &bytes)
        }
        Err(refusal) => refused(&refusal),
    }
}

/// A reading's header fields, and its meshes' bytes one after the other.
fn drawn(reading: &Reading) -> (Value, Vec<u8>) {
    let mut bytes = Vec::new();
    let meshes: Vec<Value> = reading
        .meshes
        .iter()
        .map(|(id, mesh)| {
            let positions = [bytes.len(), mesh.positions.len()];

            bytes.extend(mesh.positions.iter().flat_map(|at| at.to_le_bytes()));

            let indices = [bytes.len(), mesh.indices.len()];

            bytes.extend(mesh.indices.iter().flat_map(|corner| corner.to_le_bytes()));

            let mut sent = json!({ "id": id, "positions": positions, "indices": indices });

            if let Some(fields) = sent.as_object_mut() {
                if let Some(tint) = &mesh.tint {
                    fields.insert("tint".into(), json!(tint));
                }

                if !mesh.finishes.is_empty() {
                    fields.insert("finishes".into(), json!(mesh.finishes));
                }
            }

            sent
        })
        .collect();
    let derived: Vec<Value> = reading
        .derived
        .iter()
        .map(|(id, value)| {
            let mut value = json!(value);

            if let Some(fields) = value.as_object_mut() {
                fields.insert("id".into(), json!(id));
            }

            value
        })
        .collect();

    (json!({ "meshes": meshes, "derived": derived }), bytes)
}

/// A reply without meshes.
fn told(answer: Result<impl Serialize, Refusal>) -> Vec<u8> {
    match answer {
        Ok(told) => frame(&json!({ "ok": told }), &[]),
        Err(refusal) => refused(&refusal),
    }
}

fn refused(refusal: &Refusal) -> Vec<u8> {
    frame(&json!({ "refused": refusal }), &[])
}

fn failed(error: &dyn std::fmt::Display) -> Vec<u8> {
    frame(&json!({ "error": error.to_string() }), &[])
}

fn frame(header: &Value, bytes: &[u8]) -> Vec<u8> {
    let header = header.to_string().into_bytes();
    // A header past 4 GiB cannot be: WASM's memory ends there.
    let len = u32::try_from(header.len()).unwrap_or(u32::MAX);

    [&len.to_le_bytes(), header.as_slice(), bytes].concat()
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    /// A reply's header.
    fn header(reply: &[u8]) -> Value {
        let len = reply
            .get(..4)
            .and_then(|len| <[u8; 4]>::try_from(len).ok())
            .map_or(0, u32::from_le_bytes);
        let end = 4 + usize::try_from(len).unwrap_or(0);

        serde_json::from_slice(reply.get(4..end).unwrap_or_default()).unwrap_or(Value::Null)
    }

    /// The bytes after a reply's header.
    fn payload(reply: &[u8]) -> &[u8] {
        let len = reply
            .get(..4)
            .and_then(|len| <[u8; 4]>::try_from(len).ok())
            .map_or(0, u32::from_le_bytes);

        reply
            .get(4 + usize::try_from(len).unwrap_or(0)..)
            .unwrap_or_default()
    }

    /// The maps through the handle (#997): each face's header and its values as `f32` after
    /// it, as the engine answers them, NaN off the face.
    #[test]
    fn maps_through_the_handle_carry_each_faces_values_as_f32_after_the_header() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../../packages/pv-wasm/fixtures/year.json"))
                .unwrap();
        let engine = super::open();

        for step in fixture["steps"].as_array().unwrap() {
            super::apply(engine, step.to_string().as_bytes());
        }
        let mut run = fixture["run"].clone();
        for given in ["cables", "soiling", "warranty"] {
            run.as_object_mut().unwrap().remove(given);
        }

        let reply = super::maps(engine, run.to_string().as_bytes());

        let faces = header(&reply)["ok"]["faces"].as_array().unwrap().clone();
        let expected = super::ENGINES.with(|engines| {
            let engines = engines.borrow();
            let at = usize::try_from(engine - 1).unwrap();
            engines[at]
                .maps(&serde_json::from_value(run.clone()).unwrap())
                .unwrap()
        });
        assert_eq!(faces.len(), expected.faces.len());
        let bytes = payload(&reply);
        for (face, map) in faces.iter().zip(&expected.faces) {
            assert_eq!(face["id"], serde_json::json!(map.id));
            assert_eq!(face["columns"], map.columns);
            let [offset, count] =
                [0, 1].map(|k| usize::try_from(face["values"][k].as_u64().unwrap()).unwrap());
            assert_eq!(count, map.values.len());
            let sent = bytes[offset..offset + 4 * count]
                .as_chunks::<4>()
                .0
                .iter()
                .map(|&value| f32::from_le_bytes(value));
            for (sent, value) in sent.zip(&map.values) {
                #[expect(clippy::cast_possible_truncation, reason = "what the handle sends")]
                let narrowed = *value as f32;
                assert_eq!(sent.to_bits(), narrowed.to_bits());
            }
        }
        // Some samples lie on the faces.
        assert!(
            expected
                .faces
                .iter()
                .any(|map| map.values.iter().any(|v| v.is_finite()))
        );
    }

    /// A year through the handle in two parts, each run by an engine of its own as a Worker's,
    /// their texts merged unread: the same bytes as the year in one call (#999).
    #[test]
    fn the_kept_layers_through_the_handle_spare_a_fresh_engine_the_run() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../../packages/pv-wasm/fixtures/year.json"))
                .unwrap();
        let opened = || {
            let engine = super::open();
            for step in fixture["steps"].as_array().unwrap() {
                super::apply(engine, step.to_string().as_bytes());
            }
            engine
        };
        let run = fixture["run"].to_string();
        let first = opened();
        let whole = super::year(first, run.as_bytes());
        let kept = super::kept(first, &[]);
        let length = u32::try_from(header(&kept)["ok"]["table"].as_u64().unwrap()).unwrap();
        let second = opened();

        let taken = super::keep(
            second,
            &[&length.to_le_bytes()[..], payload(&kept)].concat(),
        );

        assert_eq!(header(&taken)["ok"], Value::Bool(true));
        let again = super::year(second, run.as_bytes());
        assert_eq!(header(&again)["ok"]["traced"], Value::Bool(false));
        let answer = |reply: &[u8]| {
            let mut answer = header(reply);
            answer["ok"]["traced"] = Value::Null;
            answer
        };
        assert_eq!(answer(&again), answer(&whole));
        assert!(header(&super::keep(second, &[9]))["error"].is_string());
    }

    #[test]
    fn a_years_parts_through_the_handle_merge_to_the_bytes_of_the_year() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../../packages/pv-wasm/fixtures/year.json"))
                .unwrap();
        let opened = || {
            let engine = super::open();
            for step in fixture["steps"].as_array().unwrap() {
                super::apply(engine, step.to_string().as_bytes());
            }
            engine
        };
        let run = fixture["run"].to_string();
        let whole = super::year(opened(), run.as_bytes());
        let part = |months: &[u8]| {
            let input = [
                &[u8::try_from(months.len()).unwrap()],
                months,
                run.as_bytes(),
            ]
            .concat();
            let reply = super::year_part(opened(), &input);
            String::from_utf8(payload(&reply).to_vec()).unwrap()
        };
        let parts = [part(&[0, 1, 2, 3, 4, 5]), part(&[6, 7, 8, 9, 10, 11])];
        let merging = format!(
            r#"{{"parts":[{}],"warranty":{}}}"#,
            parts.join(","),
            fixture["run"]["warranty"]
        );

        let merged = super::year_merge(opened(), merging.as_bytes());

        assert!(header(&whole)["ok"].is_object(), "{}", header(&whole));
        assert_eq!(merged, whole);
    }

    /// How far a number of a build's answer may stand from the fixture's, of it: an optimised
    /// build pairs a `sin` with its `cos` into one `sincos`, which glibc answers an ulp from the
    /// two apart, and the fit and the solves magnify that to some 5e-9 (`year.test.ts` holds
    /// WASM, with its own libm, to the same).
    const LIBM: f64 = 1e-8;
    /// Or a microwatt-hour: a module's small loss is a difference of large energies (#996).
    const FLOOR: f64 = 1e-6;

    /// `found` against `wanted`: the same JSON but for its numbers, each within `LIBM` of it or
    /// `FLOOR`.
    fn assert_near(found: &Value, wanted: &Value, at: &str) {
        match (found, wanted) {
            (Value::Number(found), Value::Number(wanted)) => {
                let (found, wanted) = (found.as_f64().unwrap(), wanted.as_f64().unwrap());
                assert!(
                    (found - wanted).abs() <= LIBM.mul_add(wanted.abs(), FLOOR),
                    "{at}: {found} against {wanted}"
                );
            }
            (Value::Array(found), Value::Array(wanted)) => {
                assert_eq!(found.len(), wanted.len(), "{at}");
                for (k, (found, wanted)) in found.iter().zip(wanted).enumerate() {
                    assert_near(found, wanted, &format!("{at}/{k}"));
                }
            }
            (Value::Object(found), Value::Object(wanted)) => {
                assert_eq!(
                    found.keys().collect::<Vec<_>>(),
                    wanted.keys().collect::<Vec<_>>(),
                    "{at}"
                );
                for (key, found) in found {
                    assert_near(found, &wanted[key], &format!("{at}/{key}"));
                }
            }
            _ => assert_eq!(found, wanted, "{at}"),
        }
    }

    /// The smoke test's native half (#994): the house built by the fixture's steps answers its
    /// year's run as the fixture has it, which `year.test.ts` holds the WASM build to. To the bit
    /// in a build without optimisation, which the fixture was written by; within `LIBM` in one
    /// with.
    #[test]
    fn a_years_run_through_the_handle_answers_natively_as_the_fixture_has_it() {
        let fixture: Value =
            serde_json::from_str(include_str!("../../../packages/pv-wasm/fixtures/year.json"))
                .unwrap();
        let engine = super::open();

        for step in fixture["steps"].as_array().unwrap() {
            let reply = header(&super::apply(engine, step.to_string().as_bytes()));
            assert!(reply.get("ok").is_some(), "{step}: {reply}");
        }
        let reply = header(&super::year(engine, fixture["run"].to_string().as_bytes()));

        if cfg!(debug_assertions) {
            assert_eq!(reply["ok"], fixture["results"]);
        } else {
            assert_near(&reply["ok"], &fixture["results"], "");
        }
    }

    /// Writes what the native build answers into the fixture: run it after changing the answer,
    /// then format it.
    #[test]
    #[ignore = "writes the fixture"]
    fn write_the_fixture() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../packages/pv-wasm/fixtures/year.json"
        );
        let mut fixture: Value =
            serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
        let engine = super::open();

        for step in fixture["steps"].as_array().unwrap() {
            super::apply(engine, step.to_string().as_bytes());
        }
        let reply = header(&super::year(engine, fixture["run"].to_string().as_bytes()));
        fixture["results"] = reply["ok"].clone();

        std::fs::write(path, serde_json::to_string_pretty(&fixture).unwrap() + "\n").unwrap();
    }
}
