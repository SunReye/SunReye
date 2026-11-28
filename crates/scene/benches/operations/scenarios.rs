//! What the benchmark runs: the large house and, for every operation, arguments the house takes.
//! The crate's tests include this file and run each once, so it cannot fall behind the engine.

use crate::{Operation, Ray};
use serde_json::{Error, Value, json};

/// The large house (ADR 31): the largest special construction, a Satteldach over walls 10 m by
/// 8 m with a terrace cut into its south side. Building 25; the house is part 28 with its south
/// face 29 and its north face 30, the terrace part 35.
pub const HOUSE: &str = include_str!("house.json");

/// The building the smallest rectangle is measured around: the house.
pub const AROUND: u64 = 25;

/// The ray `pick` is measured with: straight down onto the house's south face 29, beside the
/// terrace.
pub const AIM: Ray = Ray {
    origin: [8.0, 20.0, 6.0],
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
    // A Satteldach of its own 10 m east of the house, as a building model has it.
    let model = json!({
        "op": "importBuilding",
        "wallLine": [[20, 0], [20, 8], [30, 8], [30, 0]],
        "eaveHeight": 3,
        "faces": [
            [[20, 3, 8], [30, 3, 8], [30, 7, 4], [20, 7, 4]],
            [[30, 3, 0], [20, 3, 0], [20, 7, 4], [30, 7, 4]],
        ],
    });
    // A Pultdach's outline there, drawn as points 37 to 40 and lines 41 to 44.
    let outline =
        json!({"op": "drawLine", "points": [[20, 0], [20, 8], [30, 8], [30, 0], [20, 0]]});
    let alone = [
        json!({"op": "addRoofItem", "part": 28, "face": 30, "centre": [5, 2]}),
        json!({"op": "addWallItem", "part": 28, "edge": 24, "offset": 1, "width": 1}),
        json!({"op": "delete", "ids": [28]}),
        json!({"op": "deletePoint", "point": 2}),
        outline.clone(),
        json!({"op": "drawRectangle", "corners": [[20, 0], [30, 8]], "eaveHeight": 3}),
        json!({"op": "duplicate", "ids": [25]}),
        model,
        json!({"op": "insertPoint", "edge": 24, "offset": 3}),
        json!({"op": "move", "ids": [25], "offset": [1, 1]}),
        json!({"op": "movePoint", "point": 10, "to": [10.5, 8.5]}),
        json!({"op": "placeDormer", "dormer": "walmgaube", "face": 30, "middle": [5, 2], "width": 2, "depth": 2, "eaveHeight": 1}),
        json!({"op": "placeRoof", "roof": "krueppelwalmdach", "corner": [20, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "placeTemplate", "template": "lHouse", "corner": [20, 0]}),
        json!({"op": "resize", "id": 25, "handle": "edge", "edge": 22, "value": 1}),
        json!({"op": "roofFromLines", "edges": [41, 42, 43, 44], "eaves": [42], "eaveHeight": 3, "top": 5}),
        json!({"op": "rotate", "ids": [25], "centre": [0, 0], "angle": 30}),
        json!({"op": "setOverhang", "edge": 15, "overhang": 0.8}),
        json!({"op": "setPitch", "face": 29, "pitch": 40}),
    ];
    let scenario = |wire: Value| {
        let operation = operation(wire)?;
        let before = if traces(&operation) {
            vec![self::operation(outline.clone())?]
        } else {
            Vec::new()
        };

        Ok(Scenario { before, operation })
    };

    alone.into_iter().map(scenario).collect()
}

/// Whether `operation` needs lines drawn before it.
const fn traces(operation: &Operation) -> bool {
    match operation {
        Operation::RoofFromLines(_) => true,
        Operation::AddRoofItem(_)
        | Operation::AddWallItem(_)
        | Operation::Delete(_)
        | Operation::DeletePoint(_)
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
        | Operation::SetOverhang(_)
        | Operation::SetPitch(_) => false,
    }
}

/// The drag's operation at `step`: the whole house moved, a little further each step.
///
/// # Errors
/// Where Move's arguments are no longer these.
pub fn drag(step: u32) -> Result<Operation, Error> {
    let far = f64::from(step) * 0.05;

    operation(json!({"op": "move", "ids": [25], "offset": [far, far / 2.0]}))
}

/// An operation's name on the wire. A new operation needs a scenario above with it.
#[must_use]
pub const fn name(operation: &Operation) -> &'static str {
    match operation {
        Operation::AddRoofItem(_) => "addRoofItem",
        Operation::AddWallItem(_) => "addWallItem",
        Operation::Delete(_) => "delete",
        Operation::DeletePoint(_) => "deletePoint",
        Operation::DrawLine(_) => "drawLine",
        Operation::DrawRectangle(_) => "drawRectangle",
        Operation::Duplicate(_) => "duplicate",
        Operation::ImportBuilding(_) => "importBuilding",
        Operation::InsertPoint(_) => "insertPoint",
        Operation::Move(_) => "move",
        Operation::MovePoint(_) => "movePoint",
        Operation::PlaceDormer(_) => "placeDormer",
        Operation::PlaceRoof(_) => "placeRoof",
        Operation::PlaceTemplate(_) => "placeTemplate",
        Operation::Resize(_) => "resize",
        Operation::RoofFromLines(_) => "roofFromLines",
        Operation::Rotate(_) => "rotate",
        Operation::SetOverhang(_) => "setOverhang",
        Operation::SetPitch(_) => "setPitch",
    }
}

fn operation(wire: Value) -> Result<Operation, Error> {
    serde_json::from_value(wire)
}
