//! The plant (ADR 34): the scene compiled into the `pv` crate's plant input, its modules,
//! optimizers, strings, inverters, micro-inverters and AC circuits as plain primitives and what
//! shades them as occluders.
//!
//! The scene's coordinates are metres +x east, +y up and −z north; `pv`'s are east, north, up.

use std::collections::{BTreeMap, BTreeSet};

use sunreye_pv::{
    InverterLimits, InverterType, MicroInverterType, Occluder, OptimizerType, Place, Plane, Plant,
    PlantAcCircuit, PlantInverter, PlantMicroInverter, PlantModule, PlantOptimizer, PlantString,
    Wiring,
};

use crate::devices::{self, Device};
use crate::items::pane::FIELD;
use crate::modules::{self, Orientation, held};
use crate::results::{Neighbour, Shown};
use crate::roof::Roofs;
use crate::scene::Scene;
use crate::shading::{self, Solid};
use crate::strings::{self, Limits, PvString};
use crate::{Id, flat, polygon};

/// A module a string names that lies on no face: no place among the plant's modules is this far.
const LOST: usize = usize::MAX;

/// `scene` as a plant, with the limits `profiles` hand for the inverters without a type, and
/// with what shades it: the scene's own shading and the `neighbours` handed, hidden ones too.
pub fn of(scene: &Scene, profiles: &BTreeMap<u32, Limits>, neighbours: &[Neighbour]) -> Plant {
    let around = neighbours
        .iter()
        .filter(|neighbour| neighbour.shown != Shown::Deleted)
        .flat_map(|neighbour| &neighbour.faces)
        .flat_map(|face| triangles(face));
    Plant {
        occluders: occluders(scene).into_iter().chain(around).collect(),
        ..wired(scene, profiles)
    }
}

/// The ids of the plant's strings, in its order: the scene's.
pub fn string_ids(scene: &Scene) -> Vec<Id> {
    scene.strings.iter().map(|string| string.id).collect()
}

/// The ids of the plant's modules, in its order: every module the scene places, wired or not.
pub fn module_ids(scene: &Scene) -> Vec<Id> {
    let (mut found, mut places) = (Vec::new(), BTreeMap::new());

    add_modules(scene, &mut found, &mut places);

    let mut ids = vec![Id(0); found.len()];
    for (id, at) in places {
        if let Some(slot) = ids.get_mut(at) {
            *slot = id;
        }
    }

    ids
}

/// The ids of the plant's micro-inverters, in its order.
pub fn micro_inverter_ids(scene: &Scene) -> Vec<Id> {
    micro_inverters_attached(scene)
        .map(|(micro, _)| micro.id)
        .collect()
}

