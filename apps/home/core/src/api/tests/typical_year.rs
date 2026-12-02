//! The rounded location's typical year (ADR 17, ADR 37): served to the admin alone, made once per
//! location, and saying why where there is none.

use axum::http::StatusCode;
use serde_json::json;

use super::devices::send;
use super::{Core, get};
use crate::location::Location;
use crate::weather::fake::FakeArchive;

#[tokio::test]
async fn the_admin_reads_the_typical_year_of_the_rounded_location_once_it_is_made() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let problem = |body: &serde_json::Value| body["code"].clone();

    let (status, none) = core.ask(&admin, get("/api/v1/typical-year")).await;
    assert_eq!(
        (status, problem(&none)),
        (StatusCode::NOT_FOUND, json!("location.none"))
    );

    let berlin = json!({ "latitude": 52.516_3, "longitude": 13.377_7 });
    core.ask(&admin, send("PUT", "/api/v1/location", &berlin))
        .await;
    let (status, pending) = core.ask(&admin, get("/api/v1/typical-year")).await;
    assert_eq!(
        (status, problem(&pending)),
        (StatusCode::CONFLICT, json!("typical-year.pending"))
    );

    let (archive, _calls) = FakeArchive::new(Vec::new());
    let at = Location {
        latitude: 52.516_3,
        longitude: 13.377_7,
    };
    core.typical
        .make(&archive.with_years(2006..=2025), at, 2026)
        .await
        .unwrap();

    let (status, year) = core.ask(&admin, get("/api/v1/typical-year")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        (&year["latitude"], &year["longitude"]),
        (&json!(52.52), &json!(13.38))
    );
    assert_eq!(
        (&year["weather"]["start"], &year["weather"]["step"]),
        (&json!(978_308_100), &json!(1800))
    );
    assert_eq!(
        year["weather"]["ghi"].as_array().map(Vec::len),
        Some(365 * 48)
    );
}

#[tokio::test]
async fn an_archive_short_of_twenty_years_is_said() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let berlin = json!({ "latitude": 52.52, "longitude": 13.38 });
    core.ask(&admin, send("PUT", "/api/v1/location", &berlin))
        .await;

    let (archive, _calls) = FakeArchive::new(Vec::new());
    let at = Location {
        latitude: 52.52,
        longitude: 13.38,
    };
    core.typical
        .make(&archive.with_years(2010..=2025), at, 2026)
        .await
        .unwrap();

    let (status, short) = core.ask(&admin, get("/api/v1/typical-year")).await;
    assert_eq!(
        (status, &short["code"]),
        (StatusCode::CONFLICT, &json!("typical-year.archive"))
    );
}

#[tokio::test]
async fn a_viewer_never_reads_the_typical_year() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core
        .sign_in(super::viewers::login("grandma", "sunny days"))
        .await;

    let (status, _) = core.ask(&viewer, get("/api/v1/typical-year")).await;

    assert_eq!(status, StatusCode::FORBIDDEN);
}
