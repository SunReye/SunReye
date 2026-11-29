//! The layout route (ADR 30, #931): a change is the instant it applies from and the engine's
//! document, read by the native engine; the strings and the types in force carry on.

use axum::http::StatusCode;
use serde_json::{Value, json};
use sunreye_scene::Engine;

use super::layout::{send, string};
use super::{Core, get, json as body_of, with_cookie};

/// A document as the browser's engine saves it: a building drawn from two corners, `width` wide.
fn drawn(width: f64) -> String {
    let mut engine = Engine::default();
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
    let mut engine = Engine::default();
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

/// Until the engine's document holds the wiring (#910), a save of the house keeps the plant's
/// strings: the forecast and each string's history hang on their ids (ADR 17).
#[tokio::test]
async fn a_change_keeps_the_strings_and_the_types_in_force() {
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
    assert_eq!(saved["document"], json!(drawn(4.0)));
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
