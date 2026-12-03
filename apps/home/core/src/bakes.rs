//! Occlusion bakes (ADR 35, spec #1043, #1051): the grey PNG a browser baked of a saved scene,
//! or of a car body (ADR 35 *Cars*).
//!
//! A scene's is 8 bits and 2048 by 2560 (the buildings' 2048² atlas above a 2048×512 band holding
//! the ground's 512² map), kept in the car bodies' directory (ADR 20) as `<key>.scene.png` under
//! the key the scene's meshes give it. A body's is 512 by 512, its darkening of itself and its
//! patch on the ground, kept beside it as `<id>.body.png`. The admin's browser uploads them; every
//! role downloads them.
//!
//! A bake is derived data, never fetched, so it lives with the car bodies and not in `site`
//! (ADR 33): a backup carries it, a restore brings it back and opting out of the site leaves it.
//! A Save deletes the bakes no kept version matches.

use std::collections::BTreeSet;
use std::io::ErrorKind;
use std::path::PathBuf;
use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use sunreye_scene::{Engine, Neighbour};
use utoipa_axum::router::OpenApiRouter;
use utoipa_axum::routes;

use crate::api::{Code, INTERNAL, Problem, ProblemDetails, internal};
use crate::cars::{capped, is_digest};
use crate::layout::Layouts;

/// The largest upload, in bytes: a 2048 by 2560 grey PNG compresses to about a megabyte.
const MAX: usize = 4 * 1024 * 1024;
const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
/// A scene's bake's file name ends so, after its key; a car body's own files end otherwise.
pub const SCENE_SUFFIX: &str = ".scene.png";
/// A car body's bake's file name ends so, after the body's id.
pub const BODY_SUFFIX: &str = ".body.png";

/// What a bake is of: its map's width and height in texels, and how its file name ends.
#[derive(Debug, Clone, Copy)]
struct Kind {
    width: u32,
    height: u32,
    suffix: &'static str,
}

const SCENE: Kind = Kind {
    width: 2048,
    height: 2560,
    suffix: SCENE_SUFFIX,
};
const BODY: Kind = Kind {
    width: 512,
    height: 512,
    suffix: BODY_SUFFIX,
};

const FILE: Problem = Problem {
    status: StatusCode::UNPROCESSABLE_ENTITY,
    code: Code::BakeFile,
};
const SIZE: Problem = Problem {
    status: StatusCode::PAYLOAD_TOO_LARGE,
    code: Code::BakeSize,
};
const NONE: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::BakeNone,
};
const NO_BODY: Problem = Problem {
    status: StatusCode::NOT_FOUND,
    code: Code::CarNone,
};

/// The occlusion bakes, in the car bodies' directory.
#[derive(Debug, Clone)]
pub struct OcclusionBakes {
    dir: Arc<PathBuf>,
}

impl OcclusionBakes {
    /// Bakes kept in `dir`, created on the first upload.
    #[must_use]
    pub const fn new(dir: Arc<PathBuf>) -> Self {
        Self { dir }
    }

    /// Uploading is the admin's; reading is a viewer's, who sees the scene.
    pub fn routes() -> OpenApiRouter<crate::api::App> {
        OpenApiRouter::new()
            .routes(routes!(download_bake, upload_bake))
            .routes(routes!(download_body_bake, upload_body_bake))
    }

    fn path(&self, kind: Kind, id: &str) -> PathBuf {
        self.dir.join(format!("{id}{}", kind.suffix))
    }

    /// The bake of `kind` stored under `id`, or why not.
    async fn read(&self, kind: Kind, id: &str) -> Response {
        if !is_digest(id) {
            return NONE.into_response();
        }

        let path = self.path(kind, id);

        match tokio::task::spawn_blocking(move || std::fs::read(path)).await {
            Ok(Ok(bytes)) => ([(header::CONTENT_TYPE, "image/png")], bytes).into_response(),
            Ok(Err(e)) if e.kind() == ErrorKind::NotFound => NONE.into_response(),
            _ => INTERNAL.into_response(),
        }
    }

