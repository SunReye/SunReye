//! The site context's opt-in (ADR 33): the exact position is stored only once the admin opts in,
//! and no request carries it before.

use std::time::{Duration, UNIX_EPOCH};

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::devices::{delete, send};
use super::viewers::login;
use super::{Core, get, post};
use crate::backup::restore;
use crate::startup::STORE;

/// Wiesbaden Schlossplatz, a public place.
fn exact() -> Value {
    json!({ "latitude": 50.082_63, "longitude": 8.241_58 })
}

fn rounded() -> Value {
    json!({ "latitude": 50.08, "longitude": 8.24 })
}

/// A core with the admin signed in and the clock set.
async fn plant(dir: &std::path::Path) -> (Core, String) {
    let (core, admin) = Core::signed_in(&dir.join(STORE)).await;
    core.set_clock(UNIX_EPOCH + Duration::from_hours(498_384));
    (core, admin)
}

#[tokio::test]
async fn before_opting_in_the_location_is_rounded_and_no_site_request_may_carry_a_position() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;

    let (status, set) = core
        .ask(&admin, send("PUT", "/api/v1/location", &exact()))
        .await;

    assert_eq!((status, set), (StatusCode::OK, rounded()));
    assert_eq!(core.site.request_position(), None);
    let (_, site) = core.ask(&admin, get("/api/v1/site")).await;
    assert_eq!(site["optedIn"], json!(false));
}

#[tokio::test]
async fn opting_in_stores_the_exact_position_while_the_weather_keeps_the_rounded_one() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let mut weather = core.location.watch();

    let (status, site) = core
        .ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    // The weather follows the place once its load has worked, and not before.
    core.site.finished().await;

    assert_eq!(status, StatusCode::OK, "{site}");
    assert_eq!(site["optedIn"], json!(true));
    let (_, read) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(read, exact());
    let carried = core.site.request_position().unwrap();
    assert_eq!((carried.latitude, carried.longitude), (50.082_63, 8.241_58));
    // What the weather, the forecasts and the typical year follow.
    let seen = weather.borrow_and_update().unwrap();
    assert_eq!((seen.latitude, seen.longitude), (50.08, 8.24));
}

#[tokio::test]
async fn opting_out_rounds_the_location_again() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    core.site.finished().await;
    let (status, site) = core.ask(&admin, delete("/api/v1/site")).await;

    assert_eq!(status, StatusCode::OK, "{site}");
    assert_eq!(site["optedIn"], json!(false));
    let (_, read) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(read, rounded());
    assert_eq!(core.site.request_position(), None);
}

#[tokio::test]
async fn each_change_of_the_stored_location_is_logged_exact_while_opted_in() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;

    core.ask(&admin, send("PUT", "/api/v1/location", &exact()))
        .await;
    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    core.site.finished().await;

    let (_, log) = core.ask(&admin, get("/api/v1/changes")).await;
    assert_eq!(states(&log), [rounded(), exact()]);
}

#[tokio::test]
async fn opting_out_keeps_that_the_location_changed_and_drops_every_exact_position_from_the_log() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.ask(&admin, send("PUT", "/api/v1/location", &exact()))
        .await;
    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    core.site.finished().await;
    // "My house is here", 5 m east and south of it: a second exact entry.
    core.ask(
        &admin,
        send(
            "POST",
            "/api/v1/site/recentre",
            &json!({ "x": 5.0, "z": 5.0 }),
        ),
    )
    .await;
    core.site.finished().await;

    core.ask(&admin, delete("/api/v1/site")).await;

    let (_, log) = core.ask(&admin, get("/api/v1/changes")).await;
    let entries = log["changes"].as_array().unwrap();
    // The rounded entry stays; the two exact ones keep their place and lose the position.
    assert_eq!(
        states(&log),
        [rounded(), Value::Null, Value::Null, rounded()]
    );
    assert!(
        entries
            .iter()
            .all(|entry| entry["subject"] == json!("location"))
    );
    let raw = log.to_string();
    assert!(!raw.contains("50.08263") && !raw.contains("8.24158") && !raw.contains("50.12345"));
}

/// Each location entry's state, oldest first.
fn states(log: &Value) -> Vec<Value> {
    log["changes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|entry| entry["state"].clone())
        .collect()
}

#[tokio::test]
async fn a_position_no_region_covers_is_refused_naming_the_regions_and_is_not_stored() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let mainz = json!({ "latitude": 49.998_7, "longitude": 8.274_3 });

    let (status, body) = core.ask(&admin, send("PUT", "/api/v1/site", &mainz)).await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(body["code"], json!("site.no-region"));
    assert_eq!(body["regions"], json!(["Hessen"]));
    let (status, _) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (_, site) = core.ask(&admin, get("/api/v1/site")).await;
    assert_eq!(site["optedIn"], json!(false));
}

