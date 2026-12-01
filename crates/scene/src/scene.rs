//! The stored scene (ADR 30). Walls, roof outlines, ridges and heights are derived, never stored.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sunreye_pv::{BatteryType, InverterType, MicroInverterType, OptimizerType};

use crate::ac_circuits::AcCircuit;
use crate::devices::{Device, Type};
use crate::flat::Flat;
use crate::ground::OnGround;
use crate::items::{Balcony, Chimney, Equipment, ExistingPv, Opening, Rack, Window};
use crate::modules::{ModuleField, ModuleType};
use crate::strings::PvString;
use crate::{LHouse, PlaceRoof};

/// An element's permanent id: an integer from the scene's one counter, never reused.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(transparent)]
pub struct Id(pub u64);

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scene {
    pub buildings: Vec<Building>,
    /// What stands on the ground beside them: obstacles (ADR 35).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ground: Vec<OnGround>,
    /// The module types its fields are of, by value (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub module_types: Vec<ModuleType>,
    /// The optimizer types its optimizers are of, by value (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub optimizer_types: Vec<Type<OptimizerType>>,
    /// The optimizers on its modules (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub optimizers: Vec<Device>,
    /// The micro-inverter types its micro-inverters are of, by value (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub micro_inverter_types: Vec<Type<MicroInverterType>>,
    /// The micro-inverters on its modules (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub micro_inverters: Vec<Device>,
    /// The strings, which the core derives its rows from (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub strings: Vec<PvString>,
    /// The AC circuits its micro-inverters are wired into (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ac_circuits: Vec<AcCircuit>,
    /// The inverter types of the plant's devices by device id, by value (ADR 27, 34).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub inverter_types: BTreeMap<u32, InverterType>,
    /// The battery types of the plant's devices by device id, by value.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub battery_types: BTreeMap<u32, BatteryType>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Building {
    pub id: Id,
    /// A label for the list of roofs (ADR 35): not blank, at most 80 characters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub points: Vec<Point>,
    pub edges: Vec<Edge>,
    pub parts: Vec<Part>,
    /// What generated it, until an edit of its shape drops it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recipe: Option<Recipe>,
    /// What stands on its walls and lies on its roof faces.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<Item>,
    /// The module fields on its roof faces (ADR 34).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fields: Vec<ModuleField>,
}

/// Something anchored to a wall or a roof face by ids (ADR 30). It is kept when its place goes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Item {
    /// Stands on its part's wall over `edge`, from `offset` metres after the edge's start, for
    /// `width` metres along it.
    Wall {
        id: Id,
        part: Id,
        edge: Id,
        offset: f64,
        width: f64,
        /// What it is (ADR 35); none for one that is only a place.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        object: Option<WallKind>,
    },
    /// Lies on the roof face `face` of its part, about the plan position `centre`.
    Roof {
        id: Id,
        part: Id,
        face: Id,
        centre: Flat,
        /// What it is (ADR 35); none for one that is only a place.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        object: Option<RoofKind>,
    },
}

/// What stands on a wall (ADR 35), beside its place as a wall item. A kind that stands on a wall
/// joins here, and in `items`.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum WallKind {
    Opening(Opening),
    Balcony(Balcony),
    /// An equipment object (ADR 34), hung outside its wall.
    Equipment(Equipment),
}

/// What lies on a roof face (ADR 35), beside its place as a roof item. A kind that lies on a
/// roof face joins here, and in `items::lying`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RoofKind {
    #[serde(rename = "roofChimney")]
    Chimney(Chimney),
    #[serde(rename = "roofWindow")]
    Window(Window),
    #[serde(rename = "existingPv")]
    ExistingPv(ExistingPv),
    /// A rack field (ADR 35 *Racks*): its recipe and its modules' ids.
    #[serde(rename = "rackField")]
    Rack(Rack),
}

impl Item {
    pub const fn id(&self) -> Id {
        match *self {
            Self::Wall { id, .. } | Self::Roof { id, .. } => id,
        }
    }