/// The same without what shades: what the check reads. Its strings stand in the scene's order.
pub fn wired(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Plant {
    let mut places = BTreeMap::new();
    let mut plant_modules = Vec::new();

    add_modules(scene, &mut plant_modules, &mut places);

    Plant {
        occluders: Vec::new(),
        optimizers: optimizers(scene, &places),
        modules: plant_modules,
        strings: scene
            .strings
            .iter()
            .map(|string| wired_string(scene, string, &places))
            .collect(),
        inverters: inverters(scene, profiles),
        micro_inverters: micro_inverters(scene, &places),
        ac_circuits: ac_circuits(scene),
    }
}

/// The scene's micro-inverters in its order, each with its type and its modules by their places
/// among the plant's.
fn micro_inverters(scene: &Scene, places: &BTreeMap<Id, usize>) -> Vec<PlantMicroInverter> {
    let place = |id| places.get(id).copied().unwrap_or(LOST);

    micro_inverters_attached(scene)
        .map(|(micro, kind)| PlantMicroInverter {
            kind: kind.clone(),
            modules: micro.modules.iter().map(place).collect(),
        })
        .collect()
}

/// The scene's micro-inverters with their types, in the plant's order: one whose type is gone is
/// none of the plant's.
pub fn micro_inverters_attached(
    scene: &Scene,
) -> impl Iterator<Item = (&Device, &MicroInverterType)> {
    devices::attached(&scene.micro_inverters, &scene.micro_inverter_types)
}

/// The scene's AC circuits in its order, each naming its micro-inverters by their places among
/// the plant's.
fn ac_circuits(scene: &Scene) -> Vec<PlantAcCircuit> {
    let held: Vec<Id> = micro_inverters_attached(scene)
        .map(|(micro, _)| micro.id)
        .collect();

    scene
        .ac_circuits
        .iter()
        .map(|circuit| PlantAcCircuit {
            micro_inverters: circuit
                .micro_inverters
                .iter()
                .filter_map(|id| held.iter().position(|at| at == id))
                .collect(),
        })
        .collect()
}

/// Adds the modules of `scene`, each on its plane at its own place, and where each stands among
/// them by id. A holding whose carrier is gone or whose type is missing adds none.
fn add_modules(scene: &Scene, found: &mut Vec<PlantModule>, places: &mut BTreeMap<Id, usize>) {
    let mut roofs = Roofs::default();

    for holding in held::holdings(scene) {
        let (Some(laid), Some(datasheet)) = (holding.laid(&mut roofs), holding.datasheet) else {
            continue;
        };
        let lay = laid.lay();

        for module in holding.modules() {
            let (tilt, azimuth) = module.plane(lay);
            // Read where it is drawn (ADR 17), which is where a racked one shades (ADR 35): read
            // under its own face it would shade itself.
            let Some(middle) = module.middle(lay, FIELD) else {
                continue;
            };

            places.insert(module.id, found.len());
            found.push(PlantModule {
                kind: datasheet.model(),
                plane: Plane { tilt, azimuth },
                place: Some(Place {
                    centre: east_north_up(middle),
                    landscape: module.orientation == Orientation::Landscape,
                }),
            });
        }
    }
}

/// The scene's optimizers in its order, each with its type and its modules by their places
/// among the plant's.
fn optimizers(scene: &Scene, places: &BTreeMap<Id, usize>) -> Vec<PlantOptimizer> {
    let place = |id| places.get(id).copied().unwrap_or(LOST);

    attached(scene)
        .map(|(optimizer, kind)| PlantOptimizer {
            kind: kind.clone(),
            modules: optimizer.modules.iter().map(place).collect(),
        })
        .collect()
}

/// The scene's optimizers with their types, in the plant's order: one whose type is gone is
/// none of the plant's.
pub fn attached(scene: &Scene) -> impl Iterator<Item = (&Device, &OptimizerType)> {
    devices::attached(&scene.optimizers, &scene.optimizer_types)
}

/// `string` as the plant's: its placed modules by their places among the plant's, or its typed
/// count of like modules on its plane.
fn wired_string(scene: &Scene, string: &PvString, places: &BTreeMap<Id, usize>) -> PlantString {
    let wiring = if string.wired() {
        let place = |id| places.get(id).copied().unwrap_or(LOST);

        Wiring::Placed(string.modules.iter().map(place).collect())
    } else {
        let typed = string
            .module_type
            .and_then(|id| modules::datasheet(&scene.module_types, id));
        let plane = string.tilt.zip(string.azimuth);

        Wiring::Typed {
            module: typed.map(sunreye_catalogue::modules::Datasheet::model),
            count: u16::try_from(string.count.unwrap_or(0)).unwrap_or(u16::MAX),
            plane: plane.map(|(tilt, azimuth)| Plane { tilt, azimuth }),
        }
    };

    PlantString {
        wiring,
        loss: string.loss,
        device: string.device,
        input: string.input,
    }
}

/// Every inverter a type, a profile or a string names, by device: what is known of its limits,
/// and its AC side where it has a type.
fn inverters(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Vec<PlantInverter> {
    let mut limits = strings::inverter_limits(scene, Some(profiles));
    let named = scene.strings.iter().filter_map(|string| string.device);
    let devices: BTreeSet<u32> = limits.keys().copied().chain(named).collect();

    devices
        .into_iter()
        .map(|device| PlantInverter {
            device,
            limits: limits.remove(&device).unwrap_or(InverterLimits {
                max_input_voltage: None,
                inputs: None,
            }),
            ac: scene.inverter_types.get(&device).map(InverterType::ac_side),
        })
        .collect()
}

/// What shades `scene` (ADR 35), as `pv` traces it: each face as triangles, each round solid as
/// it is.
fn occluders(scene: &Scene) -> Vec<Occluder> {
    let shading = shading::of(scene);
    let faces = shading
        .faces
        .iter()
        .flat_map(|face| triangles(&face.corners));
    let solids = shading.solids.iter().map(|solid| match solid.solid {
        Solid::Sphere { centre, radius } => Occluder::Sphere {
            centre: east_north_up(centre),
            radius,
        },
        Solid::Cylinder {
            base,
            radius,
            height,
        } => Occluder::Cylinder {
            base: east_north_up(base),
            radius,
            height,
        },
        Solid::Cone {
            base,
            radius,
            height,
        } => Occluder::Cone {
            base: east_north_up(base),
            radius,
            height,
        },
    });

    faces.chain(solids).collect()
}

/// A flat polygon of the scene as `pv`'s triangles.
fn triangles(corners: &[[f64; 3]]) -> Vec<Occluder> {
    let level = polygon::level(corners);
    let flat: Vec<_> = corners.iter().map(level).collect();
    let corner = |at: usize| corners.get(at).copied().map(east_north_up);

    flat::triangles(&flat)
        .into_iter()
        .filter_map(|[a, b, c]| Some(Occluder::Triangle([corner(a)?, corner(b)?, corner(c)?])))
        .collect()
}

/// A point of the scene in `pv`'s frame.
pub const fn east_north_up([x, y, z]: [f64; 3]) -> [f64; 3] {
    [x, -z, y]
}
