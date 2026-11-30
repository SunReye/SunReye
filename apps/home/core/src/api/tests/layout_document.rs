//! The layout route (ADR 30, #931): a change is the instant it applies from and the engine's
//! document, read by the native engine.

use axum::http::StatusCode;
use serde_json::{Value, json};
use sunreye_scene::Engine;

use super::layout::{send, string};
use super::{Core, get, json as body_of, with_cookie};

/// An engine on an empty document of the key the browser gave it (ADR 34).
fn keyed() -> Engine {
    let mut engine = Engine::default();
    engine
        .load(r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#)
        .unwrap();
    engine
}

/// A document as the browser's engine saves it: a building drawn from two corners, `width` wide.
fn drawn(width: f64) -> String {
    let mut engine = keyed();
    let rectangle = json!({
        "op": "drawRectangle", "corners": [[0.0, 0.0], [width, -3.0]], "eaveHeight": 3.0,
    });
    engine
        .apply(&serde_json::from_value(rectangle).unwrap())
        .unwrap();
    engine.save().unwrap()
}

impl Core {
    /// The answer to a layout change of `body`.
    async fn put(&self, set_cookie: &str, body: &Value) -> (StatusCode, Value) {
        let response = self
            .send(with_cookie(set_cookie, send("PUT", "/api/v1/layout", body)))
            .await;
        (response.status(), body_of(response).await)
    }

    /// The answer to a layout change of `document` from `applies_from`.
    async fn put_document(
        &self,
        set_cookie: &str,
        applies_from: &str,
        document: &str,
    ) -> (StatusCode, Value) {
        let body = json!({ "appliesFrom": applies_from, "document": document });
        self.put(set_cookie, &body).await
    }

    async fn layout(&self, set_cookie: &str) -> (StatusCode, Value) {
        let response = self
            .send(with_cookie(set_cookie, get("/api/v1/layout")))
            .await;
        (response.status(), body_of(response).await)
    }
}

const FIRST: &str = "2026-11-01T00:00:00Z";
const SECOND: &str = "2026-11-02T00:00:00Z";

#[tokio::test]
async fn the_engines_document_is_stored_and_returned_byte_for_byte() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = drawn(4.0);

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["document"], json!(document));
    assert_eq!(saved["strings"], json!([]));
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(document));
}

/// A document with a Satteldach and a row of two modules on its south face, as the browser's
/// engine saves it.
fn with_modules() -> String {
    let mut engine = keyed();
    let calls = [
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
            "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
        }}),
        json!({"op": "layRow", "face": 11, "start": [2, 6.5], "end": [3.5, 6.5], "orientation": "portrait"}),
    ];

    for call in calls {
        engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap();
    }

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_modules_and_their_type_is_stored_and_returned_byte_for_byte() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_modules();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""fields":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// `with_modules`, its two modules under one optimizer serving two (ADR 34).
fn with_an_optimizer() -> String {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();
    let modules: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::Module)
        .map(|element| element.id)
        .collect();
    let typed = json!({"op": "addType", "type": {
        "kind": "optimizer", "maker": "Maker", "model": "P2", "modulesServed": 2,
        "maxInputVoltage": 125, "maxInputCurrent": 14.5, "maxInputPower": 900,
        "maxOutputVoltage": 80, "maxOutputCurrent": 15, "conversion": "buck",
        "inputs": "tracked", "efficiency": 98.8
    }});
    let kind = engine
        .apply(&serde_json::from_value(typed).unwrap())
        .unwrap()
        .created[0];
    let attach = json!({"op": "attach", "ids": modules, "type": kind});
    engine
        .apply(&serde_json::from_value(attach).unwrap())
        .unwrap();
    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_an_optimizer_passes_the_core_and_loads_back_still_version_1() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_an_optimizer();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""optimizers":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// `with_modules`, its modules under micro-inverters serving one each, but the last, which is
/// wired into a string where `mixed` (ADR 34).
fn with_micro_inverters(mixed: bool) -> String {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();
    let mut modules: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::Module)
        .map(|element| element.id)
        .collect();
    let last = modules.pop().unwrap();
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 13.0
    });
    let typed = json!({"op": "addType", "type": {
        "kind": "microInverter", "maker": "Maker", "model": "M1", "modulesServed": 1,
        "inputs": [input], "tracking": "tracked", "acRating": 400, "efficiency": 96.5, "maxOnCircuit": 5
    }});
    let kind = engine
        .apply(&serde_json::from_value(typed).unwrap())
        .unwrap()
        .created[0];
    let attach = json!({"op": "attach", "ids": modules, "type": kind});
    engine
        .apply(&serde_json::from_value(attach).unwrap())
        .unwrap();

    if mixed {
        let wire = json!({"op": "wire", "ids": [last], "into": "new"});
        engine
            .apply(&serde_json::from_value(wire).unwrap())
            .unwrap();
    }

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_micro_inverters_and_no_string_passes_the_core_with_no_row_for_them() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(false);

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""microInverters":[{"#));
    assert!(!document.contains(r#""strings":["#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// The engine warns of micro-inverters on no circuit, but the layout's answer carries the cold
/// open-circuit voltage of its rows alone (ADR 34).
#[tokio::test]
async fn a_layout_answer_carries_no_micro_inverter_warning() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(false);
    let mut engine = Engine::default();
    engine.load(&document).unwrap();

    assert!(
        engine
            .check()
            .iter()
            .any(|found| found.code == sunreye_scene::Code::MicroOnNoCircuit)
    );

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["warnings"], json!([]));
    assert_eq!(core.layout(&set_cookie).await.1["warnings"], json!([]));
}

