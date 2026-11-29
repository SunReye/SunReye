//! What stands on the ground beside the buildings (ADR 35): obstacles now; ground surfaces,
//! fences and car places join here (#951). Each names no building: it has a place of its own on
//! the ground, kept in the scene's `ground` list.
//!
//! A new kind is a variant of [`OnGround`], a module here, and an arm in each function below:
//! the matches are exhaustive, so the compiler names every one.

mod obstacle;

pub use obstacle::{Crown, Obstacle, ObstacleKind, Size, Sized};

use serde::{Deserialize, Serialize};

use crate::flat::Flat;
use crate::scene::Scene;
use crate::{Code, Derived, Id, Mesh, Refusal, Solid};

/// One thing on the ground, by kind.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum OnGround {
    Obstacle { id: Id, obstacle: Obstacle },
}

impl OnGround {
    pub const fn id(&self) -> Id {
        match *self {
            Self::Obstacle { id, .. } => id,
        }
    }

    /// Gives it the id `to`: a copy's.
    pub const fn rename(&mut self, to: Id) {
        match self {
            Self::Obstacle { id, .. } => *id = to,
        }
    }

    /// Why it could not stand where it is, by its kind's rule.
    pub fn broken(&self) -> Option<Code> {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.broken(),
        }
    }

    /// Carried `by` metres along x and z.
    pub fn moved(&mut self, by: Flat) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.moved(by),
        }
    }

    /// Turned `angle` degrees clockwise seen from above, its place landing where `turned` says.
    pub fn turned(&mut self, turned: impl Fn(Flat) -> Flat, angle: f64) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.turned(turned, angle),
        }
    }

    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.reach(),
        }
    }

    /// What the engine reads of it.
    pub fn derived(&self) -> Derived {
        match *self {
            Self::Obstacle { obstacle, .. } => Derived::Obstacle {
                obstacle,
                along: obstacle.along(),
            },
        }
    }

    pub fn drawn(&self) -> Mesh {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.drawn(),
        }
    }

    /// Its shading faces and solids (ADR 35 *Physics*): an explicit allow-list by kind so any
    /// kind added later (ground surfaces, fences, car places) shades nothing unless listed here.
    pub fn shading(&self) -> (Vec<Vec<[f64; 3]>>, Vec<Solid>) {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.shading(),
        }
    }

    /// Which obstacle it is, as the elements list it.
    pub const fn listed(&self) -> ObstacleKind {
        match self {
            Self::Obstacle { obstacle, .. } => obstacle.kind(),
        }
    }
}

/// Whether `id` is on the ground in `scene`.
pub fn holds(scene: &Scene, id: Id) -> bool {
    scene.ground.iter().any(|on| on.id() == id)
}

/// Resizes `id` on the ground to `size`.
///
/// # Errors
/// Where it has no such size (`wrong_kind`), or the size breaks its rule: naming it.
pub fn sized(scene: &mut Scene, id: Id, size: Size) -> Result<(), Refusal> {
    let refused = |code| Refusal {
        code,
        ids: vec![id],
    };
    let on = scene.ground.iter_mut().find(|on| on.id() == id);
    let on = on.ok_or_else(|| refused(Code::UnknownId))?;

    match on {
        OnGround::Obstacle { obstacle, .. } => {
            *obstacle = obstacle
                .sized(size)
                .ok_or_else(|| refused(Code::WrongKind))?;
        }
    }

    on.broken().map_or(Ok(()), |code| Err(refused(code)))
}
