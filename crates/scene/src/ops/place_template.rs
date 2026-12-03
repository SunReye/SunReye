use serde::{Deserialize, Serialize};

use super::place_roof::{Rise, Shape, made};
use super::{shape, template_openings};
use crate::draft::Draft;
use crate::flat::Flat;
use crate::scene::{Building, Recipe};
use crate::{Code, Id, PlaceRoof, ReadyRoof, Refusal};

/// A template (ADR 35): a starting scene's building at its own size, made by a generator whose
/// recipe it keeps.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlaceTemplate {
    pub template: Template,
    /// Its wall line's north-west corner, before any turn.
    pub corner: Flat,
    /// Degrees it is turned about its corner, clockwise seen from above.
    #[serde(default)]
    pub turn: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Template {
    /// A Satteldach over 10 m by 8 m, its eaves 3 m high, at 35°.
    DetachedHouse,
    /// A Flachdach over 12 m by 10 m, 3 m high.
    Bungalow,
    /// A Walmdach over 11 m by 9 m, its eaves 5.5 m high, at 25°.
    HipRoofHouse,
    /// An [`LHouse`] over 12 m by 12 m, its eaves 5.5 m high, at 35°.
    LHouse,
    /// A Satteldach over 6 m by 10 m, its eaves 6 m high, at 40°: the neighbour it is built
    /// against is not the template's.
    TerraceEnd,
}

impl PlaceTemplate {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        self.built(draft)?;
        template_openings::stand(self.template, draft);

        Ok(())
    }

    /// The template's building, without its openings.
    fn built(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let [run, pitch]: Flat = [4.0, 35.0];
        let roof = match self.template {
            Template::LHouse => {
                let house = LHouse {
                    corner: self.corner,
                    width: 12.0,
                    depth: 12.0,
                    eave_height: 5.5,
                    top: 5.5 + run * pitch.to_radians().tan(),
                    turn: self.turn,
                };
                let building = house.building(|| draft.id())?;
                let parts = building.parts.iter();
                let walls: Vec<Vec<Flat>> = parts.map(|part| part.corners(&building)).collect();

                shape::alone(draft.scene, &[], &walls)?;
                draft.scene.buildings.push(building);

                return Ok(());
            }
            Template::DetachedHouse => {
                self.ready(ReadyRoof::Satteldach, [10.0, 8.0], 3.0, [4.0, 35.0])
            }
            Template::Bungalow => self.ready(ReadyRoof::Flachdach, [12.0, 10.0], 3.0, [0.0, 0.0]),
            Template::HipRoofHouse => {
                self.ready(ReadyRoof::Walmdach, [11.0, 9.0], 5.5, [4.5, 25.0])
            }
            Template::TerraceEnd => {
                self.ready(ReadyRoof::Satteldach, [6.0, 10.0], 6.0, [5.0, 40.0])
            }
        };

        roof.run(draft)
    }

    /// A ready roof where the template stands, its top where a pitch of `pitch` degrees
    /// reaches `run` metres in from its eaves.
    fn ready(
        &self,
        roof: ReadyRoof,
        [width, depth]: Flat,
        eave_height: f64,
        [run, pitch]: Flat,
    ) -> PlaceRoof {
        PlaceRoof {
            roof,
            corner: self.corner,
            width,
            depth,
            eave_height,
            top: eave_height + run * pitch.to_radians().tan(),
            pitch: None,
            turn: self.turn,
            turned_ridge: false,
            against: None,
        }
    }
}

/// An L-house (ADR 35) as a generator: one building of two parts over a rectangle.
///
/// Square to the axes before any turn, a gabled house stands over the north two thirds, its
/// ridge along x. A lower wing runs south from its east half, its ridge along z and its faces
/// at the house's pitch: the ridge meets the house's wall a quarter of the house's rise under
/// its eaves, so the wing's roof ends under the house's overhang.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct LHouse {
    /// The rectangle's north-west corner, before any turn.
    pub corner: Flat,
    /// The rectangle's size along x, before any turn.
    pub width: f64,
    /// The rectangle's size along z, before any turn.
    pub depth: f64,
    /// The house's; the wing's follows from it.
    pub eave_height: f64,
    /// The house's ridge.
    pub top: f64,
    /// Degrees it is turned about its corner, clockwise seen from above.
    #[serde(default)]
    pub turn: f64,
}

impl LHouse {
    /// The building this makes, its ids taken from `id`.
    pub(super) fn building(&self, id: impl FnMut() -> Id) -> Result<Building, Refusal> {
        let (width, depth) = (self.width, self.depth);
        let [x, z] = self.corner;
        let sound = [width, depth, self.eave_height, self.top, x, z, self.turn]
            .iter()
            .all(|number| number.is_finite());
        let (house, half) = (depth * 2.0 / 3.0, width / 2.0);
        let rise = self.top - self.eave_height;
        let slope = rise / (house / 2.0);
        // Its ridge lies half its width in from its eaves.
        let wing = self.eave_height - rise / 4.0 - slope * half / 2.0;

        if !sound || width < 0.0 || depth < 0.0 || self.top <= self.eave_height {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        if width * depth <= 0.0 {
            return Err(Refusal::of(Code::CollapsingFace));
        }

        // A wing so wide that its eaves would lie in the ground.
        if wing <= 0.0 {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let shapes = [
            // The house: its sides west, south, east, north.
            Shape {
                corners: vec![[0.0, 0.0], [0.0, house], [width, house], [width, 0.0]],
                eave_height: self.eave_height,
                faces: vec![Rise::Base(1, slope), Rise::Base(3, slope)],
                steps: Vec::new(),
            },
            // The wing: its sides west, south, east, and north on the house's wall.
            Shape {
                corners: vec![[half, house], [half, depth], [width, depth], [width, house]],
                eave_height: wing,
                faces: vec![Rise::Base(0, slope), Rise::Base(2, slope)],
                steps: vec![3],
            },
        ];
        let recipe = Recipe::LHouse(self.clone());

        Ok(made(recipe, &shapes, self.corner, self.turn, id))
    }

    /// This house with every face at `pitch` degrees: its ridge over the middle of the house's
    /// depth, the wing following.
    pub(super) fn pitched(&self, pitch: f64) -> Result<Self, Refusal> {
        if !(pitch > 0.0 && pitch < 90.0) {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        Ok(Self {
            top: self.eave_height + self.depth / 3.0 * pitch.to_radians().tan(),
            ..self.clone()
        })
    }
}
