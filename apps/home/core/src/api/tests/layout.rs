//! The PV layout (ADR 17): module types and strings with stable ids, applying from a date.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use axum::response::IntoResponse;
use serde_json::{Value, json};

use super::{Core, HOME, from, get, json, with_cookie};
use crate::layout::Draft;

/// The owner's module, made up where the ticket is silent.
fn datasheet() -> Value {
    json!({
        "name": "Owner 400", "pmax": 400.0, "vmp": 34.0, "imp": 11.76, "voc": 41.0, "isc": 12.5,
        "powerCoefficient": -0.35, "voltageCoefficient": -0.27, "currentCoefficient": 0.05,
        "width": 1.134, "height": 1.722, "bypassDiodes": 3,
    })
}

pub(super) fn send(method: &str, uri: &str, body: &Value) -> Request<Body> {
    let request = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    from(HOME, request)
}

pub(super) fn string(
    id: Option<u64>,
    name: &str,
    module_type: &Value,
    input: u32,
    azimuth: f64,
) -> Value {
    let mut string = json!({
        "name": name, "moduleType": module_type, "device": 1, "input": input, "modules": 16,
        "optimized": 0, "tilt": 35.0, "azimuth": azimuth, "loss": 2.0,
    });
    if let Some(id) = id {
        string["id"] = json!(id);
    }
    string
}

impl Core {
    async fn call(&self, set_cookie: &str, request: Request<Body>) -> (StatusCode, Value) {
        let response = self.send(with_cookie(set_cookie, request)).await;
        (response.status(), json(response).await)
    }

    /// Adds the owner's module type; returns its id.
    pub(super) async fn module_type(&self, set_cookie: &str) -> Value {
        let (status, body) = self
            .call(
                set_cookie,
                send("POST", "/api/v1/module-types", &datasheet()),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED);
        body["id"].clone()
    }

    /// What a layout change of `strings` and `types` from `applies_from` answers: the layout as
    /// the API reads it then, or the refusal as it answers one. Set through the layout module:
    /// the route takes the scene alone (#931).
    pub(super) async fn try_layout(
        &self,
        set_cookie: &str,
        applies_from: &str,
        strings: &[Value],
        types: Value,
    ) -> (StatusCode, Value) {
        let draft = Draft {
            strings: serde_json::from_value(json!(strings)).unwrap(),
            types: serde_json::from_value(types).unwrap(),
            ..Draft::new(Vec::new())
        };
        let from: jiff::Timestamp = applies_from.parse().unwrap();
        let now = self.clock.lock().unwrap().unwrap_or_else(SystemTime::now);
        match self.layouts.change(from.into(), draft, now).await {
            Ok(_) => {
                let read = get(&format!("/api/v1/layout?at={applies_from}"));
                self.call(set_cookie, read).await
            }
            Err(refused) => {
                let response = refused.into_response();
                (response.status(), json(response).await)
            }
        }
    }

    pub(super) async fn put_layout(
        &self,
        set_cookie: &str,
        applies_from: &str,
        strings: &[Value],
    ) -> Value {
        let (status, body) = self
            .try_layout(set_cookie, applies_from, strings, json!({}))
            .await;
        assert_eq!(status, StatusCode::OK, "{body}");
        body
    }
}

pub(super) fn ids(layout: &Value) -> Vec<(String, u64)> {
    layout["strings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            (
                s["name"].as_str().unwrap().to_owned(),
                s["id"].as_u64().unwrap(),
            )
        })
        .collect()
}

#[tokio::test]
async fn module_types_are_listed_with_their_ids() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let id = core.module_type(&set_cookie).await;

    let (status, body) = core.call(&set_cookie, get("/api/v1/module-types")).await;

    assert_eq!(status, StatusCode::OK);
    let mut listed = datasheet();
    listed["id"] = id;
    assert_eq!(body, json!({ "moduleTypes": [listed] }));
}

#[tokio::test]
async fn strings_keep_their_ids_and_a_removed_id_is_never_reused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let first = core
        .put_layout(
            &set_cookie,
            "2026-11-01T00:00:00Z",
            &[
                string(None, "south", &module, 1, 0.0),
                string(None, "north", &module, 1, 180.0),
            ],
        )
        .await;
    let [(_, south), (_, north)] = ids(&first)[..] else {
        panic!("{first}")
    };
    assert_ne!(south, north);

    let second = core
        .put_layout(
            &set_cookie,
            "2026-11-02T00:00:00Z",
            &[
                string(Some(south), "south", &module, 1, 0.0),
                string(None, "east", &module, 2, -90.0),
            ],
        )
        .await;

    let [(_, kept), (_, east)] = ids(&second)[..] else {
        panic!("{second}")
    };
    assert_eq!(kept, south);
    assert!(east != south && east != north, "a fresh id: {east}");
}