    /// The rack field it is, where it is one.
    pub const fn rack(&self) -> Option<&Rack> {
        match self {
            Self::Roof {
                object: Some(RoofKind::Rack(rack)),
                ..
            } => Some(rack),
            Self::Roof { .. } | Self::Wall { .. } => None,
        }
    }

    /// The rack field it is, where it is one, to change.
    pub const fn rack_mut(&mut self) -> Option<&mut Rack> {
        match self {
            Self::Roof {
                object: Some(RoofKind::Rack(rack)),
                ..
            } => Some(rack),
            Self::Roof { .. } | Self::Wall { .. } => None,
        }
    }

    /// Its own id and its modules', where it holds some.
    pub fn ids(&self) -> impl Iterator<Item = Id> + '_ {
        let racked = self.rack().map_or(&[][..], |rack| rack.modules.as_slice());

        std::iter::once(self.id()).chain(racked.iter().flatten().flatten().copied())
    }

    /// The part it stands or lies on.
    pub const fn part(&self) -> Id {
        match *self {
            Self::Wall { part, .. } | Self::Roof { part, .. } => part,
        }
    }
}

/// A generator and its arguments.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "generator", rename_all = "camelCase")]
pub enum Recipe {
    ReadyRoof(PlaceRoof),
    LHouse(LHouse),
}

/// The rectangle a recipe's building is made over, and its heights.
pub struct Frame<'recipe> {
    /// Its north-west corner, before any turn.
    pub corner: &'recipe mut Flat,
    pub width: &'recipe mut f64,
    pub depth: &'recipe mut f64,
    pub eave_height: &'recipe mut f64,
    pub top: &'recipe mut f64,
    /// Degrees it is turned about its corner, clockwise seen from above.
    pub turn: &'recipe mut f64,
}

impl Recipe {
    /// What every generator takes: where its building stands, how large and how high.
    pub const fn frame(&mut self) -> Frame<'_> {
        match self {
            Self::ReadyRoof(PlaceRoof {
                corner,
                width,
                depth,
                eave_height,
                top,
                turn,
                ..
            })
            | Self::LHouse(LHouse {
                corner,
                width,
                depth,
                eave_height,
                top,
                turn,
            }) => Frame {
                corner,
                width,
                depth,
                eave_height,
                top,
                turn,
            },
        }
    }

    /// Takes the recipe along with its building: `place` says where a plan position lands, and
    /// `angle` how far the building turned, in degrees clockwise seen from above.
    pub fn turn(&mut self, place: impl Fn(Flat) -> Flat, angle: f64) {
        let frame = self.frame();

        *frame.corner = place(*frame.corner);
        *frame.turn = (*frame.turn + angle).rem_euclid(360.0);
    }

    /// Lifts everything it makes by `by` metres: its pitches stay.
    pub fn lift(&mut self, by: f64) {
        let frame = self.frame();

        *frame.eave_height += by;
        *frame.top += by;
    }
}

/// A plan position; its height comes from its faces' planes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Point {
    pub id: Id,
    pub x: f64,
    pub z: f64,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Edge {
    pub id: Id,
    pub from: Id,
    pub to: Id,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Part {
    pub id: Id,
    /// What it stands on: its heights are measured from there.
    #[serde(default, skip_serializing_if = "Standing::grounded")]
    pub standing: Standing,
    /// Counter-clockwise seen from above.
    pub wall_line: Vec<WallEdge>,
    /// The walls' top, on the wall line.
    pub eave_height: f64,
    pub faces: Vec<Face>,
    /// Faces no base edge and pitch give, beside the roof worked out from `faces`.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fixed_faces: Vec<FixedFace>,
    /// Its roof faces' tint, `#rrggbb`; without one their grey (ADR 35).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roof_colour: Option<String>,
    /// Its walls' tint, `#rrggbb`; without one clay.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub wall_colour: Option<String>,
    /// No walls: a post at each free corner (ADR 30, *An open part*).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub open: bool,
    /// What is known of its roof faces, at most one note a face (ADR 35).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub face_notes: Vec<FaceNote>,
}

/// What is known of one roof face, and its setback (ADR 35). A face without one has an unknown
/// covering, an estimated pitch and the usual setback.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FaceNote {
    pub face: Id,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub covering: Option<Covering>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pitch_confirmed: bool,
    /// Metres modules keep from its edges; none for the usual 0.3 m.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub setback: Option<f64>,
}

