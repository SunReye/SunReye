//! Strings in the document (ADR 34): the core derives its string rows from the document on save
//! and maps the document's key and each scene string id to its own string id. Strings stored
//! before the editor are served in the document, mapped to their existing ids.

use axum::http::StatusCode;
use serde_json::{Value, json};
use sunreye_scene::Engine;

use super::layout::{send, string};
use super::{Core, get, json as body_of, with_cookie};

const FIRST: &str = "2026-11-01T00:00:00Z";
const SECOND: &str = "2026-11-02T00:00:00Z";
const THIRD: &str = "2026-11-03T00:00:00Z";

/// The owner's module as the editor adds it by value from the core's library.
fn module() -> Value {
    json!({
        "kind": "module", "name": "Owner 400", "pmax": 400.0, "vmp": 34.0, "imp": 11.76,
        "voc": 41.0, "isc": 12.5, "powerCoefficient": -0.35, "voltageCoefficient": -0.27,
        "currentCoefficient": 0.05, "width": 1.134, "height": 1.722, "bypassDiodes": 3,
    })
}

/// The owner's module as a string carries it (ADR 34).
fn datasheet() -> Value {
    let mut datasheet = module();

    datasheet.as_object_mut().unwrap().remove("kind");
    datasheet
}

/// An engine on an empty document of key `key`.
fn keyed(key: &str) -> Engine {
    let mut engine = Engine::default();
    let empty = json!({"version": 1, "nextId": 1, "key": key, "scene": {"buildings": []}});

    engine.load(&empty.to_string()).unwrap();
    engine
}

fn apply(engine: &mut Engine, call: &Value) -> u64 {
    let answer = engine
        .apply(&serde_json::from_value(call.clone()).unwrap())
        .unwrap();

    answer.created.first().map_or(0, |id| id.0)
}

/// Adds the owner's module type to `engine`; its scene id.
fn typed(engine: &mut Engine) -> u64 {
    apply(engine, &json!({"op": "addType", "type": module()}))
}

/// Adds a typed string of `count` modules on input `input` of device 1; its scene id.
fn typed_string(engine: &mut Engine, name: &str, module_type: u64, input: u32, count: u32) -> u64 {
    let id = apply(engine, &json!({"op": "addString", "name": name}));

    for (property, value) in [
        ("device", json!(1)),
        ("input", json!(input)),
        ("moduleType", json!(module_type)),
        ("count", json!(count)),
        ("tilt", json!(35.0)),
        ("azimuth", json!(0.0)),
        ("loss", json!(2.0)),
    ] {
        apply(
            engine,
            &json!({"op": "set", "ids": [id], "property": property, "value": value}),
        );
    }

    id
}

impl Core {
    async fn save(&self, set_cookie: &str, applies_from: &str, document: &str) -> Value {
        let body = json!({ "appliesFrom": applies_from, "document": document });
        let response = self
            .send(with_cookie(
                set_cookie,
                send("PUT", "/api/v1/layout", &body),
            ))
            .await;
        let status = response.status();
        let body = body_of(response).await;

        assert_eq!(status, StatusCode::OK, "{body}");
        body
    }

    async fn served(&self, set_cookie: &str, at: &str) -> Value {
        let response = self
            .send(with_cookie(
                set_cookie,
                get(&format!("/api/v1/layout?at={at}")),
            ))
            .await;
        let status = response.status();
        let body = body_of(response).await;

        assert_eq!(status, StatusCode::OK, "{body}");
        body
    }
}

/// The served document's strings, as its engine reads them.
fn strings_of(layout: &Value) -> Vec<Value> {
    let mut engine = Engine::default();

    engine.load(layout["document"].as_str().unwrap()).unwrap();
    engine
        .strings()
        .iter()
        .map(|string| json!(string))
        .collect()
}