    /// Stores `request` as the bake of `kind` under `id`, once it is one.
    async fn write(&self, kind: Kind, id: &str, request: Body) -> Result<StatusCode, Problem> {
        let bytes = capped(request, MAX, SIZE).await?;

        check(&bytes, kind.width, kind.height)?;

        let (dir, path) = (Arc::clone(&self.dir), self.path(kind, id));

        tokio::task::spawn_blocking(move || {
            std::fs::create_dir_all(&*dir)?;

            let part = path.with_extension("part");

            std::fs::write(&part, bytes)?;
            std::fs::rename(part, path)
        })
        .await
        .map_err(internal)?
        .map_err(internal)?;

        Ok(StatusCode::CREATED)
    }

    /// Deletes every bake whose key no kept layout version gives: the key of each version's
    /// document with the shown neighbours (ADR 35), computed as the browser computes it. A
    /// version without a document the engine reads has no bake to keep.
    ///
    /// # Errors
    /// The versions or the directory cannot be read, or a file cannot be deleted.
    pub async fn prune(&self, layouts: &Layouts) -> std::io::Result<()> {
        let documents: Vec<String> = layouts
            .versions()
            .await
            .map_err(std::io::Error::other)?
            .into_iter()
            .filter_map(|version| version.document)
            .collect();
        let dir = Arc::clone(&self.dir);

        tokio::task::spawn_blocking(move || {
            let keys = keys(&documents, &neighbours());

            delete_but(&dir, &keys)
        })
        .await
        .map_err(std::io::Error::other)?
    }
}

/// The official neighbours shown, which a bake covers (ADR 33, ADR 35). The site context does not
/// load its neighbours yet, so none is shown: when it does, this is the one place that hands them,
/// the same list the browser's engine is given.
const fn neighbours() -> Vec<Neighbour> {
    Vec::new()
}

/// The key of each document the engine reads, with `neighbours` around it.
fn keys(documents: &[String], neighbours: &[Neighbour]) -> BTreeSet<String> {
    documents
        .iter()
        .filter_map(|document| {
            let mut engine = Engine::default();

            engine.load(document).ok()?;
            engine.surround(neighbours.to_vec());
            engine.bake_key().ok()
        })
        .collect()
}

/// Deletes the bakes in `dir` whose key is not in `keep`; other files stay.
fn delete_but(dir: &std::path::Path, keep: &BTreeSet<String>) -> std::io::Result<()> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };

    for entry in entries {
        let name = entry?.file_name().to_string_lossy().into_owned();

        if let Some(key) = name.strip_suffix(SCENE_SUFFIX).filter(|key| is_digest(key))
            && !keep.contains(key)
        {
            std::fs::remove_file(dir.join(&name))?;
        }
    }

    Ok(())
}

/// The occlusion bake of the scene whose key is given.
#[utoipa::path(get, path = "/api/v1/occlusion-bakes/{key}",
    params(("key" = String, Path, description = "The scene's bake key: 64 lowercase hex digits")),
    responses(
        (status = 200, body = Vec<u8>, content_type = "image/png"),
        (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
    ),
)]
async fn download_bake(State(bakes): State<OcclusionBakes>, Path(key): Path<String>) -> Response {
    bakes.read(SCENE, &key).await
}

/// Stores the bake of the scene whose key is given: an 8-bit grey PNG of 2048 by 2560, at most
/// 4 MB, the bytes as they are. The same key twice is one file.
#[utoipa::path(put, path = "/api/v1/occlusion-bakes/{key}",
    params(("key" = String, Path, description = "The scene's bake key: 64 lowercase hex digits")),
    request_body(content = Vec<u8>, content_type = "image/png"),
    responses(
        (status = 201, description = "Stored"),
        (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
    ),
)]
async fn upload_bake(
    State(bakes): State<OcclusionBakes>,
    Path(key): Path<String>,
    request: Body,
) -> Result<StatusCode, Problem> {
    if !is_digest(&key) {
        return Err(NONE);
    }

    bakes.write(SCENE, &key, request).await
}

/// The occlusion bake of the uploaded car body whose id is given (ADR 35 *Cars*).
#[utoipa::path(get, path = "/api/v1/car-bodies/{id}/occlusion-bake",
    params(("id" = String, Path, description = "The body's SHA-256 in hex")),
    responses(
        (status = 200, body = Vec<u8>, content_type = "image/png"),
        (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
    ),
)]
async fn download_body_bake(
    State(bakes): State<OcclusionBakes>,
    Path(id): Path<String>,
) -> Response {
    bakes.read(BODY, &id).await
}

