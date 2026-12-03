//! What the benchmark runs: the large house and, for every operation, arguments the house takes.
//! The crate's tests include this file and run each once, so it cannot fall behind the engine.

use crate::{Operation, Ray};
use serde_json::{Error, Value, json};

/// The large house (ADR 31): an L-house under a hip roof, four dormers and a garage, made by the
/// engine and saved. Building 13 is the house, its walls the L (0, 0), (0, 12), (12, 12), (12, 7),
/// (6, 7), (6, 0) and its part 26; edges 7 to 12 are its wall line's, faces 27 to 32 its roof's:
/// west 27, south 28, east 29, the east wing's north face 30, east of the west wing 31 and the
/// wing's south end 32. Parts 33, 44, 55 and 65 are its dormers; building 77 is the garage south
/// of it.
///
/// Its south face 28 is filled: module type 88, field 89, modules 90 to 94 in two rows of three
/// and two, the rows in strings 95 and 96. The first row's modules each have an optimizer, 98 to
/// 100 of type 97. Its west face 27 is filled too: field 102, modules 103 and 104, each under a
/// micro-inverter of type 101, 105 and 106, the first on AC circuit 107.
///
/// It is equipped (#982): device 1's inverter 108 and its hybrid's battery 109 hang on the west
/// wall, edge 7, and both strings are on that inverter; device 2's meter 110 stands on the ground
/// north of the west wing and device 3's wallbox 111 in the L's inner corner. With the grid
/// object, it has a flow line of every kind (#984).
///
/// West of it stands a flat annex (#993): building 112, part 113, its level face 122, 12 m by 8 m.
/// Rack field 123 stands on it, its modules 124 to 131 in string 132 on device 1. Its south wall,
/// edge 119, carries balcony 133 with its railing 1.8 m high, its front filled: field 134, modules
/// 135 and 136; and balcony 137, its railing unfilled, which the benchmark fills.
pub const HOUSE: &str = include_str!("house.json");

/// The annex's second balcony: its front railing is the one the benchmark fills.
const BALCONY: u64 = 137;

/// The first id the house leaves free: what its first new element is called.
pub const NEXT: u64 = 138;

/// The house's battery on its west wall, which the benchmark slides along it.
const BATTERY: u64 = 109;

/// The house's optimizer type, serving one module.
const OPTIMIZER_TYPE: u64 = 97;

/// The house's micro-inverter on no circuit, and its circuit.
const MICRO: u64 = 106;
const CIRCUIT: u64 = 107;

/// The face the benchmark fills for what needs modules in no string: the wing's south end.
const BARE_FACE: u64 = 32;

/// The building the smallest rectangle is measured around: the house.
pub const AROUND: u64 = 13;

/// The ray `pick` is measured with: straight down onto the house's south face 28, between its
/// dormers.
pub const AIM: Ray = Ray {
    origin: [10.0, 20.0, 11.0],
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
    /// Its row in the report: the operation's name, or what it is done to.
    pub label: &'static str,
    /// What it needs done first, outside the measurement.
    pub before: Vec<Operation>,
    pub operation: Operation,
}

