//! The `site` folder of the core's data (ADR 33): what was fetched, as files outside the database,
//! written by the site context alone. A backup leaves it out.

use std::io::ErrorKind;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sunreye_site::{AerialImage, Service};
use utoipa::ToSchema;

/// What the folder keeps about the stored image, beside its file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Meta {
    pub width: u32,
    pub height: u32,
    pub corners: [[f64; 2]; 4],
    pub credit: String,
    pub licence: String,
    pub licence_url: String,
    /// When it was fetched, Unix seconds.
    pub loaded: u64,
    /// The image's file under the folder: one per load, so a new one never replaces a file a
    /// reader has open.
    pub file: String,
}

/// Where an aerial image lies in the scene and where it came from, as the API serves it.
#[derive(Debug, Clone, PartialEq, Serialize, ToSchema)]
#[serde(rename_all = "camelCase")]
pub struct AerialFrame {
    pub width: u32,
    pub height: u32,
    /// The top left, top right, bottom right and bottom left corners in scene metres `[x, z]`:
    /// +x east, −z true north. The image is laid out by them and never resampled.
    pub corners: [[f64; 2]; 4],
    /// The credit line of the image's source, from the region list.
    pub credit: String,
    /// The licence's name and where it is published, from the region list.
    pub licence: String,
    pub licence_url: String,
}

impl From<Meta> for AerialFrame {
    fn from(meta: Meta) -> Self {
        Self {
            width: meta.width,
            height: meta.height,
            corners: meta.corners,
            credit: meta.credit,
            licence: meta.licence,
            licence_url: meta.licence_url,
        }
    }
}

/// The folder, and the lock that keeps a late load from writing after the admin opted out.
#[derive(Debug, Clone)]
pub struct Files {
    dir: Arc<PathBuf>,
    lock: Arc<Mutex<()>>,
}

const META: &str = "aerial.json";

impl Files {
    #[must_use]
    pub fn new(dir: PathBuf) -> Self {
        Self {
            dir: Arc::new(dir),
            lock: Arc::default(),
        }
    }

    /// What is kept about the stored image, if there is one.
    #[must_use]
    pub fn meta(&self) -> Option<Meta> {
        serde_json::from_slice(&std::fs::read(self.dir.join(META)).ok()?).ok()
    }

    /// The stored image's bytes and what is kept about it.
    #[must_use]
    pub fn image(&self) -> Option<(Meta, Vec<u8>)> {
        let meta = self.meta()?;
        let bytes = std::fs::read(self.dir.join(&meta.file)).ok()?;
        Some((meta, bytes))
    }

    /// Stores `image` as the aerial image, replacing the last one, unless `cancelled` says the
    /// admin opted out; then nothing is written.
    ///
    /// # Errors
    /// The folder cannot be written. `Ok(false)` when cancelled.
    pub fn store(
        &self,
        image: &AerialImage,
        source: &Service,
        at: SystemTime,
        cancelled: impl FnOnce() -> bool,
    ) -> std::io::Result<bool> {
        let _held = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        if cancelled() {
            return Ok(false);
        }
        crate::startup::private(&self.dir)?;
        let loaded = at.duration_since(UNIX_EPOCH).unwrap_or_default().as_secs();
        let file = format!("aerial-{loaded}.jpg");
        let old = self.meta().map(|meta| meta.file);
        write(&self.dir.join(&file), &image.jpeg)?;
        let meta = Meta {
            width: image.width,
            height: image.height,
            corners: image.corners,
            credit: source.credit.to_owned(),
            licence: source.licence.to_owned(),
            licence_url: source.licence_url.to_owned(),
            loaded,
            file: file.clone(),
        };
        // The meta goes last and in one rename: a reader sees the old pair or the new.
        write(&self.dir.join(META), &serde_json::to_vec(&meta)?)?;
        if let Some(old) = old.filter(|old| *old != file) {
            remove(&self.dir.join(old))?;
        }
        Ok(true)
    }

    /// Deletes everything fetched; the admin opted out. A load that is writing finishes first.
    ///
    /// # Errors
    /// The folder cannot be removed.
    pub fn clear(&self) -> std::io::Result<()> {
        let _held = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        match std::fs::remove_dir_all(&*self.dir) {
            Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        }
    }
}

/// Writes `bytes` to `path` through a temporary file, so the file is whole or absent.
fn write(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write as _;
    use std::os::unix::fs::OpenOptionsExt as _;
    let temporary = path.with_extension("tmp");
    let mut file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .mode(0o600)
        .open(&temporary)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    std::fs::rename(temporary, path)
}

fn remove(path: &std::path::Path) -> std::io::Result<()> {
    match std::fs::remove_file(path) {
        Err(e) if e.kind() != ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}
