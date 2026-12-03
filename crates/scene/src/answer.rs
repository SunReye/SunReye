//! What the engine answers (ADR 31).

use std::collections::BTreeMap;

use serde::Serialize;

use crate::flat::Flat;
use crate::ground::{Car, CarPlace, Fence, Obstacle, Surface};
use crate::items::{EquipmentKind, Light, OpeningKind};
use crate::modules::{Carrier, Orientation};
use crate::scene::Covering;
use crate::{Id, LevelLine};
use sunreye_catalogue::modules::Datasheet;
use sunreye_pv::{MicroInverterType, OptimizerType};

/// Triangles: `positions` holds x, y, z per corner, `indices` three corners per triangle,
/// counter-clockwise seen from outside.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Mesh {
    pub positions: Vec<f32>,
    pub indices: Vec<u32>,
    /// The part's own colour, `#rrggbb`, drawn as a flat tint; none for the clay (ADR 35).
    pub tint: Option<String>,
    /// What its triangles are drawn as, run by run in the order of `indices`; none for a roof
    /// face and a wall, which a host tells apart by how they lie.
    pub finishes: Vec<Run>,
}

/// A run of a mesh's triangles drawn in one finish.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Run {
    pub finish: Finish,
    /// How many of the mesh's indices it takes, three per triangle.
    pub count: u32,
}

/// What a part of an item is drawn as (ADR 35, *Look*). The engine names it; the host has the
/// material.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum Finish {
    /// Off-white clay, as the walls: an opening's bars, sills and canopies, a box, a pole.
    Frame,
    /// A pane: dark, mirroring the sky.
    Glass,
    /// A pane lit from inside: glass by day, glowing warm as the night comes on (ADR 35 *Night*).
    Lit,
    /// A door's leaf: a darker grey.
    Leaf,
    /// A tree's crown and a hedge: clay with a breath of green.
    Crown,
    /// A tree's trunk: clay with a breath of wood.
    Trunk,
    /// Existing PV's field: dark, mirroring the sky as a module does.
    Module,
    /// A ground surface's, each a flat grey a step apart from the studio floor and the others.
    Lawn,
    Paving,
    Driveway,
    Gravel,
    Path,
    /// A car place's footprint.
    Parking,
}