#[tokio::test]
async fn a_layout_change_applies_from_its_date() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    core.put_layout(
        &set_cookie,
        "2026-11-01T00:00:00Z",
        &[string(None, "south", &module, 1, 0.0)],
    )
    .await;
    core.put_layout(
        &set_cookie,
        "2026-11-10T00:00:00Z",
        &[string(None, "north", &module, 1, 180.0)],
    )
    .await;

    let at = |instant: &str| get(&format!("/api/v1/layout?at={instant}"));
    let (_, before) = core.call(&set_cookie, at("2026-11-09T12:00:00Z")).await;
    let (_, after) = core.call(&set_cookie, at("2026-11-10T00:00:00Z")).await;
    let (status, none) = core.call(&set_cookie, at("2026-10-31T00:00:00Z")).await;

    assert_eq!(before["appliesFrom"], "2026-11-01T00:00:00Z");
    assert_eq!(ids(&before)[0].0, "south");
    assert_eq!(ids(&after)[0].0, "north");
    assert_eq!(
        (status, none["code"].clone()),
        (StatusCode::NOT_FOUND, json!("layout.none"))
    );
}

#[tokio::test]
async fn strings_wire_to_a_known_inverters_mppt_inputs_and_known_ids() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let refused = async |strings: Vec<Value>| {
        let (status, body) = core
            .try_layout(&set_cookie, "2026-11-01T00:00:00Z", &strings, json!({}))
            .await;
        (status, body["code"].as_str().unwrap().to_owned())
    };
    let mut elsewhere = string(None, "south", &module, 1, 0.0);
    elsewhere["device"] = json!(9);
    let unprocessable = |code: &str| (StatusCode::UNPROCESSABLE_ENTITY, code.to_owned());

    // The Deye profile declares two MPPT inputs.
    assert_eq!(
        refused(vec![string(None, "s", &module, 3, 0.0)]).await,
        unprocessable("layout.input")
    );
    assert_eq!(
        refused(vec![elsewhere]).await,
        unprocessable("layout.device")
    );
    assert_eq!(
        refused(vec![string(Some(42), "s", &module, 1, 0.0)]).await,
        unprocessable("layout.string")
    );
    assert_eq!(
        refused(vec![string(None, "s", &json!(42), 1, 0.0)]).await,
        unprocessable("layout.module-type")
    );
}

#[tokio::test]
async fn capabilities_mark_parallel_strings_estimated() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module_type = core.module_type(&set_cookie).await;
    let layout = core
        .put_layout(
            &set_cookie,
            "2026-01-01T00:00:00Z",
            &[
                string(None, "south", &module_type, 1, 0.0),
                string(None, "north", &module_type, 1, 180.0),
                string(None, "second", &module_type, 2, 0.0),
            ],
        )
        .await;
    let ids = ids(&layout);

    let (status, body) = core.call(&set_cookie, get("/api/v1/capabilities")).await;

    assert_eq!(status, StatusCode::OK);
    // The second string is alone on input 2: measured, not estimated.
    let estimated = [&ids[0].1, &ids[1].1].map(|id| format!("pv.string.power[{id}]"));
    assert_eq!(body["devices"]["1"]["estimated"], json!(estimated));
    // The builder checks each string's cold voltage against it before saving (ADR 20).
    assert_eq!(body["devices"]["1"]["maxInputVoltage"], json!(800.0));
}

#[tokio::test]
async fn a_string_too_long_for_the_inverter_in_the_cold_is_saved_with_a_warning() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let mut long = string(None, "long", &module, 1, 0.0);
    long["modules"] = json!(18);

    let saved = core
        .put_layout(
            &set_cookie,
            "2026-11-01T00:00:00Z",
            &[long, string(None, "short", &module, 2, 0.0)],
        )
        .await;

    // 18 × 41 V × (1 + 0.27 %/K × 35 K) at −10 °C, above the Deye's 800 V; 16 stay below.
    let warnings = saved["warnings"].as_array().unwrap();
    assert_eq!(warnings.len(), 1, "{saved}");
    assert_eq!(warnings[0]["string"], saved["strings"][0]["id"]);
    assert!((warnings[0]["openCircuitVoltage"].as_f64().unwrap() - 807.741).abs() < 1e-6);
    assert_eq!(warnings[0]["maxInputVoltage"], json!(800.0));
}