/// What a roof face is covered with.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Covering {
    Tiles,
    Slate,
    SheetMetal,
    Bitumen,
    Glass,
}

/// What a part stands on (ADR 30).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Standing {
    #[default]
    Ground,
    /// Level, this far above the ground.
    Height(f64),
    /// A roof face of another part of its building, whose plane it follows.
    Face(Id),
}

impl Standing {
    fn grounded(&self) -> bool {
        *self == Self::Ground
    }
}

/// An edge of a wall line and of the roof outline over it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct WallEdge {
    pub edge: Id,
    /// How far, measured level, the roof reaches past the wall.
    pub overhang: f64,
}

/// A roof face: a pitch in degrees rising from its base edge at its part's eave height, or from
/// a level line on another face; or pitch 0 at a height.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Face {
    pub id: Id,
    pub pitch: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_edge: Option<Id>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height: Option<f64>,
    /// Without a base edge: the level line through its lowest point.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub level_line: Option<LevelLine>,
}

/// The level line a face without a base edge rises from (ADR 30): it lies on another face of
/// its part, so it stores no height and no place of its own.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LevelLine {
    /// The face it lies on.
    pub face: Id,
    /// Metres in from that face's own line, its base edge or its level line.
    pub inset: f64,
}

/// A roof face kept as it was imported (ADR 30): drawn and shading, never edited.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FixedFace {
    pub id: Id,
    /// Its corners, each x, y, z, counter-clockwise seen from outside.
    pub polygon: Vec<[f64; 3]>,
}

/// The overhang a roof-outline edge starts with at an eave, and at a verge.
pub const EAVE_OVERHANG: f64 = 0.5;
pub const VERGE_OVERHANG: f64 = 0.3;

/// Whether `name` may be a building's: not blank, at most 80 characters.
pub fn named(name: &str) -> bool {
    !name.trim().is_empty() && name.chars().count() <= 80
}

/// Whether `colour` is one a part may carry: `#rrggbb`, in either case.
pub fn coloured(colour: &str) -> bool {
    colour.len() == 7
        && colour.starts_with('#')
        && colour
            .bytes()
            .skip(1)
            .all(|digit| digit.is_ascii_hexdigit())
}

impl Scene {
    /// Every element's id, in document order.
    pub fn ids(&self) -> Vec<Id> {
        let ground = self.ground.iter().flat_map(OnGround::ids);

        let types = self.module_types.iter().map(|module_type| module_type.id);
        let optimizer_types = self.optimizer_types.iter().map(|held| held.id);
        let optimizers = self.optimizers.iter().map(|optimizer| optimizer.id);
        let micro_types = self.micro_inverter_types.iter().map(|held| held.id);
        let micros = self.micro_inverters.iter().map(|micro| micro.id);
        let strings = self.strings.iter().map(|string| string.id);
        let circuits = self.ac_circuits.iter().map(|circuit| circuit.id);

        self.buildings
            .iter()
            .flat_map(Building::ids)
            .chain(ground)
            .chain(types)
            .chain(optimizer_types)
            .chain(optimizers)
            .chain(micro_types)
            .chain(micros)
            .chain(strings)
            .chain(circuits)
            .collect()
    }

    /// Drops the note of every face that is no longer its part's: a note goes with its face.
    pub fn forget_lost_notes(&mut self) {
        for part in self
            .buildings
            .iter_mut()
            .flat_map(|building| &mut building.parts)
        {
            let notes = part.face_notes.iter().map(|note| note.face);
            let lost: Vec<Id> = notes.filter(|&face| !part.roofed(face)).collect();

            part.face_notes.retain(|note| !lost.contains(&note.face));
        }
    }
}