#[tokio::test]
async fn a_position_off_the_globe_is_refused_as_any_location_is() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;

    let (status, body) = core
        .ask(
            &admin,
            send(
                "PUT",
                "/api/v1/site",
                &json!({ "latitude": 91.0, "longitude": 8.0 }),
            ),
        )
        .await;

    assert_eq!(
        (status, &body["code"]),
        (StatusCode::UNPROCESSABLE_ENTITY, &json!("location.value"))
    );
}

#[tokio::test]
async fn while_opted_in_a_saved_location_keeps_its_exact_position_and_a_change_of_position_is_refused()
 {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    core.site.finished().await;

    // The plant settings save the location with every timezone change, as it was read.
    let (status, kept) = core
        .ask(&admin, send("PUT", "/api/v1/location", &exact()))
        .await;
    let (rounded_status, rounded_kept) = core
        .ask(&admin, send("PUT", "/api/v1/location", &rounded()))
        .await;
    let frankfurt = json!({ "latitude": 50.1106, "longitude": 8.6821 });
    let (moved, body) = core
        .ask(&admin, send("PUT", "/api/v1/location", &frankfurt))
        .await;

    assert_eq!((status, kept), (StatusCode::OK, exact()));
    assert_eq!((rounded_status, rounded_kept), (StatusCode::OK, exact()));
    // The exact position changes by opting in, "my house is here" and opting out alone.
    assert_eq!(
        (moved, &body["code"]),
        (StatusCode::CONFLICT, &json!("site.opted-in"))
    );
    let (_, read) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(read, exact());
    let (_, log) = core.ask(&admin, get("/api/v1/changes")).await;
    assert_eq!(states(&log), [exact()]);
}

#[tokio::test]
async fn only_an_admin_reaches_the_site_routes() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;

    for request in [
        get("/api/v1/site"),
        send("PUT", "/api/v1/site", &exact()),
        delete("/api/v1/site"),
    ] {
        let (status, body) = core.ask(&viewer, request).await;
        assert_eq!(
            (status, &body["code"]),
            (StatusCode::FORBIDDEN, &json!("auth.forbidden"))
        );
    }
}

#[tokio::test]
async fn opting_in_and_out_leave_the_saved_scene_where_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let document = r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#;
    let body = json!({ "appliesFrom": "2026-11-01T00:00:00Z", "document": document });
    let (status, _) = core.ask(&admin, send("PUT", "/api/v1/layout", &body)).await;
    assert_eq!(status, StatusCode::OK);
    let (_, before) = core.ask(&admin, get("/api/v1/layout")).await;

    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    let (_, during) = core.ask(&admin, get("/api/v1/layout")).await;
    core.ask(&admin, delete("/api/v1/site")).await;
    let (_, after) = core.ask(&admin, get("/api/v1/layout")).await;

    assert_eq!((&during, &after), (&before, &before));
}

#[tokio::test]
async fn a_backup_carries_the_opt_in_and_the_exact_position() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.ask(&admin, send("PUT", "/api/v1/site", &exact()))
        .await;
    let backup = json!({ "name": "site.tar" });
    let (status, _) = core
        .ask(&admin, send("POST", "/api/v1/backups", &backup))
        .await;
    assert_eq!(status, StatusCode::CREATED);
    let restored = dir.path().join("restored");

    restore(&dir.path().join("share").join("site.tar"), &restored).unwrap();

    let core = Core::open(&restored.join(STORE)).await;
    let admin = core.sign_in(post("/api/v1/login", "correct horse")).await;
    let (_, site) = core.ask(&admin, get("/api/v1/site")).await;
    let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!((&site["optedIn"], location), (&json!(true), exact()));
}

#[tokio::test]
async fn every_role_reads_whose_data_each_regions_outline_is_before_any_site_is_loaded() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;

    let (status, outlines) = core.ask(&viewer, get("/api/v1/site/outlines")).await;

    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        outlines,
        json!([{
            "region": "Hessen",
            "credit": "© GeoBasis-DE / BKG (2025), vereinfacht",
            "licence": "Datenlizenz Deutschland – Namensnennung – Version 2.0",
            "licenceUrl": "https://www.govdata.de/dl-de/by-2-0",
        }])
    );
}