#[tokio::test]
async fn a_documents_strings_are_the_cores_rows_and_saving_again_issues_no_new_id() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);
    let datasheet = datasheet();

    let south = typed_string(&mut engine, "Süd", module_type, 1, 16);

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;
    let id = saved["strings"][0]["id"].clone();

    assert_eq!(
        saved["strings"],
        json!([{
            "id": id, "name": "Süd", "datasheet": datasheet, "device": 1, "input": 1,
            "modules": 16, "optimized": 0, "tilt": 35.0, "azimuth": 0.0, "loss": 2.0,
        }])
    );

    let again = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;

    assert_eq!(again["strings"][0]["id"], id);

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [south], "property": "count", "value": 14}),
    );

    let later = core
        .save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;

    assert_eq!(later["strings"][0]["id"], id);
    assert_eq!(later["strings"][0]["modules"], json!(14));
}

#[tokio::test]
async fn a_string_deleted_in_the_document_ends_and_its_id_is_never_reused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.module_type(&set_cookie).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);
    let south = typed_string(&mut engine, "Süd", module_type, 1, 16);
    let first = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;

    apply(&mut engine, &json!({"op": "delete", "ids": [south]}));
    typed_string(&mut engine, "Nord", module_type, 1, 16);

    let second = core
        .save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;

    assert_eq!(second["strings"].as_array().unwrap().len(), 1);
    assert_eq!(second["strings"][0]["name"], "Nord");
    assert!(second["strings"][0]["id"].as_u64() > first["strings"][0]["id"].as_u64());
}

#[tokio::test]
async fn a_string_the_core_cannot_store_yet_has_no_row() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.module_type(&set_cookie).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);
    let string = typed_string(&mut engine, "Süd", module_type, 1, 16);

    apply(
        &mut engine,
        &json!({"op": "set", "ids": [string], "property": "input"}),
    );
    apply(&mut engine, &json!({"op": "addString", "name": "Neu"}));

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;

    assert_eq!(saved["strings"], json!([]));
}

/// A string carries its module type by value (ADR 34, amended 2026-11-30): a save leaves the
/// admin's library as it was, and the cold-voltage check reads the string's own datasheet.
#[tokio::test]
async fn a_module_type_the_library_lacks_stays_out_of_it_and_the_string_carries_it() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);

    // 18 × 41 V × 1.0945 = 807.741 V at −10 °C, over the Deye's 800 V.
    typed_string(&mut engine, "Süd", module_type, 1, 18);

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;
    let response = core
        .send(with_cookie(&set_cookie, get("/api/v1/module-types")))
        .await;
    let library = body_of(response).await;
    let datasheet = datasheet();

    assert_eq!(library["moduleTypes"], json!([]));
    assert_eq!(saved["strings"][0]["datasheet"], datasheet);
    assert_eq!(saved["strings"][0].get("moduleType"), None);
    assert_eq!(saved["warnings"][0]["string"], saved["strings"][0]["id"]);
}

#[tokio::test]
async fn a_layout_without_a_document_is_served_one_holding_its_strings_mapped_to_their_ids() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let stored = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[
                string(None, "south", &module, 1, 0.0),
                string(None, "east", &module, 2, -90.0),
            ],
        )
        .await;

    let served = core.served(&set_cookie, FIRST).await;
    let strings = strings_of(&served);

    assert_eq!(strings.len(), 2, "{served}");
    assert_eq!(strings[1]["name"], "east");
    assert_eq!(strings[1]["count"], json!(16));
    assert_eq!(strings[1]["azimuth"], json!(-90.0));
    assert_eq!(strings[1]["input"], json!(2));
    assert_eq!(strings[1]["moduleType"]["name"], "Owner 400");
    // Two reads before any save serve the same document.
    assert_eq!(
        core.served(&set_cookie, FIRST).await["document"],
        served["document"]
    );

    let saved = core
        .save(&set_cookie, SECOND, served["document"].as_str().unwrap())
        .await;

    assert_eq!(saved["strings"], stored["strings"]);
}

