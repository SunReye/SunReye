//! The scene's elements as one list (#932, ADR 31): ids, kinds and owners, no geometry. The
//! editor looks among them for what a box may take, a part's building and what a building or
//! part is drawn with, and keeps no list of its own.

use serde::Serialize;

use crate::ReadyRoof;
use crate::devices::Kind as DeviceKind;
use crate::ground::{ObstacleKind, OnGround};
use crate::items::lying::{self, Lying};
use crate::items::{self, OpeningKind, Stood};
use crate::modules::held::{self, Holder, Holding};
use crate::scene::{Building, Item, Part, Recipe, Scene, WallKind};
use crate::{Derived, Id, Standing};

/// One element of the scene.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Element {
    pub id: Id,
    pub kind: Kind,
    /// The building it is of; a building, and what stands on the ground, names itself.
    pub building: Id,
    /// The part it is of: a roof face's, a wall-line edge's (the last part over it, whose wall
    /// is drawn under the edge's id), its points', an item's. None for a building, a part and a
    /// drawing's lines and points.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub part: Option<Id>,
    /// A part's: what it stands on.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub standing: Option<Standing>,
    /// An opening's: which it is.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub opening: Option<OpeningKind>,
    /// An obstacle's: which it is.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub obstacle: Option<ObstacleKind>,
    /// A building's name, where it has one; a module type's; a string's.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// A module's: the field it is in.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<Id>,
    /// A building's: the ready roof its generator makes; none for one no ready roof made.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub roof: Option<ReadyRoof>,
    /// A building's: its ridge is turned a quarter.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub turned_ridge: bool,
    /// An equipment object's: the plant's device it stands for.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
}

/// What kind of element: a building, or what `Derived` names.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    Building,
    Part,
    /// A roof face, a fixed one included.
    Face,
    Edge,
    Point,
    /// A wall item that is only a place.
    WallItem,
    RoofItem,
    /// A window or a door: a wall item of that kind.
    Opening,
    /// A roof item of that kind.
    RoofChimney,
    RoofWindow,
    ExistingPv,
    /// A balcony: a wall item of that kind.
    Balcony,
    /// A box, a cylinder, a tree or a hedge on the ground.
    Obstacle,
    GroundSurface,
    CarPlace,
    Fence,
    ModuleType,
    OptimizerType,
    Optimizer,
    MicroInverterType,
    MicroInverter,
    ModuleField,
    /// A rack field (ADR 35 *Racks*): a roof item of that kind, holding modules.
    RackField,
    Module,
    /// A string (ADR 34).
    #[serde(rename = "string")]
    PvString,
    AcCircuit,
    /// An equipment object of that kind (ADR 34).
    Inverter,
    Battery,
    Meter,
    Wallbox,
    /// The grid connection (#983).
    Grid,
}

/// Every element of `scene`, by id.
pub fn listed(scene: &Scene) -> Vec<Element> {
    let mut elements: Vec<Element> = scene.buildings.iter().flat_map(of).collect();

    elements.extend(scene.ground.iter().flat_map(|on| {
        let (kind, _, obstacle) = on.listed();
        let device = match on {
            OnGround::Equipment(equipment) => equipment.device,
            OnGround::Obstacle { .. }
            | OnGround::GroundSurface { .. }
            | OnGround::CarPlace { .. }
            | OnGround::Fence { .. }
            | OnGround::RackField { .. } => None,
        };
        let element = move |id, kind, obstacle| Element {
            building: on.id(),
            obstacle,
            device: if id == on.id() { device } else { None },
            ..alone(id, kind)
        };
        // A fence's points and lines, as a drawing's, are its building's.
        let held = on.values().into_iter().skip(1).map(move |(id, value)| {
            let kind = if matches!(value, Derived::Point { .. }) {
                Kind::Point
            } else {
                Kind::Edge
            };

            element(id, kind, None)
        });

        std::iter::once(element(on.id(), kind, obstacle)).chain(held)
    }));

    elements.extend(held::holdings(scene).flat_map(fields));
    elements.extend(scene.module_types.iter().map(|module_type| Element {
        id: module_type.id,
        kind: Kind::ModuleType,
        building: module_type.id,
        part: None,
        standing: None,
        opening: None,
        obstacle: None,
        name: Some(module_type.datasheet.name.clone()),
        field: None,
        device: None,
        roof: None,
        turned_ridge: false,
    }));
    elements.extend(devices(scene));
    elements.extend(wirings(scene));
    elements.sort_unstable_by_key(|element| element.id);

    elements
}

