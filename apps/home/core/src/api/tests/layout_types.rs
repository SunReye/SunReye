//! Inverter and battery types in the PV layout (ADR 27, 34): copied by value per device into the
//! document, read before the device's profile.

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::layout::send;
use super::{Core, get, json as body_of, with_cookie};

/// A three-input inverter whose datasheet differs from the Deye profile's two inputs and 800 V,
/// made up where the ticket is silent.
pub(super) fn inverter_type() -> Value {
    let input = json!({ "maxCurrent": 16.0, "minVoltage": 120.0, "maxVoltage": 550.0, "startVoltage": 150.0 });
    json!({
        "maker": "Maker", "model": "X6", "makerCountry": "DE", "maxInputVoltage": 600.0,
        "acRating": 6000.0, "efficiency": 97.5, "inputs": [input, input, input],
    })
}

fn battery_type() -> Value {
    json!({
        "maker": "Maker", "model": "B10", "madeIn": "CN", "usableCapacity": 9600.0,
        "chargePower": 5000.0, "dischargePower": 6000.0, "roundTripEfficiency": 95.0,
    })
}

/// A keyed document of no building whose scene carries `types`.
fn typed(types: &Value) -> String {
    let mut scene = json!({ "buildings": [] });
    for (name, value) in types.as_object().unwrap() {
        scene[name] = value.clone();
    }
    json!({ "version": 1, "nextId": 1, "key": "k", "scene": scene }).to_string()
}

impl Core {
    /// The answer to a layout change from 1 November of a document carrying `types`.
    async fn put_typed(&self, set_cookie: &str, types: &Value) -> (StatusCode, Value) {
        let body = json!({ "appliesFrom": "2026-11-01T00:00:00Z", "document": typed(types) });
        let response = self
            .send(with_cookie(
                set_cookie,
                send("PUT", "/api/v1/layout", &body),
            ))
            .await;
        (response.status(), body_of(response).await)
    }

    async fn read(&self, set_cookie: &str, uri: &str) -> Value {
        body_of(self.send(with_cookie(set_cookie, get(uri))).await).await
    }
}

#[tokio::test]
async fn a_layout_carries_inverter_and_battery_types_by_device() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let types = json!({
        "inverterTypes": { "1": inverter_type() },
        "batteryTypes": { "2": battery_type() },
    });

    let (status, saved) = core.put_typed(&set_cookie, &types).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    let read = core.read(&set_cookie, "/api/v1/layout").await;
    for layout in [&saved, &read] {
        assert_eq!(layout["inverterTypes"], json!({ "1": inverter_type() }));
        assert_eq!(layout["batteryTypes"], json!({ "2": battery_type() }));
    }
}

/// A layout stored without types reads as before: the members are left out, not empty.
#[tokio::test]
async fn a_layout_without_types_reads_without_them() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;

    let (status, saved) = core.put_typed(&set_cookie, &json!({})).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved.get("inverterTypes"), None, "{saved}");
    assert_eq!(saved.get("batteryTypes"), None, "{saved}");
}

/// The engine reads the document: one a datasheet would not print is not read.
#[tokio::test]
async fn a_document_with_an_unphysical_type_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut inverter = inverter_type();
    inverter["inputs"][2]["maxVoltage"] = json!(700.0);
    let mut battery = battery_type();
    battery["roundTripEfficiency"] = json!(101.0);

    for types in [
        json!({ "inverterTypes": { "1": inverter } }),
        json!({ "batteryTypes": { "4": battery } }),
    ] {
        let (status, body) = core.put_typed(&set_cookie, &types).await;

        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
        assert_eq!(body["code"], json!("layout.document"));
        assert_eq!(body["pointer"], json!("/document"));
    }
}

/// The type's three inputs and 600 V stand in for the profile's two inputs and 800 V.
#[tokio::test]
async fn an_inverter_type_gives_the_devices_inputs_and_voltage_before_its_profile() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;

    let (status, saved) = core
        .put_typed(
            &set_cookie,
            &json!({ "inverterTypes": { "1": inverter_type() } }),
        )
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    let capabilities = core.read(&set_cookie, "/api/v1/capabilities").await;
    let device = &capabilities["devices"]["1"];
    assert_eq!(device["maxInputVoltage"], json!(600.0));
    assert_eq!(device["inputs"].as_array().map(Vec::len), Some(3));
    assert_eq!(device["inputs"][0]["maxVoltage"], json!(550.0));
}