#[tokio::test]
async fn a_layout_whose_document_lacks_its_strings_is_served_them_beside_its_scene() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    core.put_layout(
        &set_cookie,
        FIRST,
        &[string(None, "south", &module, 1, 0.0)],
    )
    .await;
    let mut house = keyed("k");

    apply(
        &mut house,
        &json!({"op": "drawRectangle", "corners": [[0.0, 0.0], [4.0, -3.0]], "eaveHeight": 3.0}),
    );

    // The house saved before the editor held strings: the plant's string carries on.
    let drawn = core.save(&set_cookie, SECOND, &house.save().unwrap()).await;
    let served = core.served(&set_cookie, SECOND).await;
    let mut engine = Engine::default();

    engine.load(served["document"].as_str().unwrap()).unwrap();

    assert_eq!(drawn["strings"].as_array().unwrap().len(), 1, "{drawn}");
    // Written into, it takes a new key: an editor open on "k" goes on with its own ids.
    assert!(engine.key().is_some_and(|key| key != "k"));
    assert_eq!(engine.strings()[0].name, "south");
    assert!(
        engine
            .elements()
            .iter()
            .any(|element| element.kind == sunreye_scene::Kind::Building)
    );
}

/// A draft the browser mirrored before documents held strings has no key: saving it keeps the
/// plant's strings.
#[tokio::test]
async fn a_document_without_a_key_keeps_the_strings_in_force() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let stored = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;
    let stale = Engine::default().save().unwrap();

    let saved = core.save(&set_cookie, SECOND, &stale).await;
    let again = core
        .save(&set_cookie, THIRD, saved["document"].as_str().unwrap())
        .await;

    assert_eq!(saved["strings"], stored["strings"]);
    assert_eq!(again["strings"], stored["strings"]);
}

/// The core could map such strings under no key it would see again: each save would number them
/// anew.
#[tokio::test]
async fn a_document_holding_strings_without_a_key_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = Engine::default();
    apply(&mut engine, &json!({"op": "addString", "name": "Süd"}));
    let body = json!({ "appliesFrom": FIRST, "document": engine.save().unwrap() });

    let response = core
        .send(with_cookie(
            &set_cookie,
            send("PUT", "/api/v1/layout", &body),
        ))
        .await;

    assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body_of(response).await["code"], "layout.document");
}

#[tokio::test]
async fn the_documents_inverter_type_gives_the_devices_limits() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.module_type(&set_cookie).await;
    let inverter = super::layout_types::inverter_type();
    let mut engine = Engine::default();
    let typed_document = json!({
        "version": 1, "nextId": 1, "key": "k",
        "scene": {"buildings": [], "inverterTypes": {"1": inverter}},
    });

    engine.load(&typed_document.to_string()).unwrap();

    let module_type = typed(&mut engine);

    typed_string(&mut engine, "third", module_type, 3, 16);

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;

    assert_eq!(saved["inverterTypes"]["1"], inverter);
    // 16 × 41 V × (1 + 0.27 %/K × 35 K) at −10 °C: 718 V, above the type's 600 V.
    assert_eq!(
        saved["warnings"][0]["maxInputVoltage"],
        json!(600.0),
        "{saved}"
    );
}

/// The layout's answer carries the cold-voltage warning only (ADR 34): the engine's other checks
/// are the editor's, and a string with a typed count is judged as one of placed modules is.
#[tokio::test]
async fn the_answer_carries_the_cold_voltage_warning_only_for_strings_with_a_typed_count_too() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.module_type(&set_cookie).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);

    // 18 × 41 V × 1.0945 = 807.741 V at −10 °C, over the Deye's 800 V; the rest are over other
    // limits the editor tells (a short string under the window, two in parallel of unequal
    // length, one on no input), which the answer does not carry.
    let long = typed_string(&mut engine, "long", module_type, 1, 18);
    typed_string(&mut engine, "short", module_type, 2, 3);
    typed_string(&mut engine, "paired", module_type, 2, 4);

    apply(
        &mut engine,
        &json!({"op": "addString", "name": "on no input"}),
    );

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;
    let warnings = saved["warnings"].as_array().unwrap();
    let rows = saved["strings"].as_array().unwrap();

    assert_eq!(warnings.len(), 1, "{saved}");
    assert_eq!(warnings[0]["string"], rows[0]["id"], "{long}");
    assert!((warnings[0]["openCircuitVoltage"].as_f64().unwrap() - 807.741).abs() < 1e-6);
    assert_eq!(warnings[0]["maxInputVoltage"], json!(800.0));
    assert_eq!(
        warnings[0].as_object().unwrap().keys().collect::<Vec<_>>(),
        ["maxInputVoltage", "openCircuitVoltage", "string"]
    );
}

