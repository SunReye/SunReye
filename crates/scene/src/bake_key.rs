//! The occlusion bake's key (ADR 35, *Occlusion bake*): SHA-256 over what a bake covers, the
//! engine's meshes, the modules placed and the neighbours shown, as lowercase hex.
//!
//! Every number goes in as little-endian bytes of its own width, every list after its length,
//! so the native and the WASM build hash alike and no two inputs run together. A change of this
//! layout changes every key: bump [`VERSION`] with it.

use sha2::{Digest, Sha256};

use crate::modules::{Carrier, Side};
use crate::{Derived, Mesh, Neighbour, Reading, Shown};

/// Domain tag and layout version, the hash's first bytes.
const VERSION: &[u8] = b"sunreye-occlusion-bake/3";

/// The key of the meshes of `scene`, its modules' places and the `Shown` ones of `neighbours`, the
/// others being outside a bake, and so are the car places' footprints: a parked car is outside it
/// (ADR 35). A module counts by where it lies and how big, not by id, wiring or type.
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

    let modules = module_records(scene);

    count(&mut hash, modules.len());

    for record in &modules {
        count(&mut hash, record.len());
        hash.update(record);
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

/// Each placed module as the bytes of its carrier and its corner and two sides, sorted: neither
/// the order of the document nor the ids a module has make a difference.
fn module_records(scene: &Reading) -> Vec<Vec<u8>> {
    let mut records = Vec::new();

    for value in scene.derived.values() {
        let Derived::Module {
            field,
            corner,
            across,
            up,
            ..
        } = value
        else {
            continue;
        };
        let mut record = scene
            .derived
            .get(field)
            .map_or_else(|| vec![2], carrier_bytes);

        for side in [corner, across, up] {
            match side {
                Some(at) => {
                    record.push(1);
                    record.extend(at.iter().flat_map(|part| part.to_le_bytes()));
                }
                None => record.push(0),
            }
        }

        records.push(record);
    }

    records.sort_unstable();

    records
}

fn carrier_bytes(field: &Derived) -> Vec<u8> {
    let Derived::ModuleField { carrier, .. } = field else {
        return vec![2];
    };

    match carrier {
        Carrier::RoofFace { part, face } => {
            [&[0][..], &part.0.to_le_bytes(), &face.0.to_le_bytes()].concat()
        }
        Carrier::BalconyRailing {
            part,
            balcony,
            side,
        } => {
            let side = match side {
                Side::Front => 0,
                Side::Left => 1,
                Side::Right => 2,
            };

            [
                &[1][..],
                &part.0.to_le_bytes(),
                &balcony.0.to_le_bytes(),
                &[side],
            ]
            .concat()
        }
    }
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