/// The values the engine derives for an element: metres, square metres, degrees.
#[derive(Clone, Debug, PartialEq, Serialize)]
// Read only by the test that holds the wrapper's declarations against these names.
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Derived {
    #[serde(rename_all = "camelCase")]
    Part {
        eave_height: f64,
        ridge_height: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        roof_colour: Option<String>,
        #[serde(skip_serializing_if = "Option::is_none")]
        wall_colour: Option<String>,
        /// No walls, a post at each free corner.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        open: bool,
    },
    #[serde(rename_all = "camelCase")]
    Face {
        pitch: f64,
        /// Its own, sloped, its overhang included.
        area: f64,
        /// Its area less the wall lines of the parts standing on it.
        module_area: f64,
        /// The wall-line edge it rises from; none for a level face, a fixed one and one on a
        /// level line.
        #[serde(skip_serializing_if = "Option::is_none")]
        base_edge: Option<Id>,
        /// The level line on another face it rises from, without a base edge.
        #[serde(skip_serializing_if = "Option::is_none")]
        level_line: Option<LevelLine>,
        /// What it is covered with; unknown without.
        #[serde(skip_serializing_if = "Option::is_none")]
        covering: Option<Covering>,
        /// Its pitch measured, not estimated.
        #[serde(skip_serializing_if = "std::ops::Not::not")]
        pitch_confirmed: bool,
        /// Metres modules keep from its edges and from the wall lines of the parts on it.
        setback: f64,
    },
    /// The points an edge runs between, and how far.
    Edge { from: Id, to: Id, length: f64 },
    /// A point's plan position.
    Point { x: f64, z: f64 },
    /// Where a wall item stands, and whether it has lost that place.
    #[serde(rename_all = "camelCase")]
    WallItem {
        part: Id,
        edge: Id,
        offset: f64,
        width: f64,
        needs_new_place: bool,
    },
    /// A window or a door (ADR 35): where it stands as a wall item, its size, and whether it
    /// has lost its place or breaks its rule there.
    #[serde(rename_all = "camelCase")]
    Opening {
        opening: OpeningKind,
        part: Id,
        edge: Id,
        offset: f64,
        width: f64,
        height: f64,
        /// Metres from the wall's foot under it, at its highest, to its lower side.
        sill: f64,
        /// Its night light; none for a garage door, which has no glass.
        #[serde(skip_serializing_if = "Option::is_none")]
        light: Option<Light>,
        /// Its lower corner at the edge's start side, on the wall: x, y, z. None where its wall
        /// is gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        at: Option<[f64; 3]>,
        /// The level direction its wall runs, one long: x and z.
        #[serde(skip_serializing_if = "Option::is_none")]
        along: Option<Flat>,
        needs_new_place: bool,
    },
    /// A roof chimney (ADR 35): where it lies as a roof item, its size and turn, its foot on the
    /// roof and its level top, and whether it has lost its place or breaks its rule there.
    #[serde(rename_all = "camelCase")]
    RoofChimney {
        part: Id,
        face: Id,
        centre: Flat,
        width: f64,
        depth: f64,
        height: f64,
        /// Degrees, clockwise seen from above with the eave below.
        turn: f64,
        /// Its footprint's corners on the roof, x, y, z, from its own lower left, counter-
        /// clockwise seen from above. None where its face is gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        footing: Option<[[f64; 3]; 4]>,
        /// The height of its level top.
        #[serde(skip_serializing_if = "Option::is_none")]
        top: Option<f64>,
        needs_new_place: bool,
    },
    /// A roof window (ADR 35): where it lies as a roof item, its size and turn, its pane's
    /// corners on the roof, and whether it has lost its place or breaks its rule there.
    #[serde(rename_all = "camelCase")]
    RoofWindow {
        part: Id,
        face: Id,
        centre: Flat,
        /// Metres across the slope.
        width: f64,
        /// Metres up the slope, on the roof.
        length: f64,
        /// Degrees, clockwise seen from above with the eave below.
        turn: f64,
        /// Its pane's corners on the roof, x, y, z, from its own lower left, counter-
        /// clockwise seen from above. None where its face is gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        footing: Option<[[f64; 3]; 4]>,
        needs_new_place: bool,
    },
    /// Existing PV (ADR 35): where it lies as a roof item, its size, its field's corners on
    /// the roof, and whether it has lost its place or breaks its rule there.
    #[serde(rename_all = "camelCase")]
    ExistingPv {
        part: Id,
        face: Id,
        centre: Flat,
        /// Metres across the slope.
        width: f64,
        /// Metres up the slope, on the roof.
        length: f64,
        /// Its field's corners on the roof, x, y, z, from its lower left, counter-clockwise
        /// seen from above. None where its face is gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        footing: Option<[[f64; 3]; 4]>,
        needs_new_place: bool,
    },
    /// A rack field (ADR 35 *Racks*): where it lies as a roof item, its recipe, its modules' ids
    /// by row from its front, the azimuth they face and its rectangle's corners on the roof,
    /// both none where its face is gone, and whether it has lost its place or breaks its rule.
    #[serde(rename_all = "camelCase")]
    RackField {
        /// The part and roof face it lies on; none on the ground.
        #[serde(skip_serializing_if = "Option::is_none")]
        part: Option<Id>,
        #[serde(skip_serializing_if = "Option::is_none")]
        face: Option<Id>,
        centre: Flat,
        width: f64,
        length: f64,
        turn: f64,
        module_type: Id,
        tilt: f64,
        spacing: f64,
        orientation: Orientation,
        back_to_back: bool,
        modules: Vec<Vec<Option<Id>>>,
        #[serde(skip_serializing_if = "Option::is_none")]
        azimuth: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        footing: Option<[[f64; 3]; 4]>,
        needs_new_place: bool,
    },
    /// A balcony (ADR 35): where it stands as a wall item, its size, and whether it has lost
    /// its place or breaks its rule there.
    #[serde(rename_all = "camelCase")]
    Balcony {
        part: Id,
        edge: Id,
        offset: f64,
        width: f64,
        /// Metres from the wall's foot under it, at its highest, to its floor.
        floor: f64,
        depth: f64,
        railing: f64,
        /// Its floor's corner on the wall at the edge's start side: x, y, z. None where its
        /// wall is gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        at: Option<[f64; 3]>,
        /// The level directions its wall runs and out of it, one long: x and z.
        #[serde(skip_serializing_if = "Option::is_none")]
        along: Option<Flat>,
        #[serde(skip_serializing_if = "Option::is_none")]
        out: Option<Flat>,
        needs_new_place: bool,
    },
    /// An equipment object on a wall (ADR 34, 35): its kind and device, where it hangs as a wall
    /// item at its kind's usual size, and its label's anchor.
    #[serde(rename_all = "camelCase")]
    Equipment {
        equipment: EquipmentKind,
        device: u32,
        part: Id,
        edge: Id,
        offset: f64,
        width: f64,
        height: f64,
        /// Metres out of the wall, behind which it stands off it by 10 cm.
        depth: f64,
        /// Its back's lower corner at the edge's start side: x, y, z. None where its wall is
        /// gone.
        #[serde(skip_serializing_if = "Option::is_none")]
        at: Option<[f64; 3]>,
        /// The level directions its wall runs and out of it, one long: x and z.
        #[serde(skip_serializing_if = "Option::is_none")]
        along: Option<Flat>,
        #[serde(skip_serializing_if = "Option::is_none")]
        out: Option<Flat>,
        /// Its label's anchor: over its middle, 1 m above its building's highest point.
        #[serde(skip_serializing_if = "Option::is_none")]
        label: Option<[f64; 3]>,
        needs_new_place: bool,
    },
    /// A box, a cylinder, a tree or a hedge on the ground (ADR 35): as it is stored, and the
    /// level direction its width or length runs, one long.
    Obstacle { obstacle: Obstacle, along: Flat },
    /// A ground surface (ADR 35): as it is stored, and the level direction its width runs.
    GroundSurface { surface: Surface, along: Flat },
    /// A car place (ADR 35): as it is stored, the way its width runs, and where its car stands.
    CarPlace {
        place: CarPlace,
        along: Flat,
        car: Car,
    },
    /// A fence (ADR 35): as it is stored. Its points and lines read as a drawing's do.
    Fence { fence: Fence },
    /// An equipment object on the ground (ADR 34, 35): its kind and device, its middle and turn,
    /// its kind's usual size, the level direction its width runs, its label's anchor, 1 m above
    /// its top, and whether it stands inside a building's outline, derived on read (#982).
    #[serde(rename_all = "camelCase")]
    GroundEquipment {
        equipment: EquipmentKind,
        #[serde(skip_serializing_if = "Option::is_none")]
        device: Option<u32>,
        middle: Flat,
        rotation: f64,
        width: f64,
        height: f64,
        depth: f64,
        along: Flat,
        label: [f64; 3],
        needs_new_place: bool,
    },
    /// A module type, as the document carries it.
    ModuleType { datasheet: Datasheet },
    /// An optimizer type, as the document carries it (ADR 34).
    OptimizerType { datasheet: OptimizerType },
    /// An optimizer (ADR 34): its type and its modules, in the order attached.
    Optimizer { r#type: Id, modules: Vec<Id> },
    /// A micro-inverter type, as the document carries it (ADR 34).
    MicroInverterType { datasheet: MicroInverterType },
    /// A micro-inverter (ADR 34): its type, its modules in the order attached, and the AC circuit
    /// it is wired into, where it is.
    #[serde(rename_all = "camelCase")]
    MicroInverter {
        r#type: Id,
        modules: Vec<Id>,
        #[serde(skip_serializing_if = "Option::is_none")]
        ac_circuit: Option<Id>,
    },
    /// An AC circuit (ADR 34): its name and its micro-inverters in wiring order.
    #[serde(rename_all = "camelCase")]
    AcCircuit {
        name: String,
        micro_inverters: Vec<Id>,
    },
    /// A module field (ADR 34): what it lies on, the type of its modules and the orientation a
    /// new one takes, and whether its carrier is gone.
    #[serde(rename_all = "camelCase")]
    ModuleField {
        carrier: Carrier,
        module_type: Id,
        orientation: Orientation,
        needs_new_place: bool,
    },
    /// A module (ADR 34): its field, its place on its face's sheet and its orientation, and as a
    /// host draws it, its lower left corner on the roof and its sides across and up, each x, y,
    /// z and as long as the module. None of the three where its face is gone. It needs a new
    /// place where it is off its face, crosses its setback, or overlaps a roof item or a module
    /// of a lower id.
    #[serde(rename_all = "camelCase")]
    Module {
        field: Id,
        at: Flat,
        orientation: Orientation,
        /// The string it is wired into, where it is (ADR 34).
        #[serde(skip_serializing_if = "Option::is_none")]
        string: Option<Id>,
        /// The micro-inverter it is under, where it is (ADR 34).
        #[serde(skip_serializing_if = "Option::is_none")]
        micro_inverter: Option<Id>,
        #[serde(skip_serializing_if = "Option::is_none")]
        corner: Option<[f64; 3]>,
        #[serde(skip_serializing_if = "Option::is_none")]
        across: Option<[f64; 3]>,
        #[serde(skip_serializing_if = "Option::is_none")]
        up: Option<[f64; 3]>,
        needs_new_place: bool,
    },
    /// A string (ADR 34): as it is stored, its placed modules in wiring order.
    #[serde(rename = "string", rename_all = "camelCase")]
    PvString {
        name: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        device: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        input: Option<u32>,
        loss: f64,
        #[serde(skip_serializing_if = "Option::is_none")]
        module_type: Option<Id>,
        #[serde(skip_serializing_if = "Option::is_none")]
        count: Option<u32>,
        #[serde(skip_serializing_if = "Option::is_none")]
        tilt: Option<f64>,
        #[serde(skip_serializing_if = "Option::is_none")]
        azimuth: Option<f64>,
        modules: Vec<Id>,
        /// Its open-circuit voltage at −10 °C, in volts, of its modules' type and count; none
        /// without a type or a module.
        #[serde(skip_serializing_if = "Option::is_none")]
        cold_voltage: Option<f64>,
    },
    /// Where a roof item lies, and whether it has lost that place.
    #[serde(rename_all = "camelCase")]
    RoofItem {
        part: Id,
        face: Id,
        centre: Flat,
        needs_new_place: bool,
    },
}

/// Meshes and derived values by element id. A roof face's mesh is under the face's id, a wall's
/// under its wall-line edge's.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reading {
    pub meshes: BTreeMap<Id, Mesh>,
    pub derived: BTreeMap<Id, Derived>,
}