/// The editor keeps its own document after Save (ADR 34): a string stored before the editor
/// that its document never held carries on through each save, and a string the editor adds
/// after takes no id of it.
#[tokio::test]
async fn the_editors_own_document_saved_again_keeps_the_strings_it_never_held() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let stored = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);

    core.save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;
    typed_string(&mut engine, "Nord", module_type, 2, 10);

    let again = core.save(&set_cookie, THIRD, &engine.save().unwrap()).await;
    let strings = again["strings"].as_array().unwrap();
    let south = &stored["strings"][0];

    assert_eq!(strings.len(), 2, "{again}");
    assert!(strings.contains(south), "{again}");
    assert!(
        strings
            .iter()
            .any(|s| s["name"] == "Nord" && s["id"] != south["id"])
    );
}

/// A string without placed modules keeps the optimized count it was stored with through the
/// editor's save, reckoned with ADR 17's optimizer: it names no type (ADR 34).
#[tokio::test]
async fn a_strings_optimized_count_carries_through_a_save_of_its_served_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let mut optimized = string(None, "south", &module, 1, 0.0);

    optimized["optimized"] = json!(4);
    core.put_layout(&set_cookie, FIRST, &[optimized]).await;

    let served = core.served(&set_cookie, FIRST).await;
    let saved = core
        .save(&set_cookie, SECOND, served["document"].as_str().unwrap())
        .await;

    assert_eq!(saved["strings"][0]["optimized"], json!(4), "{saved}");
    assert_eq!(saved["strings"][0]["optimizerType"], Value::Null, "{saved}");
}

/// A read between two saves of an open editor writes the strings it never held into the stored
/// document; the editor's own copy keeps its key and counter, so that read must issue no scene
/// id under its key (ADR 34).
#[tokio::test]
async fn a_read_between_two_saves_of_an_open_editor_takes_no_string_from_it() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let stored = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);

    core.save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;

    let served = core.served(&set_cookie, SECOND).await;

    assert_eq!(strings_of(&served).len(), 1, "{served}");
    assert_eq!(
        core.served(&set_cookie, SECOND).await["document"],
        served["document"]
    );

    typed_string(&mut engine, "Nord", module_type, 2, 10);

    let again = core.save(&set_cookie, THIRD, &engine.save().unwrap()).await;
    let strings = again["strings"].as_array().unwrap();
    let south = &stored["strings"][0];

    assert_eq!(strings.len(), 2, "{again}");
    assert!(strings.contains(south), "{again}");
    assert!(
        strings
            .iter()
            .any(|s| s["name"] == "Nord" && s["id"] != south["id"])
    );
}

/// Lays a row of three modules on a Satteldach's south face, which falls at 45°, and wires
/// them into the one string `engine` holds.
fn wire_on_a_roof(engine: &mut Engine) {
    let listed = |engine: &Engine, kind| {
        let elements = engine.elements();

        elements
            .iter()
            .filter(|element| element.kind == kind)
            .map(|element| element.id.0)
            .collect::<Vec<u64>>()
    };
    let string = listed(engine, sunreye_scene::Kind::PvString)[0];

    apply(
        engine,
        &json!({
            "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8,
            "eaveHeight": 3, "top": 7
        }),
    );

    // The south face is the roof's first.
    let face = listed(engine, sunreye_scene::Kind::Face)[0];

    apply(
        engine,
        &json!({"op": "layRow", "face": face, "start": [2, 6.5], "end": [4.4, 6.5]}),
    );

    let modules = listed(engine, sunreye_scene::Kind::Module);

    apply(
        engine,
        &json!({"op": "wire", "ids": modules, "into": string}),
    );
}

