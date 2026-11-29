//! The meshes the engine keeps between calls (#932), building by building: a step re-meshes only
//! the buildings it changed, and the reads that answer during a drag, `pick` above all, which
//! hover calls on every pointer move, build none.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::sync::Arc;

use parry3d_f64::math::Vector;
use parry3d_f64::shape::TriMesh;

use crate::items::{self, Lying, Stood};
use crate::pick::Struck;
use crate::scene::{Building, Scene};
use crate::{Answer, Id, Mesh, Reading, reading};

/// What each building of a scene is drawn with.
#[derive(Clone, Debug, Default)]
pub struct Kept {
    buildings: BTreeMap<Id, Arc<Drawn>>,
}

/// One building's meshes and values, as `reading::whole` gives them, and its roof faces and walls
/// as one triangle mesh for rays.
#[derive(Debug)]
pub struct Drawn {
    pub reading: Reading,
    pub surfaces: Option<Surfaces>,
}

/// A building's roof faces and walls in one mesh with its bounding volumes, and whose each
/// triangle is.
pub struct Surfaces {
    pub mesh: TriMesh,
    /// By triangle: the roof face or wall it is of, its part, and which of the two.
    pub owners: Vec<(Id, Id, Struck)>,
}

impl fmt::Debug for Surfaces {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter
            .debug_struct("Surfaces")
            .field("triangles", &self.mesh.num_triangles())
            .field("owners", &self.owners)
            .finish()
    }
}

impl Kept {
    /// Every building of `scene`, each meshed.
    pub fn of(scene: &Scene) -> Self {
        Self::after(&[], scene)
    }

    /// Every building of `scene`: one that stands in a scene of `sources` as it is keeps what
    /// that scene's meshes drew of it, any other is meshed.
    pub fn after(sources: &[(&Scene, &Self)], scene: &Scene) -> Self {
        let buildings = scene.buildings.iter().map(|building| {
            let kept = sources.iter().find_map(|(source, kept)| {
                let was = source.buildings.iter().find(|was| was.id == building.id);

                was.filter(|was| *was == building)
                    .and_then(|_| kept.buildings.get(&building.id))
            });

            (
                building.id,
                kept.map_or_else(|| Arc::new(drawn(building)), Arc::clone),
            )
        });

        Self {
            buildings: buildings.collect(),
        }
    }

    pub fn drawn(&self, building: Id) -> Option<&Drawn> {
        self.buildings.get(&building).map(AsRef::as_ref)
    }

    /// Everything kept, as a host draws it from nothing.
    pub fn all(&self) -> Reading {
        let mut all = Reading::default();

        for drawn in self.buildings.values() {
            all.meshes.extend(drawn.reading.meshes.clone());
            all.derived.extend(drawn.reading.derived.clone());
        }

        all
    }
}

/// What turned the scene `before` into `after`, each with its kept meshes: the meshes and values
/// that differ, building by building.
pub fn between((before, then): (&Scene, &Kept), (after, now): (&Scene, &Kept)) -> Answer {
    let old: BTreeSet<Id> = before.ids().into_iter().collect();
    let new: BTreeSet<Id> = after.ids().into_iter().collect();
    let mut changed = Reading::default();
    let empty = Reading::default();

    for building in &after.buildings {
        let was = before.buildings.iter().find(|was| was.id == building.id);

        if was == Some(building) {
            continue;
        }

        let then = was
            .and_then(|was| then.drawn(was.id))
            .map_or(&empty, |drawn| &drawn.reading);
        let Some(now) = now.drawn(building.id).map(|drawn| &drawn.reading) else {
            continue;
        };

        // An element that stays while its mesh goes, as an edge whose wall does, is drawn
        // again as nothing.
        let gone = then.meshes.keys().filter(|id| new.contains(id));
        let gone = gone.filter(|id| !now.meshes.contains_key(id));

        changed.meshes.extend(gone.map(|&id| (id, Mesh::default())));
        changed.meshes.extend(
            now.meshes
                .iter()
                .filter(|(id, mesh)| then.meshes.get(id) != Some(mesh))
                .map(|(&id, mesh)| (id, mesh.clone())),
        );
        changed.derived.extend(
            now.derived
                .iter()
                .filter(|(id, value)| then.derived.get(id) != Some(value))
                .map(|(&id, value)| (id, value.clone())),
        );
    }

    Answer {
        created: new.difference(&old).copied().collect(),
        deleted: old.difference(&new).copied().collect(),
        changed,
        warnings: Vec::new(),
    }
}

/// `building` meshed.
fn drawn(building: &Building) -> Drawn {
    #[cfg(test)]
    MESHED.with(|meshed| meshed.set(meshed.get() + 1));

    let reading = reading::whole(building);
    let surfaces = surfaces(building, &reading);

    Drawn { reading, surfaces }
}

/// The roof faces and walls of `building` in `reading`, in one mesh; none where it has none.
fn surfaces(building: &Building, reading: &Reading) -> Option<Surfaces> {
    let (mut corners, mut triangles, mut owners) = (Vec::new(), Vec::new(), Vec::new());

    for (&id, mesh) in &reading.meshes {
        let Some((part, kind)) = owner(building, id) else {
            continue;
        };
        let first = u32::try_from(corners.len()).ok()?;

        corners.extend(
            mesh.positions
                .as_chunks::<3>()
                .0
                .iter()
                .map(|corner| Vector::from_array(corner.map(f64::from))),
        );

        for triangle in mesh.indices.as_chunks::<3>().0 {
            triangles.push(triangle.map(|corner| first + corner));
            owners.push((id, part, kind));
        }
    }

    let mesh = TriMesh::new(corners, triangles).ok()?;

    Some(Surfaces { mesh, owners })
}

/// The part whose roof face, wall or item the mesh `id` is, and which of them.
fn owner(building: &Building, id: Id) -> Option<(Id, Struck)> {
    let mut items = building.items.iter().filter_map(Stood::of);

    if let Some(stood) = items.find(|stood| stood.id == id) {
        return Some((stood.part, items::struck(&stood.object)));
    }

    let mut lain = building.items.iter().filter_map(Lying::of);

    if let Some(lying) = lain.find(|lying| lying.id == id) {
        return Some((lying.part, Struck::RoofItem));
    }

    // The last part over an edge, as its wall is the one drawn.
    building.parts.iter().rev().find_map(|part| {
        let faces = part.faces.iter().map(|face| face.id);
        let mut faces = faces.chain(part.fixed_faces.iter().map(|face| face.id));

        if faces.any(|face| face == id) {
            Some((part.id, Struck::Face))
        } else if part.wall_line.iter().any(|side| side.edge == id) {
            Some((part.id, Struck::Wall))
        } else {
            None
        }
    })
}

#[cfg(test)]
thread_local! {
    static MESHED: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
    static BUILT: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

/// How many buildings this thread has meshed.
#[cfg(test)]
pub fn meshed() -> usize {
    MESHED.with(std::cell::Cell::get)
}

/// How many polygons this thread has added to a mesh.
#[cfg(test)]
pub fn built() -> usize {
    BUILT.with(std::cell::Cell::get)
}

/// One more polygon added to a mesh.
#[cfg(test)]
pub fn build() {
    BUILT.with(|built| built.set(built.get() + 1));
}
