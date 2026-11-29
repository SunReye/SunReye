//! What the benchmark runs: the large house and, for every operation, arguments the house takes.
//! The crate's tests include this file and run each once, so it cannot fall behind the engine.

use crate::{Operation, Ray};
use serde_json::{Error, Value, json};

/// The large house (ADR 31): an L-house under a hip roof, four dormers and a garage, made by the
/// engine and saved. Building 13 is the house, its walls the L (0, 0), (0, 12), (12, 12), (12, 7),
/// (6, 7), (6, 0) and its part 26; edges 7 to 12 are its wall line's, faces 27 to 32 its roof's:
/// west 27, north 28, east 29, south 30, east of the west wing 31 and the wing's south end 32.
/// Parts 33, 44, 55 and 65 are its dormers; building 77 is the garage south of it.
pub const HOUSE: &str = include_str!("house.json");

/// The building the smallest rectangle is measured around: the house.
pub const AROUND: u64 = 13;

/// The ray `pick` is measured with: straight down onto the house's north face 28, between its
/// dormers.
pub const AIM: Ray = Ray {
    origin: [4.0, 20.0, 11.0],
    direction: [0.0, -1.0, 0.0],
};

/// A ray that passes the house by, as hover over empty ground casts one.
pub const MISS: Ray = Ray {
    origin: [30.0, 20.0, 30.0],
    direction: [0.0, -1.0, 0.0],
};

/// The previews of the benchmark's drag.
pub const STEPS: u32 = 60;

/// One operation on the house.
pub struct Scenario {
    /// What it needs done first, outside the measurement.
    pub before: Vec<Operation>,
    pub operation: Operation,
}

