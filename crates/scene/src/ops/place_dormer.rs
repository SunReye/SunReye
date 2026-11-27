use serde::Deserialize;

use super::place_roof::{Rise, Shape};
use super::shape;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::roof;
use crate::scene::Standing;
use crate::{Code, Id, Refusal};

/// A ready dormer (ADR 35): a new part standing on a roof face, its front toward the face's
/// low side, its top meeting the face at its back.
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlaceDormer {
    pub dormer: ReadyDormer,
    /// A roof face with a slope.
    pub face: Id,
    /// The middle of its wall line, seen from above.
    pub middle: Flat,
    /// Its wall line's size across the face's slope.
    pub width: f64,
    /// Its wall line's size up the face, measured level.
    pub depth: f64,
    /// Its front eave above the face under it: between the face and its top, halfway without
    /// one. A Flachdachgaube and a Zwerchhaus take none.
    #[serde(default)]
    pub eave_height: Option<f64>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReadyDormer {
    /// One face rising from its front.
    Schleppgaube,
    /// A ridge up its middle.
    Satteldachgaube,
    /// A Satteldachgaube with a hip at its front, at its faces' pitch.
    Walmgaube,
    /// Level at its top.
    Flachdachgaube,
    /// A Satteldachgaube on its face's eave, its eaves at the house's: its middle tells only
    /// where along the eave it stands.
    Zwerchhaus,
}

impl PlaceDormer {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let (width, depth) = (self.width, self.depth);
        let named = vec![self.face];

        if !self.sound() {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let building = shape::owner(draft.scene, self.face, |building| {
            let mut faces = building.parts.iter().flat_map(|part| &part.faces);

            faces.any(|face| face.id == self.face)
        })?;
        let rising = roof::rising(building, self.face).ok_or_else(|| Refusal {
            code: Code::WrongKind,
            ids: named.clone(),
        })?;

        if width * depth <= 0.0 {
            return Err(Refusal::of(Code::CollapsingFace));
        }

        let shape = self.shape(rising.2 * depth)?;
        let place = self.place(&rising);

        let sides = shape
            .corners
            .iter()
            .zip(shape.corners.iter().cycle().skip(1));
        let covered = |(&from, &to): (&Flat, &Flat)| {
            let between = [f64::midpoint(from[0], to[0]), f64::midpoint(from[1], to[1])];

            roof::covers(building, self.face, place(from))
                && roof::covers(building, self.face, place(between))
        };

        if !sides.clone().all(covered) {
            return Err(Refusal {
                code: Code::OffFace,
                ids: named,
            });
        }

        let walls: Vec<Flat> = shape.corners.iter().map(|&corner| place(corner)).collect();

        shape::apart(building, self.face, &walls)?;

        let mut building = building.clone();

        // A part more is no roof its recipe makes.
        shape::by_hand(&mut building);
        shape.part(&mut building, Standing::Face(self.face), place, || {
            draft.id()
        });

        for kept in &mut draft.scene.buildings {
            if kept.id == building.id {
                *kept = building;

                break;
            }
        }

        Ok(())
    }

    /// Whether its numbers are numbers and its sizes not under zero.
    fn sound(&self) -> bool {
        let (width, depth) = (self.width, self.depth);
        let [x, z] = self.middle;
        let eave = self.eave_height.unwrap_or_default();
        let finite = [width, depth, x, z, eave]
            .iter()
            .all(|number| number.is_finite());

        finite && width >= 0.0 && depth >= 0.0
    }

    /// Where a place of the dormer's own frame lies: x across from its left cheek, z down the
    /// face from its back. `rising` is a place on the face's line and the level direction up it.
    fn place(
        &self,
        &(origin, [up_x, up_z], _): &(Flat, Flat, f64),
    ) -> impl Fn(Flat) -> Flat + use<> {
        let (width, depth) = (self.width, self.depth);
        let [x, z] = self.middle;
        // How far up the face from its line the middle lies.
        let up = (x - origin[0]) * up_x + (z - origin[1]) * up_z;
        // A Zwerchhaus stands on the line.
        let lift = if self.dormer == ReadyDormer::Zwerchhaus {
            depth / 2.0 - up
        } else {
            0.0
        };

        move |[across, down]: Flat| {
            let (across, up) = (across - width / 2.0, depth / 2.0 - down + lift);

            [x - across * up_z + up * up_x, z + across * up_x + up * up_z]
        }
    }

    /// The part in its own frame: its sides the left cheek, the front, the right cheek and
    /// the back. `top` is how far the face rises under it, from its front to its back.
    fn shape(&self, top: f64) -> Result<Shape, Refusal> {
        let (width, depth) = (self.width, self.depth);
        let fixed = matches!(
            self.dormer,
            ReadyDormer::Flachdachgaube | ReadyDormer::Zwerchhaus
        );
        let eave = match self.dormer {
            ReadyDormer::Flachdachgaube => top,
            ReadyDormer::Zwerchhaus => 0.0,
            ReadyDormer::Schleppgaube | ReadyDormer::Satteldachgaube | ReadyDormer::Walmgaube => {
                self.eave_height.unwrap_or(top / 2.0)
            }
        };
        let fits = if fixed {
            self.eave_height.is_none()
        } else {
            eave > 0.0 && eave < top
        };
        // A hip as deep as the dormer leaves no ridge to meet the face.
        let hipped = self.dormer == ReadyDormer::Walmgaube && width / 2.0 >= depth;

        if !fits || hipped {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        let gabled = (top - eave) / (width / 2.0);
        let faces = match self.dormer {
            ReadyDormer::Schleppgaube => vec![Rise::Base(1, (top - eave) / depth)],
            ReadyDormer::Flachdachgaube => vec![Rise::Level],
            ReadyDormer::Satteldachgaube | ReadyDormer::Zwerchhaus => {
                vec![Rise::Base(0, gabled), Rise::Base(2, gabled)]
            }
            ReadyDormer::Walmgaube => (0..3).map(|side| Rise::Base(side, gabled)).collect(),
        };

        Ok(Shape {
            corners: vec![[0.0, 0.0], [0.0, depth], [width, depth], [width, 0.0]],
            eave_height: eave,
            faces,
            steps: vec![3],
        })
    }
}
