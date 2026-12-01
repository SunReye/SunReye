//! The read `landing` (ADR 31, #966): where a tap in Lay row would lay its module, by Lay row's
//! own snap and fit, for the editor's ghost. It edits nothing and is no step.

use serde::{Deserialize, Serialize};

use crate::flat::Flat;
use crate::items::pane::FIELD;
use crate::modules::fit::{Bed, area};
use crate::modules::held;
use crate::modules::laying;
use crate::modules::{Orientation, Side};
use crate::ops::{Target, typed};
use crate::scene::Scene;
use crate::{Code, Id, Refusal};

/// A place on a roof face or a railing side to land a module at.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Landing {
    /// A roof face, or a fixed one; with `side`, a balcony.
    pub face: Id,
    /// The side of the balcony's railing the module would hang on.
    #[serde(default)]
    pub side: Option<Side>,
    /// Where the pointer is, x and z, seen from above.
    pub at: Flat,
    /// None: the field's, else portrait.
    #[serde(default)]
    pub orientation: Option<Orientation>,
}

/// Where the module would lie, as a read carries a module's place, and why it would not fit.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Landed {
    pub corner: [f64; 3],
    pub across: [f64; 3],
    pub up: [f64; 3],
    /// What a tap would be refused with, naming what is in its way.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub refused: Option<Refusal>,
}

/// The ghost's own id in a refusal: no element has it, and the answer leaves it out.
const GHOST: Id = Id(u64::MAX);

/// Where a tap at `landing` on `scene` would lay its module.
///
/// # Errors
/// A number that is not finite, a face that is no roof face, or no module type to lay.
pub fn landed(scene: &Scene, landing: &Landing) -> Result<Landed, Refusal> {
    if !landing.at.iter().all(|at| at.is_finite()) {
        return Err(Refusal::of(Code::InvalidNumber));
    }

    let target = Target::of(landing.face, landing.side);
    let (at, carrier) = target.located(scene)?;
    let building = scene
        .buildings
        .get(at)
        .ok_or(Refusal::of(Code::UnknownId))?;
    let field = held::of(building, &scene.module_types).find(|holding| holding.lies_on(carrier));
    let (_, size, _) = typed(scene, field, landing.orientation)?;
    let bed =
        Bed::on(building, carrier, &scene.module_types, |_| true).ok_or_else(|| target.gone())?;
    let others: Vec<_> = bed.modules.iter().map(|&(_, area)| area).collect();
    let pressed = bed.sheet.pressed(landing.at, size);
    let corner = laying::row(pressed, pressed, size, &others)
        .first()
        .copied()
        .unwrap_or(pressed);
    let refused = bed
        .refusal(GHOST, area(corner, size))
        .map(|refusal| Refusal {
            ids: refusal.ids.into_iter().filter(|&id| id != GHOST).collect(),
            ..refusal
        });
    let [across, up] = bed.sheet.axes();

    Ok(Landed {
        corner: bed.sheet.point(corner, FIELD),
        across: across.map(|at| at * size[0]),
        up: up.map(|at| at * size[1]),
        refused,
    })
}