/// What an operation changed.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Answer {
    pub created: Vec<Id>,
    pub deleted: Vec<Id>,
    /// The changed meshes and the touched elements' values.
    pub changed: Reading,
    pub warnings: Vec<Warning>,
    /// The flow lines new or changed, and those gone without points (#984), by what each runs
    /// from.
    pub lines: Vec<crate::Line>,
}

/// Why the engine refused, worded by the host. Stable: a code is never renamed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "snake_case")]
pub enum Code {
    /// A face would have no area.
    CollapsingFace,
    /// A module would cross its face's setback, or come nearer a dormer's wall line than it.
    CrossedSetback,
    /// An opening would reach above its wall's top edge: the eave, or on a gable wall the roof
    /// above it.
    AboveWallTop,
    /// A face's outline would cross or touch itself, or a drawing's line another.
    CrossingFace,
    /// A broadleaf's crown would reach the ground: its height not over its crown's width.
    CrownOnGround,
    /// A door would stand off the ground: with a sill, or in a wall whose foot is not on the
    /// ground.
    DoorOffGround,
    /// A warning: a string's open-circuit voltage at −10 °C exceeds its inverter's maximum DC
    /// input voltage (ADR 34).
    OverMaximumVoltage,
    /// A warning: a string's open-circuit voltage at −10 °C stays under its input's start voltage.
    UnderStartVoltage,
    /// A warning: a string's maximum-power voltage at a 70 °C cell lies under its input's window.
    UnderWindow,
    /// A warning: a string's maximum-power voltage at −10 °C lies over its input's window.
    OverWindow,
    /// A warning: the strings in parallel on an input sum over its maximum current.
    OverMaximumCurrent,
    /// A warning: the strings in parallel on an input differ in module count.
    UnequalStrings,
    /// A warning: a string names an input its inverter does not have.
    LackingInput,
    /// A warning: a string names no inverter or no input.
    OnNoInput,
    /// A warning: an optimizer's modules' open-circuit voltage at −10 °C on one of its inputs
    /// exceeds its maximum input voltage.
    OptimizerOverInputVoltage,
    /// A warning: its modules' short-circuit current exceeds its maximum input current.
    OptimizerOverInputCurrent,
    /// A warning: its modules' peak power exceeds its maximum input power.
    OptimizerOverInputPower,
    /// A warning: a micro-inverter's modules' open-circuit voltage at −10 °C on one of its inputs
    /// exceeds the input's maximum voltage.
    MicroInverterOverInputVoltage,
    /// A warning: a micro-inverter's module's short-circuit current exceeds its input's maximum.
    MicroInverterOverInputCurrent,
    /// A warning: its modules' open-circuit voltage at −10 °C on one input stays under its start
    /// voltage.
    MicroInverterUnderStartVoltage,
    /// A warning: its modules' maximum-power voltage at a 70 °C cell lies under its input's
    /// window.
    MicroInverterUnderWindow,
    /// A warning: its modules' maximum-power voltage at −10 °C lies over its input's window.
    MicroInverterOverWindow,
    /// A warning: a micro-inverter is on no AC circuit.
    MicroInverterOnNoCircuit,
    /// A warning: an AC circuit holds more micro-inverters than the smallest "most on one
    /// circuit" among their types.
    OverCircuitCount,
    /// A drag is running: only its preview, commit and cancel are taken, and `pick` and
    /// `nearby`.
    DragRunning,
    /// Attach's modules would be in two strings, or in a string and in none, under one optimizer.
    AcrossStrings,
    /// A second equipment object of one kind for one device (ADR 34): the one that stands.
    DevicePlaced,
    /// A document names one id twice.
    DuplicateId,
    /// A fixed face is not edited: changing it means tracing it again.
    FixedFace,
    /// The grid object is never deleted (ADR 34): it goes with the last building.
    GridStays,
    /// A document holds an id its counter has not reached.
    IdBeyondCounter,
    /// An equipment object on the ground would stand inside a part's wall line (ADR 34).
    InsideBuilding,
    /// A building's name blank or past 80 characters.
    InvalidName,
    /// A car place's body would be no SHA-256 digest in lowercase hex.
    InvalidBody,
    /// A colour that is not `#rrggbb`.
    InvalidColour,
    /// A document's key blank or past 64 characters.
    InvalidKey,
    /// A number is not finite, or outside what its argument allows.
    InvalidNumber,
    /// A document is not this format's JSON.
    MalformedDocument,
    /// A string would run through modules of a second module type (ADR 34).
    MixedModuleType,
    /// Attach would leave modules over: their count is no multiple of what the type serves.
    ModulesLeftOver,
    /// A warning: a reshape took away the modules of the roof faces it removed; the ids are theirs.
    ModulesRemoved,
    /// Attach names a module that already has an optimizer or a micro-inverter.
    ModuleHasDevice,
    /// Wire names a module under a micro-inverter: it is in no string.
    ModuleHasMicroInverter,
    /// Attach names a module already in a string, for a micro-inverter.
    ModuleWired,
    /// An overhang under zero.
    NegativeOverhang,
    /// A face without a base edge has no pitch to set.
    NoBaseEdge,
    /// No drag is running.
    NoDrag,
    /// A warning: auto-stringing left modules in no string, as no cut into equal strings
    /// holds them (ADR 35).
    NoEqualCut,
    /// Auto-stringing finds no free input on its inverter; as a warning, for the modules of a
    /// field the inputs did not reach.
    NoFreeInput,
    /// Lay row or Fill face on a face without a field, and the document holds no module type.
    NoModuleType,
    /// Auto-stringing on a face that holds no module in no string.
    NoUnwiredModule,
    /// No wall asked has room for the item added; Fill face finds no free roof a module fits on.
    NoRoom,
    /// Lines that close no loop, or whose loops make no single outline.
    NoOutline,
    /// Reshape of a building no ready roof made: one drawn by hand, or from a template.
    NoReadyRoof,
    /// No step is left to give again.
    NothingToRedo,
    /// No step is left to take back.
    NothingToUndo,
    /// An item would stand on a wall of an open part, which has none.
    OpenPart,
    /// A preview names another operation than its drag began with.
    OtherOperation,
    /// A dormer or a roof item would not lie wholly on its face, or its face is gone.
    OffFace,
    /// A module would reach past the ends or over the top of the railing side it hangs on, or
    /// its balcony or railing is gone.
    OffRailing,
    /// A warning: a part narrower than its overhangs took them shrunk to fit.
    OverhangShrunk,
    /// An opening would share wall with another, or a balcony's slab cross one.
    OverlappingOpening,
    /// A balcony would overlap another between slab underside and railing top, or an opening
    /// cross a balcony's slab.
    OverlappingBalcony,
    /// A part placed, traced, moved or turned would stand where another part on the same face
    /// stands.
    OverlappingPart,
    /// A roof item would overlap another one it may not: of roof items only two roof chimneys
    /// may overlap. A module would overlap a roof item.
    OverlappingRoofItem,
    /// A module would overlap another, or come nearer it than 2 cm.
    OverlappingModule,
    /// A wall item would reach past an end of its wall.
    PastWallEnd,
    /// A rack field would stand on a face that is not level (ADR 35 *Racks*).
    PitchedFace,
    /// A rack field's rows would touch: its row spacing is not past a row's depth.
    RowsTouch,
    /// A scene-wired string's count, plane and module type are its placed modules' (ADR 34).
    SceneWired,
    /// A fence would have fewer than two points.
    TooFewPoints,
    /// A rack field would hold more modules than the most one holds (ADR 35 *Racks*).
    TooManyModules,
    /// A type would be deleted that a module field or a string is of.
    TypeInUse,
    /// A building made, moved, turned or sized would have its walls touch or cross another
    /// building's.
    TouchingBuilding,
    /// A ready roof's wall line would lie along another building's wall, sharing no ground with
    /// it: placed again with `against` naming that building, it stands there (ADR 30).
    AgainstBuilding,
    UnknownField,
    UnknownFormatVersion,
    UnknownId,
    /// An id names an element of a kind the operation does not take.
    WrongKind,
}