#[tokio::test]
async fn the_module_catalogue_serves_each_sheet_with_its_datasheet() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;

    let (status, body) = core
        .call(&set_cookie, get("/api/v1/module-catalogue"))
        .await;

    assert_eq!(status, StatusCode::OK);
    let sheets = body["sheets"].as_array().unwrap();
    let aiko = sheets
        .iter()
        .find(|sheet| sheet["series"] == "Neostar 2S+")
        .unwrap();
    assert_eq!(aiko["maker"], "AIKO");
    assert_eq!(aiko["source"]["revision"], "DS_EN_2405_V1.5");
    // AIKO-A450-MAH54Db as the datasheet prints it.
    assert_eq!(
        aiko["modules"][2],
        json!({ "name": "AIKO-A450-MAH54Db", "pmax": 450.0, "vmp": 34.5, "imp": 13.05,
            "voc": 40.94, "isc": 14.12, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3 })
    );
}

#[tokio::test]
async fn each_value_refusal_points_at_its_field() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let pointer = async |method: &str, uri: &str, body: Value| {
        let (status, body) = core.call(&set_cookie, send(method, uri, &body)).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(body["code"], json!("layout.value"));
        body["pointer"].as_str().unwrap_or_default().to_owned()
    };
    let wired = async |field: &str, value: Value| {
        let mut second = string(None, "b", &module, 1, 0.0);
        second[field] = value;
        let strings = [string(None, "a", &module, 1, 0.0), second];
        let (status, body) = core
            .try_layout(&set_cookie, "2026-11-01T00:00:00Z", &strings, json!({}))
            .await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(body["code"], json!("layout.value"));
        body["pointer"].as_str().unwrap_or_default().to_owned()
    };

    assert_eq!(wired("modules", json!(0)).await, "/strings/1/modules");
    assert_eq!(wired("optimized", json!(17)).await, "/strings/1/optimized");
    assert_eq!(wired("tilt", json!(91.0)).await, "/strings/1/tilt");
    assert_eq!(wired("azimuth", json!(-181.0)).await, "/strings/1/azimuth");
    assert_eq!(wired("loss", json!(100.0)).await, "/strings/1/loss");
    for field in ["pmax", "vmp", "imp", "voc", "isc", "width", "height"] {
        let mut sheet = datasheet();
        sheet[field] = json!(0.0);
        let at = pointer("POST", "/api/v1/module-types", sheet).await;
        assert_eq!(at, format!("/{field}"));
    }
}

#[tokio::test]
async fn each_stored_layout_change_is_logged_with_its_counts_and_an_equal_one_is_not() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.set_clock(UNIX_EPOCH + Duration::from_hours(498_216));
    let module = core.module_type(&set_cookie).await;
    let first = core
        .put_layout(
            &set_cookie,
            "2026-11-01T00:00:00Z",
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;
    let south = ids(&first)[0].1;
    let both = [
        string(Some(south), "south", &module, 1, 0.0),
        string(None, "east", &module, 2, -90.0),
    ];
    let second = core
        .put_layout(&set_cookie, "2026-11-01T00:00:00Z", &both)
        .await;
    let east = ids(&second)[1].1;
    let same = [
        string(Some(south), "south", &module, 1, 0.0),
        string(Some(east), "east", &module, 2, -90.0),
    ];
    core.put_layout(&set_cookie, "2026-11-01T00:00:00Z", &same)
        .await;

    let (_, log) = core.call(&set_cookie, get("/api/v1/changes")).await;
    let (_, read) = core
        .call(&set_cookie, get("/api/v1/layout?at=2026-11-01T00:00:00Z"))
        .await;

    let entry = |action: &str, strings: u32, modules: u32| {
        json!({
            "changed": "2026-11-02T00:00:00Z", "appliesFrom": "2026-11-01T00:00:00Z",
            "actor": "admin", "subject": "layout", "id": 1, "action": action,
            "state": { "strings": strings, "modules": modules },
        })
    };
    let layout: Vec<&Value> = log["changes"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["subject"] == "layout")
        .collect();
    assert_eq!(layout, [&entry("add", 1, 16), &entry("change", 2, 32)]);
    assert_eq!(
        ids(&read),
        [("south".to_owned(), south), ("east".to_owned(), east)]
    );
}