/// Every operation's arguments on the house, in the order of the operations' names.
fn alone() -> [Value; 32] {
    let window = json!({"kind": "opening", "opening": "window"});
    // What the operations that make something name first: a point, a fence, and a drawing's lines.
    let (point, fence, lines) = (NEXT, NEXT, NEXT + 4);
    [
        json!({"op": "add", "object": window, "place": {"part": 26, "edge": 8, "offset": 3}}),
        json!({"op": "addAcCircuit", "name": "Garage"}),
        json!({"op": "addRoofItem", "part": 26, "face": 30, "centre": [11, 8]}),
        json!({"op": "addString", "name": "Süd"}),
        json!({"op": "addType", "type": module_type()}),
        json!({"op": "addWallItem", "part": 26, "edge": 8, "offset": 1, "width": 1}),
        // The second row's two modules, each its own optimizer.
        json!({"op": "attach", "ids": [93, 94], "type": OPTIMIZER_TYPE}),
        json!({"op": "autoString", "face": BARE_FACE}),
        json!({"op": "delete", "ids": [26]}),
        json!({"op": "deletePoint", "point": point}),
        outline(),
        json!({"op": "drawRectangle", "corners": [[20, 0], [30, 8]], "eaveHeight": 3}),
        json!({"op": "duplicate", "ids": [13]}),
        json!({"op": "extendFence", "fence": fence, "to": [30, 25]}),
        json!({"op": "fillFace", "face": 29}),
        model(),
        json!({"op": "insertPoint", "edge": 8, "offset": 3}),
        tap(FREE_FACE, TAP),
        json!({"op": "move", "ids": [13], "offset": [1, 1]}),
        json!({"op": "movePoint", "point": 3, "to": [12.5, 12.5]}),
        json!({"op": "placeDormer", "dormer": "walmgaube", "face": 30, "middle": [7, 8], "width": 2, "depth": 2, "eaveHeight": 1}),
        json!({"op": "placeRoof", "roof": "krueppelwalmdach", "corner": [20, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "placeTemplate", "template": "lHouse", "corner": [20, 0]}),
        json!({"op": "reshape", "building": 112, "roof": "satteldach"}),
        json!({"op": "resize", "id": 77, "handle": "edge", "edge": 83, "value": 1}),
        json!({"op": "roofFromLines", "edges": [lines, lines + 1, lines + 2, lines + 3], "eaves": [lines + 1], "eaveHeight": 3, "top": 5}),
        json!({"op": "rotate", "ids": [13], "centre": [6, 6], "angle": 30}),
        json!({"op": "set", "ids": [26], "property": "roofColour", "value": "#a5452c"}),
        json!({"op": "setOverhang", "edge": 8, "overhang": 0.8}),
        json!({"op": "setPitch", "face": 28, "pitch": 40}),
        json!({"op": "unwire", "ids": [90]}),
        // Two modules out of one string into the other.
        json!({"op": "wire", "ids": [90, 91], "into": 96}),
    ]
}

/// Every operation once, in the order of their names.
///
/// # Errors
/// Where an operation's arguments are no longer the ones it takes.
pub fn scenarios() -> Result<Vec<Scenario>, Error> {
    let scenario = |wire: Value| {
        let operation = operation(wire)?;
        let before = before(&needs(&operation))?;

        Ok(Scenario {
            label: name(&operation),
            before,
            operation,
        })
    };
    let mut scenarios = alone()
        .into_iter()
        .map(scenario)
        .collect::<Result<Vec<_>, _>>()?;

    // The house's second micro-inverter joins the circuit of the first.
    scenarios.push(Scenario {
        label: "wire: a circuit",
        before: Vec::new(),
        operation: operation(json!({"op": "wire", "ids": [MICRO], "into": CIRCUIT}))?,
    });
    // Another device's inverter in the first free place on the house's walls, as "+" hangs one.
    scenarios.push(Scenario {
        label: "add: an inverter",
        before: Vec::new(),
        operation: operation(json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": "inverter", "device": 4},
            "place": {"on": AROUND},
        }))?,
    });

    Ok(scenarios)
}

/// The roof face the benchmark lays on and drags over: the east wing's north face 30, which is
/// free. Its modules run along -x.
pub const FREE_FACE: u64 = 30;

/// Where a tap lays a module on it: its middle on the plan, as the face's own fill would.
pub const TAP: [f64; 2] = [9.325, 7.254];

/// A tap on `face` at `at`.
fn tap(face: u64, at: [f64; 2]) -> Value {
    json!({"op": "layRow", "face": face, "start": at, "end": at, "orientation": "portrait"})
}

/// What is done first for an operation that `needs` it.
fn before(needs: &Needs) -> Result<Vec<Operation>, Error> {
    let first = match needs {
        // A Pultdach's outline, drawn as points 97 to 100 and lines 101 to 104.
        Needs::Outline => vec![outline()],
        // A point in the middle of the house's north wall, the one point there is to join: 97.
        Needs::Split => vec![json!({"op": "insertPoint", "edge": 8, "offset": 3})],
        // A fence south of the garage, from (17.5, 20) to (22.5, 20): fence 97.
        Needs::Fence => {
            vec![json!({"op": "add", "object": {"kind": "fence"}, "place": {"ground": [20, 20]}})]
        }
        // The wing's south end filled, its modules in no string.
        Needs::Unwired => vec![json!({"op": "fillFace", "face": BARE_FACE})],
        Needs::Nothing => Vec::new(),
    };

    first.into_iter().map(operation).collect()
}

