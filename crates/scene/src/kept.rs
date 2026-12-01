//! The meshes the engine keeps between calls (#932), building by building: a step re-meshes only
//! the buildings it changed, and the reads that answer during a drag, `pick` above all, which
//! hover calls on every pointer move, build none.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::sync::Arc;

use parry3d_f64::math::Vector;
use parry3d_f64::shape::TriMesh;

use crate::ground::OnGround;
use crate::items::{self, Lying, Stood};
use crate::modules::ModuleType;
use crate::modules::held::{self, Holding};
use crate::pick::Struck;
use crate::scene::{Building, RoofKind, Scene};
use crate::{Answer, Derived, Id, Mesh, Reading, lines, reading};

/// What each building of a scene, and each thing on its ground, is drawn with.
#[derive(Clone, Debug, Default)]
pub struct Kept {
    buildings: BTreeMap<Id, Arc<Drawn>>,
    ground: BTreeMap<Id, Arc<Drawn>>,
}

/// One building's meshes and values, as `reading::whole` gives them, and its roof faces and walls
/// as one triangle mesh for rays. Its modules carry no string: wiring is not drawn, so a step that
/// only wires meshes nothing, and the answers lay the scene's wiring over what is kept.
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
                kept.map_or_else(|| Arc::new(drawn(building, scene)), Arc::clone),
            )
        });

        let ground = scene.ground.iter().map(|on| {
            // A rack field's modules fit by what stands beside it and what they are of: drawn
            // again each time.
            let kept = sources.iter().find_map(|(source, kept)| {
                let was = source.ground.iter().find(|was| was.id() == on.id());

                was.filter(|was| *was == on && !matches!(on, OnGround::RackField { .. }))
                    .and_then(|_| kept.ground.get(&on.id()))
            });

            (
                on.id(),
                kept.map_or_else(|| Arc::new(grounded(on, scene)), Arc::clone),
            )
        });

        Self {
            buildings: buildings.collect(),
            ground: ground.collect(),
        }
    }

    /// What the building, or the thing on the ground, `id` is drawn with.
    pub fn drawn(&self, id: Id) -> Option<&Drawn> {
        let drawn = self.buildings.get(&id).or_else(|| self.ground.get(&id));

        drawn.map(AsRef::as_ref)
    }

    /// Everything kept, as a host draws it from nothing, its modules in the strings `scene` wires
    /// them into.
    pub fn all(&self, scene: &Scene) -> Reading {
        let mut all = Reading::default();
        let strung = wired(scene);

        for drawn in self.buildings.values().chain(self.ground.values()) {
            all.meshes.extend(drawn.reading.meshes.clone());
            all.derived
                .extend(drawn.reading.derived.iter().map(|(&id, value)| {
                    let mut value = strung_into(value.clone(), id, &strung);

                    crate::ground::placed(scene, id, &mut value);

                    (id, value)
                }));
        }

        all
    }
}

/// A module's string and micro-inverter, where it has them: what its value takes from the scene
/// beside its building.
type Wires = (Option<Id>, Option<Id>);

/// The string and the micro-inverter of each module of `scene` that has either.
fn wired(scene: &Scene) -> BTreeMap<Id, Wires> {
    let mut wired: BTreeMap<Id, Wires> = BTreeMap::new();

    for string in &scene.strings {
        for &module in &string.modules {
            wired.entry(module).or_default().0 = Some(string.id);
        }
    }

    for micro in &scene.micro_inverters {
        for &module in &micro.modules {
            wired.entry(module).or_default().1 = Some(micro.id);
        }
    }

    wired
}

/// `value`, a module's, with the string and micro-inverter `strung` gives module `id`; any other
/// as it is.
fn strung_into(mut value: Derived, id: Id, strung: &BTreeMap<Id, Wires>) -> Derived {
    if let Derived::Module {
        string,
        micro_inverter,
        ..
    } = &mut value
    {
        (*string, *micro_inverter) = strung.get(&id).copied().unwrap_or_default();
    }

    value
}

/// The modules in the buildings that stand as they were (`unchanged`), as `now` kept them, that
/// the strings of `after` wire into other strings than before: all that wiring changes of them.
fn rewired(
    (was, strung): (&BTreeMap<Id, Wires>, &BTreeMap<Id, Wires>),
    unchanged: &BTreeSet<Id>,
    (after, now): (&Scene, &Kept),
) -> Vec<(Id, Derived)> {
    let moved = was
        .keys()
        .chain(strung.keys())
        .filter(|id| was.get(id) != strung.get(id));

    moved
        .filter_map(|&module| {
            let held = after
                .buildings
                .iter()
                .filter(|building| unchanged.contains(&building.id));
            let value = held
                .filter_map(|building| now.drawn(building.id))
                .find_map(|drawn| drawn.reading.derived.get(&module))?;

            Some((module, strung_into(value.clone(), module, strung)))
        })
        .collect()
}

