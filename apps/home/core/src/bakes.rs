//! Occlusion bakes (ADR 35, spec #1043): the grey PNG a browser baked of a saved scene.
//!
//! Each is 8 bits and 1024 by 1024, kept in the car bodies' directory (ADR 20) as
//! `<key>.scene.png` under the key the scene's meshes give it. The admin's browser uploads it;
//! every role downloads it.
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
use crate::cars::capped;
use crate::layout::Layouts;

/// The largest upload, in bytes: a 1024 by 1024 grey PNG is about a megabyte.
const MAX: usize = 4 * 1024 * 1024;
/// The side of a bake, in texels.
const SIDE: u32 = 1024;
const SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
/// A bake's file name ends so, after its key; a car body's own files end otherwise.
pub const SUFFIX: &str = ".scene.png";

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
        OpenApiRouter::new().routes(routes!(download_bake, upload_bake))
    }

    fn path(&self, key: &str) -> PathBuf {
        self.dir.join(format!("{key}{SUFFIX}"))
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

        if let Some(key) = name.strip_suffix(SUFFIX).filter(|key| is_key(key))
            && !keep.contains(key)
        {
            std::fs::remove_file(dir.join(&name))?;
        }
    }

    Ok(())
}

/// A key: 64 lowercase hex digits.
fn is_key(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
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
    if !is_key(&key) {
        return NONE.into_response();
    }

    let path = bakes.path(&key);

    match tokio::task::spawn_blocking(move || std::fs::read(path)).await {
        Ok(Ok(bytes)) => ([(header::CONTENT_TYPE, "image/png")], bytes).into_response(),
        Ok(Err(e)) if e.kind() == ErrorKind::NotFound => NONE.into_response(),
        _ => INTERNAL.into_response(),
    }
}

/// Stores the bake of the scene whose key is given: an 8-bit grey PNG of 1024 by 1024, at most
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
    if !is_key(&key) {
        return Err(NONE);
    }

    let bytes = capped(request, MAX)
        .await
        .map_err(|e| if e.code == Code::CarSize { SIZE } else { e })?;

    check(&bytes)?;

    let (dir, path) = (Arc::clone(&bakes.dir), bakes.path(&key));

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

/// A PNG that decodes: its chunks follow one another with their checksums to an `IEND` that ends
/// the file, its `IHDR` is first and says 1024 by 1024 at 8 bits of grey, and its `IDAT`s inflate
/// to one filtered row of 1024 texels after another. Ancillary chunks, a `tEXt` holding the
/// atlas's fingerprint (#1047) among them, are admitted, and the bytes are kept as they are.
fn check(bytes: &[u8]) -> Result<(), Problem> {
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
            && word(0) == Some(SIDE)
            && word(4) == Some(SIDE)
            && header.get(8..) == Some(&[8, 0, 0, 0, 0])
    });

    if grey && ended && decodes(&data) {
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
fn decodes(zlib: &[u8]) -> bool {
    use std::io::Read as _;

    let row = usize::try_from(SIDE).unwrap_or(0) + 1;
    let size = row * usize::try_from(SIDE).unwrap_or(0);
    let mut inflated = Vec::with_capacity(size);
    let read = flate2::read::ZlibDecoder::new(zlib)
        .take(u64::try_from(size).unwrap_or(0) + 1)
        .read_to_end(&mut inflated);

    read.is_ok()
        && inflated.len() == size
        && inflated
            .chunks(row)
            .all(|row| row.first().is_some_and(|&filter| filter <= 4))
}