#[tokio::test]
async fn a_string_stored_before_the_editor_wired_through_placed_modules_keeps_its_id_and_input() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let stored = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 2, 90.0)],
        )
        .await;
    // The string is written in, typed: 16 modules at 35° facing west.
    let served = core.served(&set_cookie, FIRST).await;
    let mut engine = Engine::default();

    engine.load(served["document"].as_str().unwrap()).unwrap();
    wire_on_a_roof(&mut engine);

    let saved = core
        .save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;
    let row = &saved["strings"][0];

    // Scene-wired from this version on: its count and plane are its modules', the rest stays.
    assert_eq!(row["id"], stored["strings"][0]["id"]);
    assert_eq!(
        (&row["name"], &row["device"], &row["input"], &row["loss"]),
        (&json!("south"), &json!(1), &json!(2), &json!(2.0))
    );
    assert_eq!(row["modules"], json!(3));
    assert!((row["tilt"].as_f64().unwrap() - 45.0).abs() < 1e-9, "{row}");
    assert!(row["azimuth"].as_f64().unwrap().abs() < 1e-9, "{row}");
    assert_eq!(saved["strings"].as_array().unwrap().len(), 1);
    // The version before it keeps the typed count: history stays.
    assert_eq!(
        core.served(&set_cookie, FIRST).await["strings"][0]["modules"],
        json!(16)
    );
}

/// A scene-wired string's optimized count and optimizer type are its modules' (ADR 34): the
/// count it was stored with goes, and the type is its first optimized module's, by value.
#[tokio::test]
async fn a_scene_wired_strings_optimizers_are_derived_from_its_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let mut optimized = string(None, "south", &module, 1, 0.0);

    optimized["optimized"] = json!(4);
    core.put_layout(&set_cookie, FIRST, &[optimized]).await;

    let served = core.served(&set_cookie, FIRST).await;
    let mut engine = Engine::default();

    engine.load(served["document"].as_str().unwrap()).unwrap();
    wire_on_a_roof(&mut engine);

    let plain = core
        .save(&set_cookie, SECOND, &engine.save().unwrap())
        .await;
    let datasheet = json!({
        "maker": "Maker", "model": "P", "modulesServed": 1, "maxInputVoltage": 125.0,
        "maxInputCurrent": 14.5, "maxInputPower": 900.0, "maxOutputVoltage": 80.0,
        "maxOutputCurrent": 15.0, "conversion": "buck", "inputs": "series", "efficiency": 98.8
    });
    let mut sent = datasheet.clone();

    sent["kind"] = json!("optimizer");

    let kind = apply(&mut engine, &json!({"op": "addType", "type": sent}));
    let modules: Vec<u64> = engine
        .elements()
        .iter()
        .filter(|element| element.kind == sunreye_scene::Kind::Module)
        .map(|element| element.id.0)
        .collect();

    apply(
        &mut engine,
        &json!({"op": "attach", "ids": modules[1..], "type": kind}),
    );

    let saved = core.save(&set_cookie, THIRD, &engine.save().unwrap()).await;

    assert_eq!(plain["strings"][0]["optimized"], json!(0), "{plain}");
    assert_eq!(saved["strings"][0]["optimized"], json!(2), "{saved}");
    assert_eq!(saved["strings"][0]["optimizerType"], datasheet, "{saved}");
}

#[tokio::test]
async fn the_answer_maps_each_scene_string_of_its_document_to_the_cores_string_id() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = keyed("k");
    let module_type = typed(&mut engine);
    let south = typed_string(&mut engine, "Süd", module_type, 1, 16);
    let east = typed_string(&mut engine, "Ost", module_type, 2, 8);

    let saved = core.save(&set_cookie, FIRST, &engine.save().unwrap()).await;
    let ids: Vec<Value> = [0, 1].map(|at| saved["strings"][at]["id"].clone()).into();
    let map = json!({ south.to_string(): ids[0], east.to_string(): ids[1] });

    // What a live view reads `pv.string.power[id]` of the flow line from a scene string by (#985).
    assert_eq!(saved["sceneStrings"], map);
    assert_eq!(core.served(&set_cookie, FIRST).await["sceneStrings"], map);
}
