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
    assert_eq!(
        (&frame["licence"], &frame["licenceUrl"]),
        (
            &json!("Datenlizenz Deutschland – Zero – Version 2.0"),
            &json!("https://www.govdata.de/dl-de/zero-2-0")
        )
    );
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
        // The plant had no location before: it has none after, not the typed place rounded.
        let (status, _) = core.ask(&admin, get("/api/v1/location")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{reason}");
        let (status, _) = core.ask(&admin, get("/api/v1/site/aerial")).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{reason}");
    }
}

#[tokio::test]
async fn a_failed_first_opt_in_puts_back_the_location_stored_before_it_and_tells_the_weather_nothing()
 {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let frankfurt = json!({ "latitude": 50.1106, "longitude": 8.6821 });
    core.ask(&admin, send("PUT", "/api/v1/location", &frankfurt))
        .await;
    let mut followers = core.location.watch();
    followers.mark_unchanged();
    core.fetched.answer(Err("offline".to_owned()));

    core.opt_in(&admin, &place()).await;

    let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(location, json!({ "latitude": 50.11, "longitude": 8.68 }));
    // What the weather and the forecasts follow was never the place typed.
    assert!(!followers.has_changed().unwrap());
    let (_, log) = core.ask(&admin, get("/api/v1/changes")).await;
    assert!(!log.to_string().contains("50.0826"), "{log}");
}

#[tokio::test]
async fn the_weather_follows_the_new_place_once_its_load_succeeded() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let mut followers = core.location.watch();
    followers.mark_unchanged();

    core.opt_in(&admin, &place()).await;

    assert!(followers.has_changed().unwrap());
    let followed = *followers.borrow();
    assert_eq!(
        followed.map(|at| (at.latitude, at.longitude)),
        Some((50.08, 8.24))
    );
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
async fn opting_out_leaves_the_occlusion_bakes() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    let key = super::bakes::STRAY;
    core.opt_in(&admin, &place()).await;
    core.upload_bake(
        &admin,
        key,
        super::bakes::png(super::bakes::SCENE_WIDTH, super::bakes::SCENE_HEIGHT, 0),
    )
    .await;

    core.ask(&admin, delete("/api/v1/site")).await;

    assert!(core.has_bake(&admin, key).await);
    assert!(
        !dir.path()
            .join("site")
            .join(format!("{key}.scene.png"))
            .exists()
    );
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

fn reload() -> axum::http::Request<axum::body::Body> {
    send("POST", "/api/v1/site/reload", &json!({}))
}

#[tokio::test]
async fn reloading_fetches_the_same_square_again_and_replaces_the_image_when_it_succeeds() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;
    let first = core.site_state(&admin).await["loadedAt"].clone();
    core.set_clock(std::time::UNIX_EPOCH + std::time::Duration::from_hours(498_408));

    let (status, site) = core.ask(&admin, reload()).await;
    core.site.finished().await;

    assert_eq!(status, StatusCode::OK, "{site}");
    assert_eq!(site["load"]["state"], json!("running"));
    let urls = core.fetched.urls();
    assert_eq!(urls.len(), 2);
    assert_eq!(urls[0], urls[1]);
    let after = core.site_state(&admin).await;
    assert_eq!(after["load"], json!({ "state": "idle" }));
    assert_ne!(after["loadedAt"], first, "{after}");
    // The position was not written again: the change log holds the opt-in's one entry.
    let (_, log) = core.ask(&admin, get("/api/v1/changes")).await;
    let entries = log["changes"].as_array().unwrap();
    assert_eq!(
        entries
            .iter()
            .filter(|entry| entry["subject"] == json!("location"))
            .count(),
        1,
        "{log}"
    );
}

#[tokio::test]
async fn a_reload_that_fails_keeps_the_stored_image_and_says_why() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;
    let before = core.site_state(&admin).await["loadedAt"].clone();
    let (_, frame) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    core.set_clock(std::time::UNIX_EPOCH + std::time::Duration::from_hours(498_408));
    core.fetched.answer(Err("offline".to_owned()));

    core.ask(&admin, reload()).await;
    core.site.finished().await;

    let site = core.site_state(&admin).await;
    assert_eq!(site["optedIn"], json!(true));
    assert_eq!(
        site["load"],
        json!({ "state": "failed", "reason": "network" })
    );
    assert_eq!(site["loadedAt"], before);
    let (status, after) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    assert_eq!((status, after), (StatusCode::OK, frame));
    let (_, location) = core.ask(&admin, get("/api/v1/location")).await;
    assert_eq!(location, place());
}

#[tokio::test]
async fn only_an_opted_in_admin_reloads_and_never_while_a_load_runs() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;

    let (status, refused) = core.ask(&admin, reload()).await;
    let (forbidden, _) = core.ask(&viewer, reload()).await;

    assert_eq!(
        (status, &refused["code"]),
        (StatusCode::CONFLICT, &json!("site.not-opted-in"))
    );
    assert_eq!(forbidden, StatusCode::FORBIDDEN);
    assert_eq!(core.fetched.urls().len(), 0);

    let release = core.fetched.hold();
    core.ask(&admin, send("PUT", "/api/v1/site", &place()))
        .await;
    let (busy, body) = core.ask(&admin, reload()).await;
    release.send(()).unwrap();
    core.site.finished().await;

    assert_eq!(
        (busy, &body["code"]),
        (StatusCode::CONFLICT, &json!("site.busy"))
    );
}

#[tokio::test]
async fn a_backup_leaves_the_site_folder_out_and_a_restored_home_shows_its_site_as_not_loaded() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = plant(dir.path()).await;
    core.opt_in(&admin, &place()).await;
    let (status, _) = core
        .ask(
            &admin,
            send("POST", "/api/v1/backups", &json!({ "name": "site.tar" })),
        )
        .await;
    assert_eq!(status, StatusCode::CREATED);
    let file = dir.path().join("share").join("site.tar");
    let bytes = std::fs::read(&file).unwrap();
    let marker = SCHLOSSPLATZ.get(1000..1032).unwrap();
    assert!(!bytes.windows(marker.len()).any(|window| window == marker));
    assert!(!bytes.windows(11).any(|window| window == b"aerial.json"));
    // A Home restored over a data directory that holds fetched files shows none of them.
    let restored = dir.path().join("restored");
    std::fs::create_dir_all(restored.join("site")).unwrap();
    std::fs::write(restored.join("site").join("aerial-1.jpg"), SCHLOSSPLATZ).unwrap();

    crate::backup::restore(&file, &restored).unwrap();

    assert!(!restored.join("site").exists());
    let core = Core::open(&restored.join(STORE)).await;
    let admin = core
        .sign_in(super::post("/api/v1/login", "correct horse"))
        .await;
    let site = core.site_state(&admin).await;
    assert_eq!(site["optedIn"], json!(true));
    assert_eq!(site["load"], json!({ "state": "idle" }));
    assert!(site.get("loadedAt").is_none(), "{site}");
    let (status, _) = core.ask(&admin, get("/api/v1/site/aerial/frame")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(core.fetched.urls(), Vec::<String>::new());
    // The load is offered again, and fetches on the admin's word alone.
    core.ask(&admin, reload()).await;
    core.site.finished().await;
    assert_eq!(core.fetched.urls().len(), 1);
    assert!(core.site_state(&admin).await.get("loadedAt").is_some());
}