/// A string on no input has no row, so what a row is made of cannot be shown here: the string
/// and the micro-inverters pass the core together and come back as saved.
#[tokio::test]
async fn a_document_with_both_a_string_and_micro_inverters_passes_the_core_and_loads_back() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(true);

    assert!(document.contains(r#""microInverters":[{"#) && document.contains(r#""strings":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// The micro-inverters of `with_micro_inverters`, wired into an AC circuit, which names no
/// device (ADR 34).
fn with_an_ac_circuit() -> String {
    let mut engine = Engine::default();
    engine.load(&with_micro_inverters(false)).unwrap();
    let micros: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::MicroInverter)
        .map(|element| element.id)
        .collect();
    let wire = json!({"op": "wire", "ids": micros, "into": "new"});
    engine
        .apply(&serde_json::from_value(wire).unwrap())
        .unwrap();

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_an_ac_circuit_passes_the_core_with_no_row_and_loads_back() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_an_ac_circuit();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""acCircuits":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

#[tokio::test]
async fn a_document_with_a_module_that_needs_a_new_place_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = Engine::default();
    // The face's setback made wider than the modules leave free below them.
    let set = json!({"op": "set", "ids": [11], "property": "setback", "value": 2.5});

    engine.load(&with_modules()).unwrap();
    engine.apply(&serde_json::from_value(set).unwrap()).unwrap();

    let (status, problem) = core
        .put_document(&set_cookie, FIRST, &engine.save().unwrap())
        .await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(problem["code"], "layout.module-place");
    assert_eq!(problem["pointer"], "/document");
    // The modules by scene id, so the editor names and selects them.
    assert_eq!(problem["ids"], json!([15, 16]));
}

#[tokio::test]
async fn a_document_of_an_unknown_format_version_or_with_an_unknown_field_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let refused = [
        r#"{"version":2,"nextId":1,"scene":{"buildings":[]}}"#,
        r#"{"version":1,"nextId":1,"scene":{"buildings":[],"gardens":[]}}"#,
        "not a document",
    ];

    for document in refused {
        let (status, problem) = core.put_document(&set_cookie, FIRST, document).await;

        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{document}");
        assert_eq!(problem["code"], "layout.document", "{document}");
        assert_eq!(problem["pointer"], "/document", "{document}");
    }
    let (status, _) = core.layout(&set_cookie).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_second_save_from_the_same_day_replaces_the_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.put_document(&set_cookie, FIRST, &drawn(4.0)).await;

    let (status, saved) = core.put_document(&set_cookie, FIRST, &drawn(6.0)).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(drawn(6.0)));
}

/// The old builder's scene, its strings and the types are no members of a change (ADR 30,
/// *Start fresh*): a member the core does not know is refused, not dropped (ADR 25).
#[tokio::test]
async fn a_change_takes_only_the_engines_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let scene = json!({ "north": 0.0, "blocks": [], "obstacles": [] });
    let refused = [
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "scene": scene }),
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "strings": [] }),
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "inverterTypes": {} }),
        json!({ "appliesFrom": FIRST }),
        json!({ "appliesFrom": FIRST, "strings": [] }),
    ];

    for body in refused {
        let (status, problem) = core.put(&set_cookie, &body).await;

        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        assert_eq!(problem["code"], "request.body", "{body}");
    }
    let (status, _) = core.layout(&set_cookie).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

/// A save of a house that never held the plant's strings keeps them: the forecast and each
/// string's history hang on their ids (ADR 17, 34). The editor keeps its own document after
/// Save, so the saved one is as sent; they are written into it when it is next served.
#[tokio::test]
async fn a_change_keeps_the_strings_in_force_its_document_never_held() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let wired = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;

    let (status, saved) = core.put_document(&set_cookie, SECOND, &drawn(4.0)).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["appliesFrom"], SECOND);
    assert!(
        !saved["document"]
            .as_str()
            .unwrap()
            .contains(r#""name":"south""#)
    );
    assert_eq!(saved["strings"], wired["strings"]);
}

/// Stored before this format, a scene of the old builder's is not read (ADR 30, *Start fresh*).
#[tokio::test]
async fn a_scene_stored_in_the_old_shape_is_gone() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let (core, set_cookie) = Core::signed_in(&path).await;

    core.put_document(&set_cookie, FIRST, &drawn(4.0)).await;

    let tables: i64 = rusqlite::Connection::open(&path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'layout_scene'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tables, 0);
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read.get("scene"), None);
}