fn outline() -> Value {
    json!({"op": "drawLine", "points": [[20, 0], [20, 8], [30, 8], [30, 0], [20, 0]]})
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
    /// Modules in no string.
    Unwired,
}

/// What `operation` needs done first.
const fn needs(operation: &Operation) -> Needs {
    match operation {
        Operation::RoofFromLines(_) => Needs::Outline,
        Operation::DeletePoint(_) => Needs::Split,
        Operation::ExtendFence(_) => Needs::Fence,
        Operation::AutoString(_) => Needs::Unwired,
        Operation::Add(_)
        | Operation::AddAcCircuit(_)
        | Operation::Attach(_)
        | Operation::AddRoofItem(_)
        | Operation::AddString(_)
        | Operation::AddType(_)
        | Operation::AddWallItem(_)
        | Operation::Delete(_)
        | Operation::DrawLine(_)
        | Operation::DrawRectangle(_)
        | Operation::Duplicate(_)
        | Operation::FillFace(_)
        | Operation::ImportBuilding(_)
        | Operation::InsertPoint(_)
        | Operation::LayRow(_)
        | Operation::Move(_)
        | Operation::MovePoint(_)
        | Operation::PlaceDormer(_)
        | Operation::PlaceRoof(_)
        | Operation::PlaceTemplate(_)
        | Operation::Reshape(_)
        | Operation::Resize(_)
        | Operation::Rotate(_)
        | Operation::Set(_)
        | Operation::SetOverhang(_)
        | Operation::SetPitch(_)
        | Operation::Unwire(_)
        | Operation::Wire(_) => Needs::Nothing,
    }
}

/// A drag of 60 previews: what it needs first, outside the measurement, and its operation at
/// each step from 0, which begins it.
pub struct Drag {
    pub name: &'static str,
    pub before: Vec<Operation>,
    pub steps: Vec<Operation>,
}

/// The benchmark's drags: the whole house moved, a row laid along the free face, a lone module
/// moved across it, the filled face's field pulled in (ADR 31), and the battery slid 3 m along
/// its wall (#982).
///
/// # Errors
/// Where an operation's arguments are no longer the ones it takes.
pub fn drags() -> Result<Vec<Drag>, Error> {
    let steps = |wire: &dyn Fn(f64) -> Value| {
        (0..=STEPS)
            .map(|step| operation(wire(f64::from(step))))
            .collect::<Result<Vec<_>, _>>()
    };
    // The row runs along -x on the face, 1.154 m a module: 1.4 m lays two, a third is out of room.
    let row = |step: f64| {
        let end = [step.mul_add(-0.023, TAP[0]), TAP[1]];

        json!({"op": "layRow", "face": FREE_FACE, "start": TAP, "end": end, "orientation": "portrait"})
    };
    // The module the tap lays is the first element after the house's: field 97, module 98.
    let slide = |step: f64| json!({"op": "move", "ids": [NEXT + 1], "offset": [step * -0.02, 0]});

    // The right side of the south face's field pulled in 1.2 m deletes the modules in its two
    // right columns, as the browser's handle would, which does not follow a drag's previews.
    let pull = |step: f64| json!({"op": "resize", "handle": "field", "id": 89, "side": "right", "value": step * -0.02});

    Ok(vec![
        Drag {
            name: "move the house",
            before: Vec::new(),
            steps: steps(&|step| {
                let far = step * 0.05;

                json!({"op": "move", "ids": [AROUND], "offset": [far, far / 2.0]})
            })?,
        },
        Drag {
            name: "lay a row",
            before: Vec::new(),
            steps: steps(&row)?,
        },
        Drag {
            name: "move a module",
            before: vec![operation(tap(FREE_FACE, TAP))?],
            steps: steps(&slide)?,
        },
        Drag {
            name: "resize a field",
            before: Vec::new(),
            steps: steps(&pull)?,
        },
        Drag {
            name: "move a battery",
            before: Vec::new(),
            steps: steps(
                &|step| json!({"op": "move", "ids": [BATTERY], "offset": [0, step * 0.05]}),
            )?,
        },
    ])
}

