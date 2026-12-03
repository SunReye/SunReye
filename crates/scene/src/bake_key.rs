//! The occlusion bake's key (ADR 35, *Occlusion bake*): SHA-256 over what a bake covers, the
//! engine's meshes and the neighbours shown, as lowercase hex.
//!
//! Every number goes in as little-endian bytes of its own width, every list after its length,
//! so the native and the WASM build hash alike and no two inputs run together. A change of this
//! layout changes every key: bump [`VERSION`] with it.

use sha2::{Digest, Sha256};

use crate::{Derived, Mesh, Neighbour, Reading, Shown};

/// Domain tag and layout version, the hash's first bytes.
const VERSION: &[u8] = b"sunreye-occlusion-bake/1";

/// The key of the meshes of `scene` and the `Shown` ones of `neighbours`, the others being outside
/// a bake, and so being the car places' footprints: a parked car is outside it (ADR 35).
pub fn of(scene: &Reading, neighbours: &[Neighbour]) -> String {
    let mut hash = Sha256::new();
    let meshes: Vec<_> = scene
        .meshes
        .iter()
        .filter(|(id, _)| !matches!(scene.derived.get(id), Some(Derived::CarPlace { .. })))
        .collect();

    hash.update(VERSION);
    count(&mut hash, meshes.len());

    for (id, mesh) in meshes {
        hash.update(id.0.to_le_bytes());
        mesh_into(&mut hash, mesh);
    }

    let mut shown: Vec<&Neighbour> = neighbours
        .iter()
        .filter(|neighbour| neighbour.shown == Shown::Shown)
        .collect();

    // The host may hand them in any order; a neighbour's id only orders them.
    shown.sort_by(|a, b| a.id.cmp(&b.id));
    count(&mut hash, shown.len());

    for neighbour in shown {
        neighbour_into(&mut hash, neighbour);
    }

    hash.finalize()
        .iter()
        .flat_map(|byte| [byte >> 4, byte & 15])
        .filter_map(|nibble| char::from_digit(u32::from(nibble), 16))
        .collect()
}

fn neighbour_into(hash: &mut Sha256, neighbour: &Neighbour) {
    count(hash, neighbour.faces.len());

    for face in &neighbour.faces {
        count(hash, face.len());

        for at in face.iter().flatten() {
            hash.update(at.to_le_bytes());
        }
    }
}

fn mesh_into(hash: &mut Sha256, mesh: &Mesh) {
    count(hash, mesh.positions.len());

    for at in &mesh.positions {
        hash.update(at.to_le_bytes());
    }

    count(hash, mesh.indices.len());

    for corner in &mesh.indices {
        hash.update(corner.to_le_bytes());
    }

    match &mesh.tint {
        Some(tint) => {
            hash.update([1]);
            count(hash, tint.len());
            hash.update(tint.as_bytes());
        }
        None => hash.update([0]),
    }

    count(hash, mesh.finishes.len());

    for run in &mesh.finishes {
        // The finish by its serialised name, which a host reads, so it is stable.
        let name = serde_json::to_string(&run.finish).unwrap_or_default();

        count(hash, name.len());
        hash.update(name.as_bytes());
        hash.update(run.count.to_le_bytes());
    }
}

/// A length, as 64 bits whatever the target's pointer width.
fn count(hash: &mut Sha256, length: usize) {
    hash.update(u64::try_from(length).unwrap_or(u64::MAX).to_le_bytes());
}
