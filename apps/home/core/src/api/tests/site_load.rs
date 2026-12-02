//! The site context's load (ADR 33): after the admin opts in, the core fetches the aerial image
//! in a background job and serves it. The service is a fake that answers recorded samples.

use axum::http::StatusCode;
use serde_json::{Value, json};

use super::devices::{delete, send};
use super::viewers::login;
use super::{Core, get};
use crate::site::fake::{OUTSIDE, SCHLOSSPLATZ, SERVICE_ERROR};
use crate::startup::STORE;

/// Wiesbaden Schlossplatz, as recorded: the fake's 100 m sample answers a request for it.
fn place() -> Value {
    json!({ "latitude": 50.0826, "longitude": 8.2416 })
}

async fn plant(dir: &std::path::Path) -> (Core, String) {
    let (core, admin) = Core::signed_in(&dir.join(STORE)).await;
    core.set_clock(std::time::UNIX_EPOCH + std::time::Duration::from_hours(498_384));
    (core, admin)
}

impl Core {
    /// Opts in at `position` and waits for the load to end.
    async fn opt_in(&self, admin: &str, position: &Value) -> (StatusCode, Value) {
        let answer = self.ask(admin, send("PUT", "/api/v1/site", position)).await;
        self.site.finished().await;
        answer
    }

    async fn site_state(&self, admin: &str) -> Value {
        self.ask(admin, get("/api/v1/site")).await.1
    }
}

#[tokio::test]
async fn before_opting_in_no_request_reaches_a_site_service() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;

    core.ask(&admin, send("PUT", "/api/v1/location", &place()))
        .await;
    core.ask(&admin, get("/api/v1/site")).await;
    core.ask(&admin, get("/api/v1/site/aerial/frame")).await;

    assert_eq!(core.fetched.urls(), Vec::<String>::new());
    assert_eq!(
        core.site.begin_load().err(),
        Some(crate::site::LoadRefused::NotOptedIn)
    );
}

#[tokio::test]
async fn opting_in_loads_the_image_as_a_job_and_serves_it_to_every_role() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;

    let (status, site) = core.opt_in(&admin, &place()).await;

    assert_eq!(status, StatusCode::OK, "{site}");
    assert_eq!(site["load"]["state"], json!("running"));
    let urls = core.fetched.urls();
    assert_eq!(urls.len(), 1);
    assert!(
        urls[0].contains("BBOX=445691.15,5548040.04,445791.15,5548140.04"),
        "{urls:?}"
    );
    assert_eq!(
        core.site_state(&admin).await["load"],
        json!({ "state": "idle" })
    );
    // Every role sees the loaded site, from the core's API alone.
    let response = core
        .send(super::with_cookie(&viewer, get("/api/v1/site/aerial")))
        .await;
    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(response.headers()["content-type"], "image/jpeg");
    let bytes = axum::body::to_bytes(response.into_body(), 1 << 22)
        .await
        .unwrap();
    assert_eq!(&bytes[..], SCHLOSSPLATZ);
    let (status, frame) = core.ask(&viewer, get("/api/v1/site/aerial/frame")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        (&frame["width"], &frame["height"]),
        (&json!(500), &json!(500))
    );
    assert_eq!(frame["corners"].as_array().unwrap().len(), 4);
    assert!(frame["credit"].as_str().unwrap().contains("HVBG"));
    // A viewer never reads the opt-in.
    let (status, _) = core.ask(&viewer, get("/api/v1/site")).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn the_image_is_a_file_in_the_site_folder_and_not_in_the_database() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;

    core.opt_in(&admin, &place()).await;

    let files: Vec<_> = std::fs::read_dir(dir.path().join("site"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    assert!(
        files.iter().any(|name| std::path::Path::new(name)
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("jpg"))),
        "{files:?}"
    );
    let database = std::fs::read(dir.path().join(STORE)).unwrap();
    let marker = SCHLOSSPLATZ.get(1000..1032).unwrap();
    assert!(
        !database
            .windows(marker.len())
            .any(|window| window == marker)
    );
}