/// The rack fields the benchmark measures (#987), columns by rows of the house's module type at
/// the usual 15° and 2.61 m: from a small one to more than any house carries.
/// Each drag makes a column more: the largest ends at the most a rack field holds, 32 by 16
/// (ADR 35 *Racks*).
pub const RACKS: [[u32; 2]; 5] = [[4, 2], [8, 4], [16, 8], [24, 16], [31, 16]];

/// The Flachdach 100 m square the rack fields stand on, east of the house: the first building
/// the house leaves free, then its part, and its level face ten ids on. A rack field added on it
/// is the next.
const RACK_PART: u64 = NEXT + 1;
const RACK_FACE: u64 = NEXT + 10;
pub const RACK: u64 = NEXT + 11;

/// A rack field of the benchmark: its size, what it needs first, its add, and a drag sizing it
/// a column wider over 60 previews, which makes a module more in each row.
pub struct Racked {
    pub size: [u32; 2],
    pub before: Vec<Operation>,
    pub add: Operation,
    pub drag: Drag,
}

/// The Flachdach the rack fields stand on.
fn rack_roof() -> Value {
    json!({
        "op": "placeRoof", "roof": "flachdach", "corner": [30, 0], "width": 100, "depth": 100,
        "eaveHeight": 3, "top": 7
    })
}

/// A rack field of `columns` by `rows` added on the rack fields' roof. A column is a module and
/// its 2 cm gap; a row the front's depth, 1.757 cos 15°, and the spacing to each next. A
/// millimetre over each, so that rounding leaves none out.
fn rack_added([columns, rows]: [f64; 2]) -> Value {
    json!({
        "op": "add",
        "object": {
            "kind": "rackField", "width": rack_width(columns),
            "length": (rows - 1.0).mul_add(2.61, 1.697_132) + 0.001,
        },
        "place": {"part": RACK_PART, "face": RACK_FACE, "centre": [80, 50]},
    })
}

fn rack_width(columns: f64) -> f64 {
    columns.mul_add(1.154, -0.02) + 0.001
}

/// The benchmark's rack fields, one for each of [`RACKS`].
///
/// # Errors
/// Where an operation does not read: never.
pub fn racks() -> Result<Vec<Racked>, Error> {
    RACKS
        .iter()
        .map(|&size| {
            let [columns, _] = size.map(f64::from);
            let add = rack_added(size.map(f64::from));
            let wider = |step: f64| {
                let value = step.mul_add(1.2 / f64::from(STEPS), rack_width(columns));

                json!({"op": "resize", "handle": "width", "id": RACK, "value": value})
            };
            let steps = (0..=STEPS)
                .map(|step| operation(wider(f64::from(step))))
                .collect::<Result<Vec<_>, _>>()?;

            Ok(Racked {
                size,
                before: vec![operation(rack_roof())?],
                add: operation(add.clone())?,
                drag: Drag {
                    name: "resize a rack field",
                    before: vec![operation(rack_roof())?, operation(add)?],
                    steps,
                },
            })
        })
        .collect()
}

/// Filling the front railing of the annex's empty balcony with one row (#993, ADR 35).
///
/// # Errors
/// Where the operation does not read: never.
pub fn railing() -> Result<Operation, Error> {
    operation(json!({"op": "fillFace", "face": BALCONY, "side": "front"}))
}

/// The rack field the shading table's trace is measured on (#991): the most a rack field holds
/// (ADR 35 *Racks*), columns by rows.
pub const SHADED: [u32; 2] = [32, 16];

