use serde::Deserialize;

use super::regenerate::reshaped;
use super::{PlaceRoof, ReadyRoof};
use crate::draft::Draft;
use crate::scene::Recipe;
use crate::{Code, Id, Refusal};

/// Makes a generated building again with another ready roof, or its ridge turned a quarter.
///
/// It is made over the same rectangle (ADR 30, *Reshape*): its outline, eave height, name, colours
/// and the items on its walls stay, and an item on a wall that goes needs a new place. A module on
/// a face that goes is removed in the same step, and a warning (`modules_removed`) names them.
/// Refused for a building no ready roof made (`no_ready_roof`).
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Reshape {
    pub building: Id,
    /// The new roof; the building's own where left out.
    #[serde(default)]
    pub roof: Option<ReadyRoof>,
    /// Turns the ridge a quarter.
    #[serde(default)]
    pub turn_ridge: bool,
}

/// The pitch a roof is given where the building had none to keep: a flat one has no top.
const PITCH: f64 = 35.0;

/// `roof`, sloped, at 35°; a kind whose faces differ in pitch takes the top that 35° over its
/// shorter side gives.
fn sloped(roof: &PlaceRoof) -> PlaceRoof {
    roof.pitched(PITCH).unwrap_or_else(|_| {
        let run = roof.width.min(roof.depth) / 2.0;

        PlaceRoof {
            top: roof.eave_height + run * PITCH.to_radians().tan(),
            ..roof.clone()
        }
    })
}

impl Reshape {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let removed = self.made_again(draft)?;

        if !removed.is_empty() {
            draft.warn(Code::ModulesRemoved, removed);
        }

        Ok(())
    }

    /// Makes the building again; the modules it removed.
    fn made_again(&self, draft: &mut Draft<'_>) -> Result<Vec<Id>, Refusal> {
        let (scene, mut id) = draft.split();
        let known = scene.ids().contains(&self.building);
        let Some(building) = scene
            .buildings
            .iter_mut()
            .find(|building| building.id == self.building)
        else {
            return Err(Refusal::missing(known, self.building));
        };
        let Some(Recipe::ReadyRoof(roof)) = &building.recipe else {
            return Err(Refusal {
                code: Code::NoReadyRoof,
                ids: vec![self.building],
            });
        };
        let mut roof = roof.clone();

        if let Some(shape) = self.roof {
            roof.roof = shape;
        }

        roof.turned_ridge ^= self.turn_ridge;

        if roof.roof != ReadyRoof::Flachdach && roof.top <= roof.eave_height {
            roof = sloped(&roof);
        }

        let recipe = Recipe::ReadyRoof(roof);
        let (again, removed) = reshaped(building, &recipe, &mut id)?;

        *building = again;

        Ok(removed)
    }
}
