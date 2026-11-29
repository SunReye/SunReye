//! What the engine answers (ADR 31).

use std::collections::BTreeMap;

use serde::Serialize;

use crate::flat::Flat;
use crate::scene::Covering;
use crate::{Id, LevelLine};

/// Triangles: `positions` holds x, y, z per corner, `indices` three corners per triangle,
/// counter-clockwise seen from outside.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Mesh {
    pub positions: Vec<f32>,
    pub indices: Vec<u32>,
    /// The part's own colour, `#rrggbb`, drawn as a flat tint; none for the clay (ADR 35).
    pub tint: Option<String>,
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
}

/// Why the engine refused, worded by the host. Stable: a code is never renamed.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(serde::Deserialize))]
#[serde(rename_all = "snake_case")]
pub enum Code {
    /// A face would have no area.
    CollapsingFace,
    /// A face's outline would cross or touch itself, or a drawing's line another.
    CrossingFace,
    /// A drag is running: only its preview, commit and cancel are taken, and `pick` and
    /// `nearby`.
    DragRunning,
    /// A document names one id twice.
    DuplicateId,
    /// A fixed face is not edited: changing it means tracing it again.
    FixedFace,
    /// A document holds an id its counter has not reached.
    IdBeyondCounter,
    /// A building's name blank or past 80 characters.
    InvalidName,
    /// A colour that is not `#rrggbb`.
    InvalidColour,
    /// A number is not finite, or outside what its argument allows.
    InvalidNumber,
    /// A document is not this format's JSON.
    MalformedDocument,
    /// An overhang under zero.
    NegativeOverhang,
    /// A face without a base edge has no pitch to set.
    NoBaseEdge,
    /// No drag is running.
    NoDrag,
    /// Lines that close no loop, or whose loops make no single outline.
    NoOutline,
    /// No step is left to give again.
    NothingToRedo,
    /// No step is left to take back.
    NothingToUndo,
    /// A preview names another operation than its drag began with.
    OtherOperation,
    /// A dormer would not stand wholly on its face.
    OffFace,
    /// A warning: a part narrower than its overhangs took them shrunk to fit.
    OverhangShrunk,
    /// A part placed, traced or moved would stand where another part on the same face stands.
    OverlappingPart,
    /// A building made, moved, turned or sized would have its walls touch or cross another
    /// building's.
    TouchingBuilding,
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

impl Refusal {
    pub(crate) const fn of(code: Code) -> Self {
        Self {
            code,
            ids: Vec::new(),
        }
    }
}
