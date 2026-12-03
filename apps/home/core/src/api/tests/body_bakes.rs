//! A car body's occlusion bake (ADR 35 *Cars*, #1049): an 8-bit grey PNG of 512 by 512, its
//! darkening of itself and its patch on the ground, kept beside the body as `<id>.body.png`.

use axum::body::Body;
use axum::http::{Request, StatusCode, header};

use super::bakes::{SCENE_HEIGHT, SCENE_WIDTH, STRAY, png, png_of};
use super::cars::{embedded, upload};
use super::viewers::login;
use super::{Core, HOME, from, get, problem, with_cookie};

fn put(id: &str, body: Vec<u8>) -> Request<Body> {
    let request = Request::put(format!("/api/v1/car-bodies/{id}/occlusion-bake"))
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from(body))
        .unwrap();

    from(HOME, request)
}

/// The id of a body `admin` uploads.
async fn uploaded(core: &Core, admin: &str) -> String {
    let (status, body) = core.ask(admin, upload(Body::from(embedded()))).await;

    assert_eq!(status, StatusCode::CREATED, "{body}");
    body["id"].as_str().unwrap().to_owned()
}

#[tokio::test]
async fn a_bodys_bake_is_kept_beside_it_and_every_role_downloads_it() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;
    let id = uploaded(&core, &admin).await;
    let bake = png_of(
        512,
        512,
        0,
        &[(b"tEXt", b"sunreye-atlas\0beef")],
        &super::bakes::inflating(512, 512, 0),
    );

    let stored = core.send(with_cookie(&admin, put(&id, bake.clone()))).await;
    let read = core
        .send(with_cookie(
            &viewer,
            get(&format!("/api/v1/car-bodies/{id}/occlusion-bake")),
        ))
        .await;

    assert_eq!(stored.status(), StatusCode::CREATED);
    assert_eq!(
        std::fs::read(dir.path().join("cars").join(format!("{id}.body.png"))).unwrap(),
        bake
    );
    assert_eq!(read.status(), StatusCode::OK);
    assert_eq!(read.headers()[header::CONTENT_TYPE], "image/png");
    assert_eq!(
        axum::body::to_bytes(read.into_body(), 1 << 22)
            .await
            .unwrap(),
        bake
    );
}

#[tokio::test]
async fn a_bake_of_a_scenes_size_is_no_bodys_and_a_bodys_is_no_scenes() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let id = uploaded(&core, &admin).await;

    let scene_sized = core
        .send(with_cookie(
            &admin,
            put(&id, png(SCENE_WIDTH, SCENE_HEIGHT, 0)),
        ))
        .await;
    let body_sized = core.upload_bake(&admin, STRAY, png(512, 512, 0)).await;

    assert_eq!(
        problem(scene_sized).await,
        (StatusCode::UNPROCESSABLE_ENTITY, "bake.file".to_owned())
    );
    assert_eq!(body_sized, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(
        !dir.path()
            .join("cars")
            .join(format!("{id}.body.png"))
            .exists()
    );
}

#[tokio::test]
async fn no_body_takes_no_bake_a_viewer_uploads_none_and_none_stored_is_not_found() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;
    let id = uploaded(&core, &admin).await;

    let bodiless = core
        .send(with_cookie(&admin, put(STRAY, png(512, 512, 0))))
        .await;
    let refused = core
        .send(with_cookie(&viewer, put(&id, png(512, 512, 0))))
        .await;
    let none = core
        .send(with_cookie(
            &viewer,
            get(&format!("/api/v1/car-bodies/{id}/occlusion-bake")),
        ))
        .await;

    assert_eq!(
        problem(bodiless).await,
        (StatusCode::NOT_FOUND, "car.none".to_owned())
    );
    assert_eq!(refused.status(), StatusCode::FORBIDDEN);
    assert_eq!(
        problem(none).await,
        (StatusCode::NOT_FOUND, "bake.none".to_owned())
    );
}
