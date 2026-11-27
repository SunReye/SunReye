//! The engine's document in the PV layout (ADR 30): read by the native engine, stored beside the
//! old scene and returned with the layout.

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

/// The old builder's scene: one block and no module, so no string.
fn old_scene() -> Value {
    json!({
        "north": 0.0,
        "blocks": [{
            "x": 0.0, "z": 0.0, "width": 10.0, "depth": 8.0, "eave": 3.0, "rotation": 0.0,
            "roof": { "kind": "gable", "pitch": 35.0 },
        }],
        "obstacles": [],
    })
}

impl Core {
    /// The answer to a layout change from `applies_from` with `extra` members.
    async fn put_with(
        &self,
        set_cookie: &str,
        applies_from: &str,
        strings: &[Value],
        extra: Value,
    ) -> (StatusCode, Value) {
        let mut body = json!({ "appliesFrom": applies_from, "strings": strings });
        for (key, value) in extra.as_object().unwrap() {
            body[key] = value.clone();
        }
        let response = self
            .send(with_cookie(
                set_cookie,
                send("PUT", "/api/v1/layout", &body),
            ))
            .await;
        (response.status(), body_of(response).await)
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
async fn the_engines_document_is_stored_beside_the_scene_and_returned_byte_for_byte() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = drawn(4.0);

    let (status, saved) = core
        .put_with(
            &set_cookie,
            FIRST,
            &[],
            json!({ "scene": old_scene(), "document": document }),
        )
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["document"], json!(document));
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(document));
    assert_eq!(read["scene"]["blocks"], old_scene()["blocks"]);
}

#[tokio::test]
async fn a_layout_without_a_document_answers_none() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;

    let (status, saved) = core.put_with(&set_cookie, FIRST, &[], json!({})).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved.get("document"), None);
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
        let (status, problem) = core
            .put_with(&set_cookie, FIRST, &[], json!({ "document": document }))
            .await;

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
    core.put_with(&set_cookie, FIRST, &[], json!({ "document": drawn(4.0) }))
        .await;

    let (status, saved) = core
        .put_with(&set_cookie, FIRST, &[], json!({ "document": drawn(6.0) }))
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(drawn(6.0)));
}

/// The old builder sends none (ADR 30, *Beside, then instead*): its save keeps the new editor's.
#[tokio::test]
async fn a_change_without_a_document_keeps_the_one_in_force() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    core.put_with(&set_cookie, FIRST, &[], json!({ "document": drawn(4.0) }))
        .await;

    let (status, saved) = core
        .put_with(
            &set_cookie,
            SECOND,
            &[string(None, "south", &module, 1, 0.0)],
            json!({}),
        )
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["document"], json!(drawn(4.0)));
    assert_eq!(saved["strings"][0]["name"], "south");
}