#[tokio::test]
async fn a_failed_first_load_does_not_take_the_opt_in_and_says_why() {
    for (answer, reason) in [
        (Err("connection refused".to_owned()), "network"),
        (Ok(SERVICE_ERROR.to_vec()), "service"),
        (Ok(OUTSIDE.to_vec()), "blank"),
        (Ok(SCHLOSSPLATZ.get(..2000).unwrap().to_vec()), "malformed"),
    ] {
        let dir = tempfile::tempdir().unwrap();
        let (core, admin) = plant(dir.path()).await;
        core.fetched.answer(answer);

        core.opt_in(&admin, &place()).await;

        let site = core.site_state(&admin).await;
        assert_eq!(site["optedIn"], json!(false), "{reason}");
        assert_eq!(site["load"], json!({ "state": "failed", "reason": reason }));
        let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
        assert_eq!(
            location,
            json!({ "latitude": 50.08, "longitude": 8.24 }),
            "{reason}"
        );
        let (status, _) = core.ask(&admin, get("/api/v1/site/aerial")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{reason}");
    }
}

#[tokio::test]
async fn a_failed_load_leaves_the_loaded_site_as_it_was() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;
    let (_, before) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    core.fetched.answer(Err("offline".to_owned()));

    // Re-centred on a place 40 m east of it.
    core.ask(
        &admin,
        send(
            "POST",
            "/api/v1/site/recentre",
            &json!({ "x": 40.0, "z": 0.0 }),
        ),
    )
    .await;
    core.site.finished().await;

    let site = core.site_state(&admin).await;
    assert_eq!(site["optedIn"], json!(true));
    assert_eq!(
        site["load"],
        json!({ "state": "failed", "reason": "network" })
    );
    let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(location, place());
    let (_, after) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    assert_eq!(after, before);
    let image = core
        .send(super::with_cookie(&admin, get("/api/v1/site/aerial")))
        .await;
    assert_eq!(image.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_second_load_while_one_runs_is_refused_and_opting_out_cancels_it() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let release = core.fetched.hold();

    let (status, _) = core
        .ask(&admin, send("PUT", "/api/v1/site", &place()))
        .await;
    assert_eq!(status, StatusCode::OK);
    let (again, body) = core
        .ask(&admin, send("PUT", "/api/v1/site", &place()))
        .await;
    assert_eq!(
        (again, &body["code"]),
        (StatusCode::CONFLICT, &json!("site.busy"))
    );
    let (status, _) = core.ask(&admin, delete("/api/v1/site")).await;
    assert_eq!(status, StatusCode::OK);
    release.send(()).unwrap();
    core.site.finished().await;

    // The answer that came after the opt-out is thrown away.
    let site = core.site_state(&admin).await;
    assert_eq!(
        (&site["optedIn"], &site["load"]),
        (&json!(false), &json!({ "state": "idle" }))
    );
    let image = core
        .send(super::with_cookie(&admin, get("/api/v1/site/aerial")))
        .await;
    assert_eq!(image.status(), StatusCode::NOT_FOUND);
    let stored = std::fs::read_dir(dir.path().join("site")).map_or(0, Iterator::count);
    assert_eq!(stored, 0);
}

#[tokio::test]
async fn opting_out_deletes_the_stored_image() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;

    core.ask(&admin, delete("/api/v1/site")).await;

    let (status, _) = core.ask(&admin, get("/api/v1/site/aerial")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert!(
        !dir.path().join("site").exists()
            || std::fs::read_dir(dir.path().join("site"))
                .unwrap()
                .next()
                .is_none()
    );
}

#[tokio::test]
async fn re_centring_stores_the_clicked_place_as_the_exact_position_and_loads_again() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;

    let (status, _) = core
        .ask(
            &admin,
            send(
                "POST",
                "/api/v1/site/recentre",
                &json!({ "x": 50.0, "z": -30.0 }),
            ),
        )
        .await;
    core.site.finished().await;

    assert_eq!(status, StatusCode::OK);
    let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
    // 50 m east and 30 m north of Schlossplatz.
    let (latitude, longitude) = (
        location["latitude"].as_f64().unwrap(),
        location["longitude"].as_f64().unwrap(),
    );
    assert!(
        (latitude - (50.0826 + 30.0 / 111_237.0)).abs() < 2e-6,
        "{location}"
    );
    assert!(
        (longitude - (8.2416 + 50.0 / 71_460.0)).abs() < 3e-6,
        "{location}"
    );
    assert_eq!(core.fetched.urls().len(), 2);
    assert_ne!(core.fetched.urls()[0], core.fetched.urls()[1]);
    assert_eq!(
        core.site_state(&admin).await["load"],
        json!({ "state": "idle" })
    );
}

#[tokio::test]
async fn re_centring_needs_an_opt_in_and_an_admin() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;
    let body = json!({ "x": 1.0, "z": 1.0 });

    let (status, refused) = core
        .ask(&admin, send("POST", "/api/v1/site/recentre", &body))
        .await;
    let (forbidden, _) = core
        .ask(&viewer, send("POST", "/api/v1/site/recentre", &body))
        .await;

    assert_eq!(
        (status, &refused["code"]),
        (StatusCode::CONFLICT, &json!("site.not-opted-in"))
    );
    assert_eq!(forbidden, StatusCode::FORBIDDEN);
    assert_eq!(core.fetched.urls().len(), 0);
}
