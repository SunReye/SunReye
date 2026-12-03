//! The geometry engine (ADRs 30, 31): one scene of buildings, edited only by named operations.
//!
//! Metres, right-handed: +x east, -z north, +y up. Every element has a permanent [`Id`].
//!
//! The [`Engine`] is the whole interface. An operation is one module under `ops`, declared and
//! listed in `ops/mod.rs`.

#![expect(
    clippy::suboptimal_flops,
    reason = "a fused multiply is a library call in WASM, so the geometry is written without one"
)]

mod ac_circuits;
mod answer;
mod arms;
mod bake_key;
mod checks;
mod devices;
mod document;
mod draft;
mod elements;
mod engine;
mod fit;
mod flat;
mod ground;
mod instant;
mod items;
mod kept;
mod landing;
mod lines;
mod maps;
mod modules;
mod nearby;
mod ops;
mod parts;
mod pick;
mod plant;
mod polygon;
mod posts;
mod reading;
mod rectangle;
mod results;
mod roof;
mod scene;
mod shading;
mod silhouette;
mod strings;

pub use answer::{Answer, Check, Code, Derived, Finish, Mesh, Reading, Refusal, Run, Warning};
pub use elements::{Element, Kind};
pub use engine::Engine;
pub use fit::{Fit, Fitting};
pub use ground::{Crown, Obstacle, ObstacleKind, SurfaceFinish};
pub use instant::{
    CircuitPower, InputPower, InstantResults, InverterPower, MicroInverterPower, StringPower,
};
pub use items::{EquipmentKind, Light, OpeningKind};
pub use landing::{Landed, Landing};
pub use lines::{Current, Line, Source};
pub use maps::{FaceMap, MapRun, Maps};
pub use nearby::{NearEdge, NearPoint, Nearby, Reach};
pub use ops::*;
pub use parts::YearPart;
pub use pick::{Hit, Ray, Struck, WallSpot};
pub use rectangle::Rectangle;
pub use results::{
    AcCopper, AcSide, Cables, ChainYear, CircuitYear, Copper, InputYear, InverterYear, Lifetime,
    LossYear, MicroInverterYear, ModuleYear, Months, Neighbour, Shown, Steps, StringYear,
    YearResults, YearRun,
};
pub use scene::{Covering, Id, LevelLine, Standing};
pub use shading::{ShadeFace, ShadeSolid, Shading, Solid};
pub use silhouette::Silhouette;
pub use strings::{DeviceTypes, Limits, PvString, Wired, ranges};

#[cfg(test)]
mod tests;
