use serde::{Deserialize, Serialize};

use super::rotate::about;
use crate::draft::Draft;
use crate::scene::{Building, EAVE_OVERHANG, Face, Recipe};
use crate::{Code, Id, Refusal};

/// A ready roof (ADR 35) as a new building of one part over a rectangle square to the axes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlaceRoof {
    pub roof: ReadyRoof,
    /// The wall line's north-west corner, before any turn.
    pub corner: [f64; 2],
    /// The wall line's size along x, before any turn.
    pub width: f64,
    /// The wall line's size along z, before any turn.
    pub depth: f64,
    pub eave_height: f64,
    /// The roof's highest point over the wall line: a ridge, an apex or a Pultdach's high side.
    /// A Flachdach has none.
    pub top: f64,
    /// Degrees it is turned about its corner, clockwise seen from above.
    #[serde(default)]
    pub turn: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ReadyRoof {
    /// Its ridge along x.
    Satteldach,
    /// Its high side to the north.
    Pultdach,
    Flachdach,
    /// Its ridge along the longer side, every face at one pitch.
    Walmdach,
    Zeltdach,
}

impl PlaceRoof {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let building = self.building(|| draft.id())?;

        draft.scene.buildings.push(building);

        Ok(())
    }

    /// The building this roof makes, its ids taken from `id`.
    pub(super) fn building(&self, mut id: impl FnMut() -> Id) -> Result<Building, Refusal> {
        let (width, depth) = (self.width, self.depth);
        let sloped = self.roof != ReadyRoof::Flachdach;
        let [x, z] = self.corner;
        let sound = [width, depth, self.eave_height, self.top, x, z, self.turn]
            .iter()
            .all(|number| number.is_finite());

        if !sound || width < 0.0 || depth < 0.0 || self.eave_height <= 0.0 {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        if sloped && self.top <= self.eave_height {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        if width * depth <= 0.0 {
            return Err(Refusal::of(Code::CollapsingFace));
        }

        let turned = about([0.0, 0.0], self.turn);
        // North-west, south-west, south-east, north-east: the west, south, east and north sides.
        let corners = [[0.0, 0.0], [0.0, depth], [width, depth], [width, 0.0]].map(|corner| {
            let [east, south] = turned(corner);

            [x + east, z + south]
        });
        let mut building = Building::walled(&corners, self.eave_height, &mut id);

        for (side, run) in self.runs() {
            self.face(&mut building, side, run, id());
        }

        building.recipe = Some(Recipe::ReadyRoof(self.clone()));

        Ok(building)
    }

    /// Each face's side of the wall line, counted from the west one, and how far in from it the
    /// face reaches the top; nothing for a level face.
    fn runs(&self) -> Vec<(usize, Option<f64>)> {
        let (across, along) = (self.width / 2.0, self.depth / 2.0);
        let hipped = across.min(along);

        match self.roof {
            ReadyRoof::Satteldach => vec![(1, Some(along)), (3, Some(along))],
            ReadyRoof::Pultdach => vec![(1, Some(self.depth))],
            ReadyRoof::Flachdach => vec![(0, None)],
            ReadyRoof::Walmdach => (0..4).map(|side| (side, Some(hipped))).collect(),
            ReadyRoof::Zeltdach => vec![
                (0, Some(across)),
                (1, Some(along)),
                (2, Some(across)),
                (3, Some(along)),
            ],
        }
    }

    fn face(&self, building: &mut Building, side: usize, run: Option<f64>, id: Id) {
        let Some(part) = building.parts.first_mut() else {
            return;
        };
        let eave = run.and_then(|_| part.wall_line.get_mut(side));
        let base_edge = eave.map(|eave| {
            eave.overhang = EAVE_OVERHANG;
            eave.edge
        });
        let rise = self.top - self.eave_height;

        part.faces.push(Face {
            id,
            pitch: run.map_or(0.0, |run| (rise / run).atan().to_degrees()),
            base_edge,
            height: base_edge.is_none().then_some(self.eave_height),
        });
    }
}