/// Every operation once, in the order of their names.
///
/// # Errors
/// Where an operation's arguments are no longer the ones it takes.
pub fn scenarios() -> Result<Vec<Scenario>, Error> {
    // A Pultdach's outline there, drawn as points 88 to 91 and lines 92 to 95.
    let outline =
        json!({"op": "drawLine", "points": [[20, 0], [20, 8], [30, 8], [30, 0], [20, 0]]});
    let window = json!({"kind": "opening", "opening": "window"});
    let alone = [
        json!({"op": "add", "object": window, "place": {"part": 26, "edge": 8, "offset": 3}}),
        json!({"op": "addRoofItem", "part": 26, "face": 30, "centre": [11, 8]}),
        json!({"op": "addString", "name": "Süd"}),
        json!({"op": "addType", "type": module_type()}),
        json!({"op": "addWallItem", "part": 26, "edge": 8, "offset": 1, "width": 1}),
        json!({"op": "delete", "ids": [26]}),
        json!({"op": "deletePoint", "point": 88}),
        outline.clone(),
        json!({"op": "drawRectangle", "corners": [[20, 0], [30, 8]], "eaveHeight": 3}),
        json!({"op": "duplicate", "ids": [13]}),
        json!({"op": "extendFence", "fence": 88, "to": [30, 25]}),
        json!({"op": "fillFace", "face": 30}),
        model(),
        json!({"op": "insertPoint", "edge": 8, "offset": 3}),
        json!({"op": "layRow", "face": 30, "start": [7.5, 8.2], "end": [8.8, 8.2], "orientation": "portrait"}),
        json!({"op": "move", "ids": [13], "offset": [1, 1]}),
        json!({"op": "movePoint", "point": 3, "to": [12.5, 12.5]}),
        json!({"op": "placeDormer", "dormer": "walmgaube", "face": 30, "middle": [7, 8], "width": 2, "depth": 2, "eaveHeight": 1}),
        json!({"op": "placeRoof", "roof": "krueppelwalmdach", "corner": [20, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "placeTemplate", "template": "lHouse", "corner": [20, 0]}),
        json!({"op": "resize", "id": 77, "handle": "edge", "edge": 83, "value": 1}),
        json!({"op": "roofFromLines", "edges": [92, 93, 94, 95], "eaves": [93], "eaveHeight": 3, "top": 5}),
        json!({"op": "rotate", "ids": [13], "centre": [6, 6], "angle": 30}),
        json!({"op": "set", "ids": [26], "property": "roofColour", "value": "#a5452c"}),
        json!({"op": "setOverhang", "edge": 8, "overhang": 0.8}),
        json!({"op": "setPitch", "face": 28, "pitch": 40}),
        json!({"op": "unwire", "ids": [90]}),
        json!({"op": "wire", "ids": [90, 91], "into": "new"}),
    ];
    // A point in the middle of the house's north wall, the one point there is to join: point 88.
    let split = json!({"op": "insertPoint", "edge": 8, "offset": 3});
    // A fence south of the garage, from (17.5, 20) to (22.5, 20): fence 88.
    let fence = json!({"op": "add", "object": {"kind": "fence"}, "place": {"ground": [20, 20]}});
    // Field 89 with modules 90 and 91 on the house's south face, of module type 88.
    let laid = [
        json!({"op": "addType", "type": module_type()}),
        json!({"op": "layRow", "face": 30, "start": [7.5, 8.2], "end": [8.8, 8.2], "orientation": "portrait"}),
    ];
    let scenario = |wire: Value| {
        let operation = operation(wire)?;
        let before = match needs(&operation) {
            Needs::Modules => laid
                .iter()
                .cloned()
                .map(self::operation)
                .collect::<Result<_, _>>()?,
            Needs::Wired => laid
                .iter()
                .cloned()
                .chain([json!({"op": "wire", "ids": [90, 91], "into": "new"})])
                .map(self::operation)
                .collect::<Result<_, _>>()?,
            Needs::Outline => vec![self::operation(outline.clone())?],
            Needs::Split => vec![self::operation(split.clone())?],
            Needs::Fence => vec![self::operation(fence.clone())?],
            Needs::ModuleType => vec![self::operation(
                json!({"op": "addType", "type": module_type()}),
            )?],
            Needs::Nothing => Vec::new(),
        };

        Ok(Scenario { before, operation })
    };

    alone.into_iter().map(scenario).collect()
}

/// What an operation needs done before it.
enum Needs {
    Nothing,
    /// Lines drawn.
    Outline,
    /// A point to join.
    Split,
    /// A fence to draw on.
    Fence,
    /// A module type to lay.
    ModuleType,
    /// Modules to wire.
    Modules,
    /// Modules in a string.
    Wired,
}

/// What `operation` needs done first.
const fn needs(operation: &Operation) -> Needs {
    match operation {
        Operation::RoofFromLines(_) => Needs::Outline,
        Operation::DeletePoint(_) => Needs::Split,
        Operation::ExtendFence(_) => Needs::Fence,
        Operation::LayRow(_) | Operation::FillFace(_) => Needs::ModuleType,
        Operation::Wire(_) => Needs::Modules,
        Operation::Unwire(_) => Needs::Wired,
        Operation::Add(_)
        | Operation::AddRoofItem(_)
        | Operation::AddString(_)
        | Operation::AddType(_)
        | Operation::AddWallItem(_)
        | Operation::Delete(_)
        | Operation::DrawLine(_)
        | Operation::DrawRectangle(_)
        | Operation::Duplicate(_)
        | Operation::ImportBuilding(_)
        | Operation::InsertPoint(_)
        | Operation::Move(_)
        | Operation::MovePoint(_)
        | Operation::PlaceDormer(_)
        | Operation::PlaceRoof(_)
        | Operation::PlaceTemplate(_)
        | Operation::Resize(_)
        | Operation::Rotate(_)
        | Operation::Set(_)
        | Operation::SetOverhang(_)
        | Operation::SetPitch(_) => Needs::Nothing,
    }
}

/// The drag's operation at `step`: the whole house moved, a little further each step.
///
/// # Errors
/// Where Move's arguments are no longer these.
pub fn drag(step: u32) -> Result<Operation, Error> {
    let far = f64::from(step) * 0.05;

    operation(json!({"op": "move", "ids": [13], "offset": [far, far / 2.0]}))
}

/// An operation's name on the wire. A new operation needs a scenario above with it.
#[must_use]
pub const fn name(operation: &Operation) -> &'static str {
    match operation {
        Operation::Add(_) => "add",
        Operation::AddRoofItem(_) => "addRoofItem",
        Operation::AddString(_) => "addString",
        Operation::AddType(_) => "addType",
        Operation::AddWallItem(_) => "addWallItem",
        Operation::Delete(_) => "delete",
        Operation::DeletePoint(_) => "deletePoint",
        Operation::DrawLine(_) => "drawLine",
        Operation::DrawRectangle(_) => "drawRectangle",
        Operation::Duplicate(_) => "duplicate",
        Operation::ExtendFence(_) => "extendFence",
        Operation::FillFace(_) => "fillFace",
        Operation::ImportBuilding(_) => "importBuilding",
        Operation::InsertPoint(_) => "insertPoint",
        Operation::LayRow(_) => "layRow",
        Operation::Move(_) => "move",
        Operation::MovePoint(_) => "movePoint",
        Operation::PlaceDormer(_) => "placeDormer",
        Operation::PlaceRoof(_) => "placeRoof",
        Operation::PlaceTemplate(_) => "placeTemplate",
        Operation::Resize(_) => "resize",
        Operation::RoofFromLines(_) => "roofFromLines",
        Operation::Rotate(_) => "rotate",
        Operation::Set(_) => "set",
        Operation::SetOverhang(_) => "setOverhang",
        Operation::SetPitch(_) => "setPitch",
        Operation::Unwire(_) => "unwire",
        Operation::Wire(_) => "wire",
    }
}

/// A Satteldach of its own 10 m east of the house, as a building model has it.
fn model() -> Value {
    json!({
        "op": "importBuilding",
        "wallLine": [[20, 0], [20, 8], [30, 8], [30, 0]],
        "eaveHeight": 3,
        "faces": [
            [[20, 3, 8], [30, 3, 8], [30, 7, 4], [20, 7, 4]],
            [[30, 3, 0], [20, 3, 0], [20, 7, 4], [30, 7, 4]],
        ],
    })
}

/// A module type as the catalogue's AIKO 440 W: 1.134 m by 1.757 m.
fn module_type() -> Value {
    json!({
        "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
        "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
        "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
    })
}

fn operation(wire: Value) -> Result<Operation, Error> {
    serde_json::from_value(wire)
}
