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

use crate::micro_inverters::{self, MicroInverter};
use crate::modules::sheet::Sheet;
use crate::modules::{self, Orientation};
use crate::optimizers::{self, Optimizer};
use crate::scene::{Building, Scene};
use crate::shading::{self, Solid};
use crate::strings::{self, Limits, PvString};
use crate::{Id, flat, polygon};

/// A module a string names that lies on no face: no place among the plant's modules is this far.
const LOST: usize = usize::MAX;

/// `scene` as a plant, with the limits `profiles` hand for the inverters without a type, and
/// with what shades it.
pub fn of(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Plant {
    Plant {
        occluders: occluders(scene),
        ..wired(scene, profiles)
    }
}

/// The same without what shades: what the check reads. Its strings stand in the scene's order.
pub fn wired(scene: &Scene, profiles: &BTreeMap<u32, Limits>) -> Plant {
    let mut places = BTreeMap::new();
    let mut plant_modules = Vec::new();

    for building in &scene.buildings {
        add_modules(scene, building, &mut plant_modules, &mut places);
    }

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

    micro_attached(scene)
        .map(|(micro, kind)| PlantMicroInverter {
            kind: kind.clone(),
            modules: micro.modules.iter().map(place).collect(),
        })
        .collect()
}

/// The scene's micro-inverters with their types, in the plant's order: one whose type is gone is
/// none of the plant's.
pub fn micro_attached(scene: &Scene) -> impl Iterator<Item = (&MicroInverter, &MicroInverterType)> {
    scene
        .micro_inverters
        .iter()
        .filter_map(|micro| Some((micro, micro_inverters::datasheet(scene, micro.r#type)?)))
}

/// The scene's AC circuits in its order, each naming its micro-inverters by their places among
/// the plant's.
fn ac_circuits(scene: &Scene) -> Vec<PlantAcCircuit> {
    let held: Vec<Id> = micro_attached(scene).map(|(micro, _)| micro.id).collect();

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

/// Adds the modules of `building`'s fields, each on its face's plane at its own place, and
/// where each stands among them by id. A field whose face is gone adds none.
fn add_modules(
    scene: &Scene,
    building: &Building,
    found: &mut Vec<PlantModule>,
    places: &mut BTreeMap<Id, usize>,
) {
    for field in &building.fields {
        let (part, face) = field.face();
        let part = building.parts.iter().find(|held| held.id == part);
        let sheet = part.and_then(|part| Sheet::of(building, part, face));
        let datasheet = modules::datasheet(&scene.module_types, field.module_type);
        let (Some(sheet), Some(datasheet)) = (sheet, datasheet) else {
            continue;
        };
        let (tilt, azimuth) = sheet.frame.plane();

        for module in &field.modules {
            let [across, up] = modules::laid(datasheet, module.orientation);
            let middle = [module.at[0] + across / 2.0, module.at[1] + up / 2.0];

            places.insert(module.id, found.len());
            found.push(PlantModule {
                kind: datasheet.model(),
                plane: Plane { tilt, azimuth },
                place: Some(Place {
                    centre: east_north_up(sheet.point(middle, 0.0)),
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
pub fn attached(scene: &Scene) -> impl Iterator<Item = (&Optimizer, &OptimizerType)> {
    scene
        .optimizers
        .iter()
        .filter_map(|optimizer| Some((optimizer, optimizers::datasheet(scene, optimizer.r#type)?)))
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
    let faces = shading.faces.iter().flat_map(|face| {
        let level = polygon::level(&face.corners);
        let flat: Vec<_> = face.corners.iter().map(level).collect();
        let corner = |at: usize| face.corners.get(at).copied().map(east_north_up);

        flat::triangles(&flat)
            .into_iter()
            .filter_map(move |[a, b, c]| {
                Some(Occluder::Triangle([corner(a)?, corner(b)?, corner(c)?]))
            })
    });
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

/// A point of the scene in `pv`'s frame.
const fn east_north_up([x, y, z]: [f64; 3]) -> [f64; 3] {
    [x, -z, y]
}