/// The device types of `scene`, each named by its maker and model, and its devices.
fn devices(scene: &Scene) -> impl Iterator<Item = Element> + '_ {
    DeviceKind::ALL.into_iter().flat_map(|kind| {
        let (type_kind, device_kind) = match kind {
            DeviceKind::Optimizer => (Kind::OptimizerType, Kind::Optimizer),
            DeviceKind::MicroInverter => (Kind::MicroInverterType, Kind::MicroInverter),
        };
        let types = kind
            .types(scene)
            .into_iter()
            .map(move |(id, datasheet)| Element {
                name: Some(datasheet.name()),
                ..alone(id, type_kind)
            });
        let devices = kind.devices(scene).iter();

        types.chain(devices.map(move |held| alone(held.id, device_kind)))
    })
}

/// The strings and AC circuits of `scene`, each named.
fn wirings(scene: &Scene) -> impl Iterator<Item = Element> + '_ {
    let strings = scene.strings.iter().map(|string| Element {
        name: Some(string.name.clone()),
        ..alone(string.id, Kind::PvString)
    });
    let circuits = scene.ac_circuits.iter().map(|circuit| Element {
        name: Some(circuit.name.clone()),
        ..alone(circuit.id, Kind::AcCircuit)
    });

    strings.chain(circuits)
}

/// An element of no building, naming itself as its building, as a string does.
const fn alone(id: Id, kind: Kind) -> Element {
    Element {
        id,
        kind,
        building: id,
        part: None,
        standing: None,
        opening: None,
        obstacle: None,
        name: None,
        field: None,
        device: None,
        roof: None,
        turned_ridge: false,
    }
}

/// The elements of `building`.
fn of(building: &Building) -> Vec<Element> {
    let element = |id, kind, part| Element {
        building: building.id,
        part,
        ..alone(id, kind)
    };
    let (roof, turned_ridge) = match &building.recipe {
        Some(Recipe::ReadyRoof(roof)) => (Some(roof.roof), roof.turned_ridge),
        Some(Recipe::LHouse(_)) | None => (None, false),
    };
    let mut elements = vec![Element {
        name: building.name.clone(),
        roof,
        turned_ridge,
        ..element(building.id, Kind::Building, None)
    }];

    for part in &building.parts {
        let faces = part.faces.iter().map(|face| face.id);
        let faces = faces.chain(part.fixed_faces.iter().map(|face| face.id));

        elements.push(Element {
            standing: Some(part.standing),
            ..element(part.id, Kind::Part, None)
        });
        elements.extend(faces.map(|face| element(face, Kind::Face, Some(part.id))));
    }

    for edge in &building.edges {
        let part = over(building, edge.id).map(|part| part.id);

        elements.push(element(edge.id, Kind::Edge, part));
    }

    for point in &building.points {
        elements.push(element(point.id, Kind::Point, cornered(building, point.id)));
    }

    for item in &building.items {
        let device = Stood::of(item).and_then(|stood| match stood.object {
            WallKind::Equipment(equipment) => Some(equipment.device),
            WallKind::Opening(_) | WallKind::Balcony(_) => None,
        });
        let (kind, opening) = match (Stood::of(item), Lying::of(item), item) {
            (Some(stood), ..) => items::listed(&stood.object),
            (_, Some(lying), _) => (lying::listed(&lying.object), None),
            (.., Item::Wall { .. }) => (Kind::WallItem, None),
            (.., Item::Roof { .. }) => (Kind::RoofItem, None),
        };

        elements.push(Element {
            opening,
            device,
            ..element(item.id(), kind, Some(item.part()))
        });
    }

    elements
}

/// The last part whose wall line runs over the edge `edge`, as its wall is the one drawn.
fn over(building: &Building, edge: Id) -> Option<&Part> {
    let mut parts = building.parts.iter().rev();

    parts.find(|part| part.wall_line.iter().any(|side| side.edge == edge))
}

/// A holding and its modules, each of the part that carries it.
fn fields(holding: Holding<'_>) -> impl Iterator<Item = Element> + '_ {
    let element = move |id, kind, field| Element {
        id,
        kind,
        building: holding.building,
        part: holding.part(),
        standing: None,
        opening: None,
        obstacle: None,
        name: None,
        field,
        device: None,
        roof: None,
        turned_ridge: false,
    };
    // A rack field is listed as the roof item it is.
    let own = match holding.holder {
        Holder::Field { id, .. } => Some(element(id, Kind::ModuleField, None)),
        Holder::Rack { .. } => None,
    };
    let modules = holding
        .modules()
        .map(move |module| element(module.id, Kind::Module, Some(holding.holder.id())));

    own.into_iter().chain(modules)
}

/// The last part whose wall line has a corner at the point `point`.
fn cornered(building: &Building, point: Id) -> Option<Id> {
    let part = building.parts.iter().rev().find(|part| {
        let mut edges = part
            .wall_line
            .iter()
            .filter_map(|side| building.edge(side.edge));

        edges.any(|edge| edge.from == point)
    });

    part.map(|part| part.id)
}
