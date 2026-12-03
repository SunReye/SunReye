//! Occlusion bakes (ADR 35, spec #1043, #1051): an 8-bit grey PNG of 2048 by 2560, kept in the
//! data directory beside the car bodies under the scene's bake key, and deleted at a Save once no
//! kept version matches it.

use std::io::Write as _;

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use serde_json::json;
use sunreye_scene::Engine;

use super::viewers::login;
use super::{Core, HOME, from, get, problem, with_cookie};

/// A key no version has: 64 lowercase hex digits.
pub(super) const STRAY: &str = "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8";

/// A scene bake's dimensions, in texels: 2048² buildings above a 512² ground band (ADR 35, #1051).
pub(super) const SCENE_WIDTH: u32 = 2048;
pub(super) const SCENE_HEIGHT: u32 = 2560;

/// A PNG of `width` by `height` texels, `colour` the PNG colour type (0 grey, 2 RGB), 8 bits a
/// channel, all open sky.
pub(super) fn png(width: u32, height: u32, colour: u8) -> Vec<u8> {
    png_of(
        width,
        height,
        colour,
        &[],
        &inflating(width, height, colour),
    )
}

/// The zlib stream of `rows` rows of `width` texels, each led by filter type 0.
pub(super) fn inflating(width: u32, rows: u32, colour: u8) -> Vec<u8> {
    let channels = if colour == 2 { 3 } else { 1 };
    let mut raw = Vec::new();

    for _ in 0..rows {
        raw.push(0);
        raw.resize(raw.len() + width as usize * channels, 255);
    }

    let mut zlib = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::fast());

    zlib.write_all(&raw).unwrap();
    zlib.finish().unwrap()
}

/// A PNG with the header `width`, `height` and `colour` name, `extra` chunks (a type and its
/// data) after it, and `idat` as its image data; every checksum right.
pub(super) fn png_of(
    width: u32,
    height: u32,
    colour: u8,
    extra: &[(&[u8; 4], &[u8])],
    idat: &[u8],
) -> Vec<u8> {
    let chunk = |kind: &[u8; 4], data: &[u8]| {
        let mut crc = flate2::Crc::new();

        crc.update(kind);
        crc.update(data);

        let mut out = u32::try_from(data.len()).unwrap().to_be_bytes().to_vec();

        out.extend(kind);
        out.extend(data);
        out.extend(crc.sum().to_be_bytes());
        out
    };
    let mut header = width.to_be_bytes().to_vec();

    header.extend(height.to_be_bytes());
    header.extend([8, colour, 0, 0, 0]);

    let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();

    bytes.extend(chunk(b"IHDR", &header));

    for (kind, data) in extra {
        bytes.extend(chunk(kind, data));
    }

    bytes.extend(chunk(b"IDAT", idat));
    bytes.extend(chunk(b"IEND", &[]));
    bytes
}

pub(super) fn put(key: &str, body: Vec<u8>) -> Request<Body> {
    let request = Request::put(format!("/api/v1/occlusion-bakes/{key}"))
        .header(header::CONTENT_TYPE, "image/png")
        .body(Body::from(body))
        .unwrap();

    from(HOME, request)
}

/// The key of `document`'s bake, as the browser's engine computes it.
pub(super) fn key_of(document: &str) -> String {
    let mut engine = Engine::default();

    engine.load(document).unwrap();
    engine.bake_key().unwrap()
}

/// A document of one building `width` wide.
pub(super) fn drawn(width: f64) -> String {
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
    /// Uploads `body` as `key`'s bake as `who`; the status.
    pub(super) async fn upload_bake(&self, who: &str, key: &str, body: Vec<u8>) -> StatusCode {
        self.send(with_cookie(who, put(key, body))).await.status()
    }

    /// Whether the core serves a bake for `key` to `who`.
    pub(super) async fn has_bake(&self, who: &str, key: &str) -> bool {
        let uri = format!("/api/v1/occlusion-bakes/{key}");

        self.send(with_cookie(who, get(&uri))).await.status() == StatusCode::OK
    }
}

#[tokio::test]
async fn an_uploaded_bake_is_kept_beside_the_car_bodies_and_every_role_downloads_it() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;
    let bake = png(SCENE_WIDTH, SCENE_HEIGHT, 0);

    let stored = core.upload_bake(&admin, STRAY, bake.clone()).await;
    let read = core
        .send(with_cookie(
            &viewer,
            get(&format!("/api/v1/occlusion-bakes/{STRAY}")),
        ))
        .await;

    assert_eq!(stored, StatusCode::CREATED);
    assert_eq!(
        std::fs::read(dir.path().join("cars").join(format!("{STRAY}.scene.png"))).unwrap(),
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
async fn an_ancillary_chunk_such_as_the_atlas_fingerprint_is_admitted_and_kept_as_uploaded() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let fingerprint = png_of(
        SCENE_WIDTH,
        SCENE_HEIGHT,
        0,
        &[(b"tEXt", b"atlas\0deadbeef")],
        &inflating(SCENE_WIDTH, SCENE_HEIGHT, 0),
    );

    let stored = core.upload_bake(&admin, STRAY, fingerprint.clone()).await;

    assert_eq!(stored, StatusCode::CREATED);
    assert_eq!(
        std::fs::read(dir.path().join("cars").join(format!("{STRAY}.scene.png"))).unwrap(),
        fingerprint
    );
}