/// Stores the occlusion bake of the uploaded car body whose id is given: an 8-bit grey PNG of
/// 512 by 512, at most 4 MB, the bytes as they are. A body not uploaded takes none.
#[utoipa::path(put, path = "/api/v1/car-bodies/{id}/occlusion-bake",
    params(("id" = String, Path, description = "The body's SHA-256 in hex")),
    request_body(content = Vec<u8>, content_type = "image/png"),
    responses(
        (status = 201, description = "Stored"),
        (status = "4XX", body = ProblemDetails, content_type = "application/problem+json"),
    ),
)]
async fn upload_body_bake(
    State(bakes): State<OcclusionBakes>,
    Path(id): Path<String>,
    request: Body,
) -> Result<StatusCode, Problem> {
    let body = crate::cars::file(&bakes.dir, &id);
    let uploaded = is_digest(&id)
        && tokio::task::spawn_blocking(move || body.is_file())
            .await
            .map_err(internal)?;

    if !uploaded {
        return Err(NO_BODY);
    }

    bakes.write(BODY, &id, request).await
}

/// A PNG that decodes: its chunks follow one another with their checksums to an `IEND` that ends
/// the file, its `IHDR` is first and says `width` by `height` at 8 bits of grey, and its `IDAT`s
/// inflate to `height` filtered rows of `width` texels. Ancillary chunks, a `tEXt` holding the
/// atlas's fingerprint (#1047) among them, are admitted, and the bytes are kept as they are.
fn check(bytes: &[u8], width: u32, height: u32) -> Result<(), Problem> {
    let mut rest = bytes.strip_prefix(SIGNATURE).ok_or(FILE)?;
    let (mut header, mut data, mut ended) = (None, Vec::new(), false);

    while !rest.is_empty() {
        if ended {
            return Err(FILE);
        }

        let (kind, body, after) = chunk(rest).ok_or(FILE)?;

        match (&kind, header.is_some()) {
            (b"IHDR", false) => header = Some(body.to_vec()),
            (b"IHDR", true) | (_, false) => return Err(FILE),
            (b"IDAT", true) => data.extend_from_slice(body),
            (b"IEND", true) => ended = true,
            _ => {}
        }

        rest = after;
    }

    let grey = header.as_deref().is_some_and(|header| {
        let word = |at: usize| {
            header
                .get(at..at + 4)
                .and_then(|four| four.try_into().ok())
                .map(u32::from_be_bytes)
        };

        // 8 bits, colour type 0 (grey), compression and filter 0, no interlace.
        header.len() == 13
            && word(0) == Some(width)
            && word(4) == Some(height)
            && header.get(8..) == Some(&[8, 0, 0, 0, 0])
    });

    if grey && ended && decodes(&data, width, height) {
        Ok(())
    } else {
        Err(FILE)
    }
}

/// The first chunk of `bytes`: its type, its data and what follows, its CRC checked.
fn chunk(bytes: &[u8]) -> Option<([u8; 4], &[u8], &[u8])> {
    let length = usize::try_from(u32::from_be_bytes(bytes.get(..4)?.try_into().ok()?)).ok()?;
    let kind: [u8; 4] = bytes.get(4..8)?.try_into().ok()?;
    let end = 8_usize.checked_add(length)?;
    let body = bytes.get(8..end)?;
    let sum = u32::from_be_bytes(bytes.get(end..end.checked_add(4)?)?.try_into().ok()?);
    let mut crc = flate2::Crc::new();

    crc.update(&kind);
    crc.update(body);

    (crc.sum() == sum).then_some((kind, body, bytes.get(end + 4..)?))
}

/// Whether `zlib` inflates to exactly the rows of a bake, each led by a filter type 0 to 4. It
/// reads no further than that, so a small file that inflates to gigabytes costs nothing.
fn decodes(zlib: &[u8], width: u32, height: u32) -> bool {
    use std::io::Read as _;

    let row = usize::try_from(width).unwrap_or(0) + 1;
    let bytes = row * usize::try_from(height).unwrap_or(0);
    let mut inflated = Vec::with_capacity(bytes);
    let read = flate2::read::ZlibDecoder::new(zlib)
        .take(u64::try_from(bytes).unwrap_or(0) + 1)
        .read_to_end(&mut inflated);

    read.is_ok()
        && inflated.len() == bytes
        && inflated
            .chunks(row)
            .all(|row| row.first().is_some_and(|&filter| filter <= 4))
}