/// What stands the rack field of [`SHADED`] on the rack fields' roof and wires it whole: its
/// modules are 124 on, row by row, and each row is a string, 636 on, on an input of its own of
/// an inverter the house lacks, device 9, which takes any input. Only a module in a string that
/// carries power is traced.
///
/// # Errors
/// Where an operation does not read: never.
pub fn shaded() -> Result<Vec<Operation>, Error> {
    let [columns, rows] = SHADED.map(u64::from);
    let first = RACK + 1;
    let string = |row: u64| first + columns * rows + row;
    let wired = (0..rows).flat_map(|row| {
        let modules: Vec<u64> = (0..columns).map(|at| first + row * columns + at).collect();
        let set = |property: &str, value: u64| {
            json!({"op": "set", "ids": [string(row)], "property": property, "value": value})
        };

        [
            json!({"op": "addString", "name": format!("Reihe {}", row + 1)}),
            json!({"op": "wire", "ids": modules, "into": string(row)}),
            set("device", 9),
            set("input", row + 1),
        ]
    });

    [rack_roof(), rack_added(SHADED.map(f64::from))]
        .into_iter()
        .chain(wired)
        .map(operation)
        .collect()
}

/// The maps' roofs at rising sample counts (#997): a Satteldach this many metres wide.
pub const MAP_WIDTHS: [u32; 6] = [10, 20, 40, 80, 160, 320];

/// What stands a Satteldach `width` m wide and 10 m deep alone, its ridge 7 m up along x at
/// z 5, with a chimney every 5 m along its south face, face 11: its samples rise with its width
/// and so do its casters.
///
/// # Errors
/// Where an operation does not read: never.
pub fn map_roof(width: u32) -> Result<Vec<Operation>, Error> {
    let roof = json!({
        "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": width, "depth": 10,
        "eaveHeight": 3, "top": 7
    });
    let chimneys = (0..width / 5).map(|at| {
        let x = f64::from(at).mul_add(5.0, 2.5);

        json!({
            "op": "add", "object": {"kind": "roofChimney"},
            "place": {"part": 2, "face": 11, "centre": [x, 7.5]},
        })
    });

    std::iter::once(roof)
        .chain(chimneys)
        .map(operation)
        .collect()
}

/// The made-up hourly year of `pv`'s proof over Berlin, its first `hours`, as the maps' run: the
/// WASM benchmark (`bun run bench:maps`) reads the same file.
#[must_use]
pub fn map_run(hours: usize) -> crate::MapRun {
    let csv = include_str!("../../../pv/fixtures/proof-weather.csv");
    let rows: Vec<Vec<f64>> = csv
        .lines()
        .skip(1)
        .take(hours)
        .map(|line| line.split(',').filter_map(|v| v.parse().ok()).collect())
        .collect();
    let column = |k: usize| -> Vec<f64> {
        rows.iter()
            .map(|row| row.get(k).copied().unwrap_or(0.0))
            .collect()
    };
    #[expect(
        clippy::cast_possible_truncation,
        reason = "the file's first stamp, whole seconds"
    )]
    let start = column(0).first().copied().unwrap_or(0.0) as i64;

    crate::MapRun {
        latitude: 52.52,
        longitude: 13.38,
        weather: crate::Steps {
            start,
            step: 3600,
            ghi: column(1),
            dni: column(2),
            dhi: column(3),
            temperature: column(4),
            wind: None,
        },
        horizon: None,
    }
}

/// An operation's name on the wire. A new operation needs a scenario above with it.
#[must_use]
pub const fn name(operation: &Operation) -> &'static str {
    match operation {
        Operation::Add(_) => "add",
        Operation::AddAcCircuit(_) => "addAcCircuit",
        Operation::AddRoofItem(_) => "addRoofItem",
        Operation::AddString(_) => "addString",
        Operation::AddType(_) => "addType",
        Operation::AddWallItem(_) => "addWallItem",
        Operation::Attach(_) => "attach",
        Operation::AutoString(_) => "autoString",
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
        Operation::Reshape(_) => "reshape",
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

/// What the benchmark times besides operations, each answering a count the crate's tests read:
/// the checks the engine returns, the plant it compiles its scene into, and the plan `pv`
/// compiles that plant into.
#[must_use]
pub fn checked(engine: &crate::Engine) -> usize {
    engine.check().len()
}

#[must_use]
pub fn planted(engine: &crate::Engine) -> sunreye_pv::Plant {
    engine.plant()
}

#[must_use]
pub fn compiled(plant: &sunreye_pv::Plant) -> usize {
    sunreye_pv::Plan::compile(plant).warnings().len()
}