#[tokio::test]
async fn a_viewer_may_not_upload_and_no_bake_is_not_found() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.viewer(&admin, "grandma", "sunny days").await;
    let viewer = core.sign_in(login("grandma", "sunny days")).await;

    let refused = core
        .upload_bake(&viewer, STRAY, png(SCENE_WIDTH, SCENE_HEIGHT, 0))
        .await;
    let none = core
        .send(with_cookie(
            &admin,
            get(&format!("/api/v1/occlusion-bakes/{STRAY}")),
        ))
        .await;

    assert_eq!(refused, StatusCode::FORBIDDEN);
    assert!(!dir.path().join("cars").exists());
    assert_eq!(
        problem(none).await,
        (StatusCode::NOT_FOUND, "bake.none".to_owned())
    );
}

/// Uploads that are no grey PNG of the agreed size, each named.
fn malformed() -> [(&'static str, Vec<u8>); 10] {
    let mut truncated = png(SCENE_WIDTH, SCENE_HEIGHT, 0);

    truncated.truncate(20);

    let mut sum = png(SCENE_WIDTH, SCENE_HEIGHT, 0);
    let mut no_end = png(SCENE_WIDTH, SCENE_HEIGHT, 0);

    // The IHDR's last checksum byte, and the IEND chunk's 12 bytes.
    sum[32] ^= 1;
    no_end.truncate(no_end.len() - 12);

    let garbage = png_of(SCENE_WIDTH, SCENE_HEIGHT, 0, &[], b"not a deflate stream");
    let short = png_of(
        SCENE_WIDTH,
        SCENE_HEIGHT,
        0,
        &[],
        &inflating(SCENE_WIDTH, 10, 0),
    );

    [
        ("a JPEG", b"\xff\xd8\xff\xe0 not a png".to_vec()),
        ("cut inside the header", truncated),
        ("a wrong checksum", sum),
        ("IDAT that is no zlib stream", garbage),
        ("IDAT of ten rows", short),
        ("no IEND", no_end),
        ("old 1024 by 1024", png(1024, 1024, 0)),
        ("2048 by 2048", png(2048, 2048, 0)),
        ("512 by 512", png(512, 512, 0)),
        ("colour", png(SCENE_WIDTH, SCENE_HEIGHT, 2)),
    ]
}

#[tokio::test]
async fn bytes_that_are_no_grey_png_of_the_agreed_size_are_refused_and_nothing_stored() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;

    for (what, body) in malformed() {
        let response = core.send(with_cookie(&admin, put(STRAY, body))).await;

        assert_eq!(
            problem(response).await,
            (StatusCode::UNPROCESSABLE_ENTITY, "bake.file".to_owned()),
            "{what}"
        );
    }

    let large = core
        .send(with_cookie(&admin, put(STRAY, vec![0; 5 << 20])))
        .await;
    let key = core
        .send(with_cookie(
            &admin,
            put("not-a-key", png(SCENE_WIDTH, SCENE_HEIGHT, 0)),
        ))
        .await;

    assert_eq!(
        problem(large).await,
        (StatusCode::PAYLOAD_TOO_LARGE, "bake.size".to_owned())
    );
    assert_eq!(
        problem(key).await,
        (StatusCode::NOT_FOUND, "bake.none".to_owned())
    );
    assert!(!dir.path().join("cars").exists());
}

const FIRST: &str = "2026-11-01T00:00:00Z";
const SECOND: &str = "2026-11-02T00:00:00Z";

async fn save(core: &Core, admin: &str, from: &str, document: &str) {
    let body = json!({ "appliesFrom": from, "document": document });
    let (status, saved) = core
        .ask(admin, super::layout::send("PUT", "/api/v1/layout", &body))
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");
}

#[tokio::test]
async fn a_save_deletes_the_bakes_no_kept_version_matches_and_keeps_the_others() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let (first, second) = (drawn(4.0), drawn(6.0));
    let (kept_first, kept_second) = (key_of(&first), key_of(&second));

    save(&core, &admin, FIRST, &first).await;
    for key in [&kept_first, &kept_second, STRAY] {
        assert_eq!(
            core.upload_bake(&admin, key, png(SCENE_WIDTH, SCENE_HEIGHT, 0))
                .await,
            StatusCode::CREATED
        );
    }
    save(&core, &admin, SECOND, &second).await;

    // Both versions are kept, each with its bake; the stray one matches none.
    assert!(core.has_bake(&admin, &kept_first).await);
    assert!(core.has_bake(&admin, &kept_second).await);
    assert!(!core.has_bake(&admin, STRAY).await);
}

#[tokio::test]
async fn a_same_day_replace_keeps_the_bake_of_what_it_stores_and_drops_that_of_what_it_replaced() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let (old, new) = (drawn(4.0), drawn(6.0));
    let (old_key, new_key) = (key_of(&old), key_of(&new));

    save(&core, &admin, FIRST, &old).await;
    core.upload_bake(&admin, &old_key, png(SCENE_WIDTH, SCENE_HEIGHT, 0))
        .await;
    save(&core, &admin, FIRST, &new).await;
    core.upload_bake(&admin, &new_key, png(SCENE_WIDTH, SCENE_HEIGHT, 0))
        .await;
    // A Save that stores nothing prunes too, and keeps what a kept version matches.
    save(&core, &admin, FIRST, &new).await;

    assert!(!core.has_bake(&admin, &old_key).await);
    assert!(core.has_bake(&admin, &new_key).await);
}

#[tokio::test]
async fn a_bake_of_a_car_body_is_never_pruned_by_a_save() {
    let dir = tempfile::tempdir().unwrap();
    let (core, admin) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let cars = dir.path().join("cars");

    std::fs::create_dir_all(&cars).unwrap();
    std::fs::write(cars.join(format!("{STRAY}.glb")), b"glb").unwrap();
    std::fs::write(cars.join(format!("{STRAY}.body.png")), b"png").unwrap();
    save(&core, &admin, FIRST, &drawn(4.0)).await;

    assert!(cars.join(format!("{STRAY}.glb")).exists());
    assert!(cars.join(format!("{STRAY}.body.png")).exists());
}