/// A refused call: the scene is as before it.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Refusal {
    pub code: Code,
    /// The offending elements, for the host to draw red.
    pub ids: Vec<Id>,
}

/// Something the person should know about an operation that went through.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Warning {
    pub code: Code,
    pub ids: Vec<Id>,
}

/// A datasheet limit the plant is over (ADR 34); it warns and never refuses.
///
/// `ids` are the strings it concerns, those in parallel on an input for the input's; an
/// optimizer's string and the optimizer; a micro-inverter's AC circuit and the micro-inverter, or
/// the micro-inverter alone on none; an AC circuit. `device` and `input` are where strings are
/// wired, as far as they name them.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub code: Code,
    pub ids: Vec<Id>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub input: Option<u32>,
    /// Volts, amperes or watts, as the limit is.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub figure: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub limit: Option<f64>,
}

impl Refusal {
    pub(crate) const fn of(code: Code) -> Self {
        Self {
            code,
            ids: Vec::new(),
        }
    }

    /// Refuses `id`, which the operation found nowhere it looked: an element of another kind
    /// (`wrong_kind`) where the scene is `known` to hold it, else `unknown_id`.
    pub(crate) fn missing(known: bool, id: Id) -> Self {
        Self {
            code: if known {
                Code::WrongKind
            } else {
                Code::UnknownId
            },
            ids: vec![id],
        }
    }
}