/// Each module's string and micro-inverter before a step and after it.
type Wiring = (BTreeMap<Id, Wires>, BTreeMap<Id, Wires>);

/// The meshes and values of `now` that differ from `then`, the building's modules in the strings
/// their scene wires them into; `new` are the ids the scene holds.
fn redrawn((then, now): (&Reading, &Reading), (new, strung): (&BTreeSet<Id>, &Wiring)) -> Reading {
    let (was_strung, now_strung) = strung;
    let mut changed = Reading::default();

    // An element that stays while its mesh goes, as an edge whose wall does, is drawn again as
    // nothing.
    let gone = then.meshes.keys().filter(|id| new.contains(id));
    let gone = gone.filter(|id| !now.meshes.contains_key(id));

    changed.meshes.extend(gone.map(|&id| (id, Mesh::default())));
    changed.meshes.extend(
        now.meshes
            .iter()
            .filter(|(id, mesh)| then.meshes.get(id) != Some(mesh))
            .map(|(&id, mesh)| (id, mesh.clone())),
    );
    changed
        .derived
        .extend(now.derived.iter().filter_map(|(&id, value)| {
            let value = strung_into(value.clone(), id, now_strung);
            let before = then
                .derived
                .get(&id)
                .map(|was| strung_into(was.clone(), id, was_strung));

            (before.as_ref() != Some(&value)).then_some((id, value))
        }));

    changed
}

/// What turned the scene `before` into `after`, each with its kept meshes: the meshes and values
/// that differ, building by building, the modules in the strings their scene wires them into.
pub fn between((before, then): (&Scene, &Kept), (after, now): (&Scene, &Kept)) -> Answer {
    let old: BTreeSet<Id> = before.ids().into_iter().collect();
    let new: BTreeSet<Id> = after.ids().into_iter().collect();
    let wirings = (wired(before), wired(after));
    let mut changed = Reading::default();
    let empty = Reading::default();
    let mut unchanged = BTreeSet::new();

    let buildings = after.buildings.iter().map(|building| {
        let was = before.buildings.iter().find(|was| was.id == building.id);

        let same = was.is_some_and(|was| was == building);

        (building.id, was.is_some(), same)
    });
    let ground = after.ground.iter().map(|on| {
        let was = before.ground.iter().find(|was| was.id() == on.id());

        let same = was == Some(on) && !matches!(on, OnGround::RackField { .. });

        (on.id(), was.is_some(), same)
    });

    for (id, was, same) in buildings.chain(ground) {
        if same {
            unchanged.insert(id);

            continue;
        }

        let then = then
            .drawn(id)
            .filter(|_| was)
            .map_or(&empty, |drawn| &drawn.reading);
        let Some(now) = now.drawn(id).map(|drawn| &drawn.reading) else {
            continue;
        };
        let differs = redrawn((then, now), (&new, &wirings));

        changed.meshes.extend(differs.meshes);
        changed.derived.extend(differs.derived);
    }

    changed
        .derived
        .extend(rewired((&wirings.0, &wirings.1), &unchanged, (after, now)));

    Answer {
        created: new.difference(&old).copied().collect(),
        deleted: old.difference(&new).copied().collect(),
        changed,
        warnings: Vec::new(),
        lines: lines::between(&lines::of(before), &lines::of(after)),
    }
}

/// `building` meshed.
fn drawn(building: &Building, scene: &Scene) -> Drawn {
    #[cfg(test)]
    MESHED.with(|meshed| meshed.set(meshed.get() + 1));

    let mut reading = reading::whole(building, scene);

    unstrung(&mut reading);

    let surfaces = surfaces(building, &reading, &scene.module_types);

    Drawn { reading, surfaces }
}

/// `on`, on the ground, meshed: one surface, struck as its own; a rack field's modules besides,
/// each struck as a module, in no string.
fn grounded(on: &OnGround, scene: &Scene) -> Drawn {
    let mut reading = Reading::default();
    let id = on.id();
    let mesh = on.drawn();
    let (_, struck, _) = on.listed();

    reading.derived.extend(on.values());
    reading::ground_modules(scene, id, &mut reading);
    unstrung(&mut reading);

    let modules = module_meshes(
        held::holdings(scene).filter(|holding| holding.holder.id() == id),
        &reading,
    );
    let mut meshes = vec![&mesh];
    let mut owners = vec![(id, id, struck); mesh.indices.len() / 3];

    meshes.extend(modules.iter().map(|(_, mesh)| mesh));
    owners.extend(modules.iter().flat_map(|&(owner, _)| [owner; 2]));

    let surfaces = mesh_of(&meshes).map(|mesh| Surfaces { mesh, owners });

    reading.meshes.insert(id, mesh);

    Drawn { reading, surfaces }
}