impl Building {
    /// A building of one part over the wall line `corners`, counter-clockwise seen from above,
    /// with no roof face yet and every edge a verge.
    pub fn walled(corners: &[Flat], eave_height: f64, mut id: impl FnMut() -> Id) -> Self {
        let (building, part) = (id(), id());
        let points: Vec<Point> = corners
            .iter()
            .map(|&[x, z]| Point { id: id(), x, z })
            .collect();
        let edges: Vec<Edge> = points
            .iter()
            .zip(points.iter().cycle().skip(1))
            .map(|(from, to)| Edge {
                id: id(),
                from: from.id,
                to: to.id,
            })
            .collect();
        let wall_line = edges.iter().map(|edge| WallEdge {
            edge: edge.id,
            overhang: VERGE_OVERHANG,
        });

        Self {
            id: building,
            name: None,
            points,
            parts: vec![Part::new(
                part,
                Standing::Ground,
                wall_line.collect(),
                eave_height,
                Vec::new(),
            )],
            edges,
            recipe: None,
            items: Vec::new(),
            fields: Vec::new(),
        }
    }

    /// Its own id and every element's, in document order.
    pub fn ids(&self) -> impl Iterator<Item = Id> {
        let parts = self.parts.iter().flat_map(|part| {
            std::iter::once(part.id)
                .chain(part.faces.iter().map(|face| face.id))
                .chain(part.fixed_faces.iter().map(|face| face.id))
        });

        std::iter::once(self.id)
            .chain(self.points.iter().map(|point| point.id))
            .chain(self.edges.iter().map(|edge| edge.id))
            .chain(parts)
            .chain(self.items.iter().flat_map(Item::ids))
            .chain(self.fields.iter().flat_map(ModuleField::ids))
    }

    /// The plan position an edge starts at and the one it ends at.
    pub fn ends(&self, edge: &Edge) -> Option<[Flat; 2]> {
        let at = |id| {
            let point = self.points.iter().find(|point| point.id == id)?;
            Some([point.x, point.z])
        };

        Some([at(edge.from)?, at(edge.to)?])
    }

    pub fn edge(&self, id: Id) -> Option<&Edge> {
        self.edges.iter().find(|edge| edge.id == id)
    }
}

impl Part {
    /// What is known of its roof face `face`, where anything is.
    pub fn note(&self, face: Id) -> Option<&FaceNote> {
        self.face_notes.iter().find(|note| note.face == face)
    }

    /// A part with none of what `set` sets.
    pub const fn new(
        id: Id,
        standing: Standing,
        wall_line: Vec<WallEdge>,
        eave_height: f64,
        faces: Vec<Face>,
    ) -> Self {
        Self {
            id,
            standing,
            wall_line,
            eave_height,
            faces,
            fixed_faces: Vec::new(),
            roof_colour: None,
            wall_colour: None,
            open: false,
            face_notes: Vec::new(),
        }
    }

    /// Whether `face` is one of its roof faces, fixed ones included: what a roof item lies on.
    pub fn roofed(&self, face: Id) -> bool {
        let fixed = self.fixed_faces.iter().map(|face| face.id);

        self.faces
            .iter()
            .map(|face| face.id)
            .chain(fixed)
            .any(|id| id == face)
    }

    /// Its wall line's corners, in the wall line's order.
    pub fn corners(&self, building: &Building) -> Vec<Flat> {
        self.sides(building).iter().map(|side| side.1[0]).collect()
    }

    /// Where each wall-line edge starts and ends, in the wall line's order.
    pub fn sides(&self, building: &Building) -> Vec<(Id, [Flat; 2])> {
        self.wall_line
            .iter()
            .filter_map(|side| Some((side.edge, building.ends(building.edge(side.edge)?)?)))
            .collect()
    }
}