/// The modules of `reading` in no string and under no micro-inverter: the scene lays its wiring
/// over what is kept.
fn unstrung(reading: &mut Reading) {
    for value in reading.derived.values_mut() {
        if let Derived::Module {
            string,
            micro_inverter,
            ..
        } = value
        {
            (*string, *micro_inverter) = (None, None);
        }
    }
}

/// `meshes` as one triangle mesh for rays; none where they hold no triangle.
fn mesh_of(meshes: &[&Mesh]) -> Option<TriMesh> {
    let (mut corners, mut triangles) = (Vec::new(), Vec::new());

    for mesh in meshes {
        let first = u32::try_from(corners.len()).ok()?;

        corners.extend(
            mesh.positions
                .as_chunks::<3>()
                .0
                .iter()
                .map(|corner| Vector::from_array(corner.map(f64::from))),
        );
        triangles.extend(
            mesh.indices
                .as_chunks::<3>()
                .0
                .iter()
                .map(|triangle| triangle.map(|corner| first + corner)),
        );
    }

    TriMesh::new(corners, triangles).ok()
}

/// The roof faces and walls of `building` in `reading`, in one mesh; none where it has none.
fn surfaces(building: &Building, reading: &Reading, types: &[ModuleType]) -> Option<Surfaces> {
    let (mut meshes, mut owners) = (Vec::new(), Vec::new());

    for (&id, mesh) in &reading.meshes {
        let Some((part, kind)) = owner(building, id) else {
            continue;
        };

        meshes.push(mesh);
        owners.extend(std::iter::repeat_n(
            (id, part, kind),
            mesh.indices.len() / 3,
        ));
    }

    let laid = modules(building, reading, types);

    meshes.extend(laid.iter().map(|(_, mesh)| mesh));
    owners.extend(laid.iter().flat_map(|&(owner, _)| [owner; 2]));

    Some(Surfaces {
        mesh: mesh_of(&meshes)?,
        owners,
    })
}

/// The modules of `building` as `reading` places them, each two triangles for rays: a host
/// draws them from their places alone.
fn modules(
    building: &Building,
    reading: &Reading,
    types: &[ModuleType],
) -> Vec<((Id, Id, Struck), Mesh)> {
    module_meshes(held::of(building, types), reading)
}

/// The modules of `holdings` as `reading` places them, each two triangles for rays, owned by
/// its part: the rack field's own id for one on the ground.
fn module_meshes<'a>(
    holdings: impl Iterator<Item = Holding<'a>>,
    reading: &Reading,
) -> Vec<((Id, Id, Struck), Mesh)> {
    let laid = holdings.flat_map(Holding::modules);

    laid.filter_map(|module| {
        let id = module.id;
        let part = module
            .holding
            .part()
            .unwrap_or_else(|| module.holding.holder.id());
        let Some(&Derived::Module {
            corner: Some(corner),
            across: Some(across),
            up: Some(up),
            ..
        }) = reading.derived.get(&id)
        else {
            return None;
        };
        let at = |[across_by, up_by]: [f64; 2]| {
            let sides = corner.iter().zip(across).zip(up);
            let at = sides.map(|((corner, across), up)| corner + across_by * across + up_by * up);

            at.collect::<Vec<f64>>()
        };
        #[expect(
            clippy::cast_possible_truncation,
            reason = "meshes are drawn in single precision"
        )]
        let positions = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]
            .into_iter()
            .flat_map(at)
            .map(|at| at as f32)
            .collect();
        let mesh = Mesh {
            positions,
            indices: vec![0, 1, 2, 0, 2, 3],
            ..Mesh::default()
        };

        Some(((id, part, Struck::Module), mesh))
    })
    .collect()
}

/// The part whose roof face, wall or item the mesh `id` is, and which of them.
fn owner(building: &Building, id: Id) -> Option<(Id, Struck)> {
    let mut items = building.items.iter().filter_map(Stood::of);

    if let Some(stood) = items.find(|stood| stood.id == id) {
        return Some((stood.part, items::struck(&stood.object)));
    }

    let mut lain = building.items.iter().filter_map(Lying::of);

    if let Some(lying) = lain.find(|lying| lying.id == id) {
        let existing = matches!(&*lying.object, RoofKind::ExistingPv(_));

        return Some((
            lying.part,
            if existing {
                Struck::ExistingPv
            } else {
                Struck::RoofItem
            },
        ));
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
