use serde::{Deserialize, Serialize};

use super::against::{self, Against};
use super::rotate::about;
use crate::draft::Draft;
use crate::flat::Flat;
use crate::scene::{
    Building, EAVE_OVERHANG, Edge, Face, LevelLine, Part, Point, Recipe, Standing, VERGE_OVERHANG,
    WallEdge,
};
use crate::{Code, Id, Refusal};

/// A ready roof (ADR 35) as a new building over a rectangle, square to the axes before any turn.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlaceRoof {
    pub roof: ReadyRoof,
    /// The wall line's north-west corner, before any turn.
    pub corner: Flat,
    /// The wall line's size along x, before any turn.
    pub width: f64,
    /// The wall line's size along z, before any turn.
    pub depth: f64,
    pub eave_height: f64,
    /// The roof's highest point over the wall line: a ridge, an apex or a Pultdach's high side.
    /// A Flachdach has none.
    #[serde(default)]
    pub top: f64,
    /// Degrees, in place of a top, for a kind whose faces all share one pitch over this
    /// rectangle: the top is worked out from it, and kept as the argument in its stead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pitch: Option<f64>,
    /// Degrees it is turned about its corner, clockwise seen from above.
    #[serde(default)]
    pub turn: f64,
    /// Its ridge, and what stands for one, turned a quarter over the same rectangle: along z
    /// before any turn, not along x.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub turned_ridge: bool,
    /// The building its wall line lies against, wall on wall, as the host answered
    /// `against_building`: it stands there, on its own or joined. Never kept.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub against: Option<Against>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReadyRoof {
    /// Its ridge along x.
    Satteldach,
    /// Its high side to the north.
    Pultdach,
    Flachdach,
    /// Its ridge along the longer side, every face at one pitch.
    Walmdach,
    Zeltdach,
    /// A Satteldach whose faces break a sixth of the depth in, two thirds of the way up.
    Mansarddach,
    /// A Walmdach on a break all round, a sixth of the shorter side in, two thirds of the way up.
    Mansardwalmdach,
    /// Six flat faces on the arc through both eaves and the top, its ridge along x.
    Tonnendach,
    /// Two Pultdach parts, eaves north and south, that step over the middle: the south one
    /// rises to the top, the north one two thirds as high.
    VersetztesPultdach,
    /// Three Pultdach parts in a row along z, each stepping down to the next one's eave.
    Sheddach,
    /// Two Pultdach parts whose eaves meet over the middle, their high sides north and south.
    Schmetterlingsdach,
    /// A Satteldach over the north two thirds, its eaves a third of the way up, and a part
    /// that drags its south face on to the eave height at half the pitch.
    Schleppdach,
    /// A level roof at the eave height inside a parapet up to the top: four mitred parts.
    FlachdachMitAttika,
    /// A Satteldach whose gables each end in a hip, a part of its own with its eave halfway up.
    Krueppelwalmdach,
}

/// How wide a parapet is.
const PARAPET: f64 = 0.3;

/// The pitch a sloped roof is placed at where neither its top nor its pitch is given, and the one
/// Reshape gives a roof that had none to keep (ADR 30 *The pitch makes the top*).
pub(super) const PITCH: f64 = 35.0;

/// How a face of a part being made rises.
pub(super) enum Rise {
    /// Level at the eave height.
    Level,
    /// From the wall line's side of this place, by this much per metre in.
    Base(usize, f64),
    /// From the level line this far in on the part's face of this place, by this much per metre.
    On(usize, f64, f64),
}

/// A part being made, in the roof's own frame: x along its width and z along its depth from
/// its corner.
pub(super) struct Shape {
    /// Counter-clockwise seen from above.
    pub corners: Vec<Flat>,
    pub eave_height: f64,
    pub faces: Vec<Rise>,
    /// The sides another part of the roof stands on: no overhang.
    pub steps: Vec<usize>,
}

impl Shape {
    /// The rectangle from the roof's corner, its sides west, south, east and north.
    fn rectangle(roof: &PlaceRoof, faces: Vec<Rise>) -> Self {
        let (width, depth) = (roof.width, roof.depth);

        Self {
            corners: vec![[0.0, 0.0], [0.0, depth], [width, depth], [width, 0.0]],
            eave_height: roof.eave_height,
            faces,
            steps: Vec::new(),
        }
    }

    /// A rectangle from `north` to `south` along z across the roof's whole width: its sides
    /// west, south, east and north.
    fn band(roof: &PlaceRoof, [north, south]: Flat, faces: Vec<Rise>, steps: &[usize]) -> Self {
        Self {
            corners: vec![
                [0.0, north],
                [0.0, south],
                [roof.width, south],
                [roof.width, north],
            ],
            eave_height: roof.eave_height,
            faces,
            steps: steps.to_vec(),
        }
    }

    /// A part whose first side alone is no step: a parapet's piece, level at `height`, or a
    /// hip rising from that side.
    fn flanked(corners: &[Flat], height: f64, rise: Rise) -> Self {
        Self {
            corners: corners.to_vec(),
            eave_height: height,
            faces: vec![rise],
            steps: (1..corners.len()).collect(),
        }
    }

    /// Adds the part to `building`, standing on `standing`: the part, its points where `place`
    /// puts its corners, its edges, its faces.
    pub(super) fn part(
        &self,
        building: &mut Building,
        standing: Standing,
        place: impl Fn(Flat) -> Flat,
        mut id: impl FnMut() -> Id,
    ) {
        let part = id();
        let points: Vec<Point> = self
            .corners
            .iter()
            .map(|&corner| {
                let [x, z] = place(corner);

                Point { id: id(), x, z }
            })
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
        let faces = self.faces(&edges, &mut id);

        let wall_line = edges.iter().enumerate().map(|(side, edge)| WallEdge {
            edge: edge.id,
            overhang: self.overhang(side),
        });

        building.parts.push(Part::new(
            part,
            standing,
            wall_line.collect(),
            self.eave_height,
            faces,
        ));
        building.points.extend(points);
        building.edges.extend(edges);
    }

    /// A side's overhang as it is made: an eave's under a face, else a verge's.
    fn overhang(&self, side: usize) -> f64 {
        let eave = |rise: &Rise| matches!(*rise, Rise::Base(based, _) if based == side);

        if self.steps.contains(&side) {
            0.0
        } else if self.faces.iter().any(eave) {
            EAVE_OVERHANG
        } else {
            VERGE_OVERHANG
        }
    }

    /// Its faces as stored, on the wall line's `edges`.
    fn faces(&self, edges: &[Edge], mut id: impl FnMut() -> Id) -> Vec<Face> {
        let shape = self;
        let mut faces: Vec<Face> = Vec::new();

        for rise in &shape.faces {
            let pitch = |slope: f64| slope.atan().to_degrees();
            let face = Face {
                id: id(),
                pitch: 0.0,
                base_edge: None,
                height: None,
                level_line: None,
            };

            faces.push(match *rise {
                Rise::Level => Face {
                    height: Some(shape.eave_height),
                    ..face
                },
                Rise::Base(side, slope) => Face {
                    pitch: pitch(slope),
                    base_edge: edges.get(side).map(|edge| edge.id),
                    ..face
                },
                Rise::On(below, inset, slope) => Face {
                    pitch: pitch(slope),
                    level_line: faces.get(below).map(|below| LevelLine {
                        face: below.id,
                        inset,
                    }),
                    ..face
                },
            });
        }

        faces
    }
}

impl PlaceRoof {
    pub(super) fn run(&self, draft: &mut Draft<'_>) -> Result<(), Refusal> {
        let building = self.building(|| draft.id())?;
        let walls: Vec<Vec<Flat>> = building
            .parts
            .iter()
            .map(|part| part.corners(&building))
            .collect();

        against::judged(draft.scene, &walls, self.against)?;

        let Some(Against {
            building: into,
            join: true,
        }) = self.against
        else {
            draft.scene.buildings.push(building);

            return Ok(());
        };
        let scene = &mut *draft.scene;
        let known = scene.ids().contains(&into);
        let target = scene.buildings.iter_mut().find(|kept| kept.id == into);
        let target = target.ok_or_else(|| Refusal::missing(known, into))?;

        *target = against::joined(target.clone(), building);

        Ok(())
    }

    /// This roof with every face at `pitch` degrees, its top worked out as a placing by that
    /// pitch works it out.
    pub(super) fn pitched(&self, pitch: f64) -> Result<Self, Refusal> {
        Self {
            top: 0.0,
            pitch: Some(pitch),
            ..self.clone()
        }
        .topped()
    }

    /// The building this roof makes, its ids taken from `id`.
    pub(super) fn building(&self, id: impl FnMut() -> Id) -> Result<Building, Refusal> {
        let roof = self.topped()?;

        roof.sound()?;

        let recipe = Recipe::ReadyRoof(Self {
            against: None,
            ..roof
        });

        Ok(made(recipe, &roof.laid(), roof.corner, roof.turn, id))
    }

    /// This roof with its top worked out from its pitch, where it is placed by one, or from 35°
    /// where a sloped kind is given neither top nor pitch. Refused beside a top or out of range
    /// (`invalid_number`), and for a kind whose faces would not all share one pitch over this
    /// rectangle (`wrong_kind`).
    fn topped(&self) -> Result<Self, Refusal> {
        let unset = self.top == 0.0 && self.roof != ReadyRoof::Flachdach;
        let Some(pitch) = self.pitch.or_else(|| unset.then_some(PITCH)) else {
            return Ok(self.clone());
        };

        if !(pitch > 0.0 && pitch < 90.0) || self.top != 0.0 {
            return Err(Refusal::of(Code::InvalidNumber));
        }

        // Every slope this kind makes goes with its rise: read them at a rise of one.
        let unit = Self {
            top: self.eave_height + 1.0,
            pitch: None,
            ..self.clone()
        };

        unit.sound()?;

        let slope = one_slope(&unit.laid()).ok_or_else(|| Refusal::of(Code::WrongKind))?;

        Ok(Self {
            top: self.eave_height + pitch.to_radians().tan() / slope,
            ..unit
        })
    }

    /// The one pitch every sloped face of this roof has, in degrees; none for a flat roof or a
    /// kind whose faces differ.
    pub(super) fn one_pitch(&self) -> Option<f64> {
        let sloped = self.roof != ReadyRoof::Flachdach && self.top > self.eave_height;

        sloped
            .then(|| one_slope(&self.laid()))
            .flatten()
            .map(|slope| slope.atan().to_degrees())
    }

    /// Whether it is arguments a building could keep: a top that makes it, never a pitch.
    pub(crate) fn kept(&self) -> bool {
        self.pitch.is_none() && self.against.is_none() && self.sound().is_ok()
    }

    /// Refuses numbers this roof cannot be made of.
    fn sound(&self) -> Result<(), Refusal> {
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

        let walled = self.roof == ReadyRoof::FlachdachMitAttika;

        if width * depth <= 0.0 || (walled && width.min(depth) <= 2.0 * PARAPET) {
            return Err(Refusal::of(Code::CollapsingFace));
        }

        Ok(())
    }

    /// The parts this roof is made of over its rectangle: with the ridge turned, made over the
    /// rectangle's sides swapped and turned a quarter back into it.
    fn laid(&self) -> Vec<Shape> {
        if !self.turned_ridge {
            return self.shapes();
        }

        let across = Self {
            width: self.depth,
            depth: self.width,
            ..self.clone()
        };
        let mut shapes = across.shapes();

        for corner in shapes.iter_mut().flat_map(|shape| &mut shape.corners) {
            let [x, z] = *corner;

            *corner = [self.width - z, x];
        }

        shapes
    }

    /// The parts this roof is made of.
    fn shapes(&self) -> Vec<Shape> {
        let rise = self.top - self.eave_height;
        let (across, along) = (self.width / 2.0, self.depth / 2.0);
        let hipped = across.min(along);
        let whole = |faces: Vec<Rise>| vec![Shape::rectangle(self, faces)];

        match self.roof {
            ReadyRoof::Satteldach => whole(vec![
                Rise::Base(1, rise / along),
                Rise::Base(3, rise / along),
            ]),
            ReadyRoof::Pultdach => whole(vec![Rise::Base(1, rise / self.depth)]),
            ReadyRoof::Flachdach => whole(vec![Rise::Level]),
            ReadyRoof::Walmdach => {
                whole((0..4).map(|side| Rise::Base(side, rise / hipped)).collect())
            }
            ReadyRoof::Zeltdach => whole(vec![
                Rise::Base(0, rise / across),
                Rise::Base(1, rise / along),
                Rise::Base(2, rise / across),
                Rise::Base(3, rise / along),
            ]),
            ReadyRoof::Mansarddach => {
                let inset = self.depth / 6.0;

                whole(broken(&[1, 3], inset, rise, along - inset))
            }
            ReadyRoof::Mansardwalmdach => {
                let inset = self.width.min(self.depth) / 6.0;

                whole(broken(&[0, 1, 2, 3], inset, rise, hipped - inset))
            }
            ReadyRoof::Tonnendach => whole(self.barrel()),
            ReadyRoof::VersetztesPultdach => self.stepped(),
            ReadyRoof::Sheddach => self.toothed(),
            ReadyRoof::Schmetterlingsdach => vec![
                Shape::band(self, [0.0, along], vec![Rise::Base(1, rise / along)], &[1]),
                Shape::band(
                    self,
                    [along, self.depth],
                    vec![Rise::Base(3, rise / along)],
                    &[3],
                ),
            ],
            ReadyRoof::Schleppdach => self.dragged(),
            ReadyRoof::FlachdachMitAttika => self.parapet(),
            ReadyRoof::Krueppelwalmdach => self.half_hipped(),
        }
    }

    /// A versetztes Pultdach's parts: the south one to the top over the middle, the north one
    /// two thirds as high.
    fn stepped(&self) -> Vec<Shape> {
        let rise = self.top - self.eave_height;
        let (along, depth) = (self.depth / 2.0, self.depth);
        let high = vec![Rise::Base(1, rise / along)];
        let low = vec![Rise::Base(3, rise * 2.0 / 3.0 / along)];

        vec![
            Shape::band(self, [along, depth], high, &[3]),
            Shape::band(self, [0.0, along], low, &[1]),
        ]
    }

    /// A Sheddach's three teeth.
    fn toothed(&self) -> Vec<Shape> {
        let rise = self.top - self.eave_height;
        let tooth = self.depth / 3.0;
        let teeth = [(0.0, vec![1]), (1.0, vec![1, 3]), (2.0, vec![3])];

        teeth
            .into_iter()
            .map(|(nth, steps)| {
                let faces = vec![Rise::Base(1, rise / tooth)];

                Shape::band(self, [nth * tooth, (nth + 1.0) * tooth], faces, &steps)
            })
            .collect()
    }

    /// A Schleppdach's gabled part and the part its south face is dragged on over.
    fn dragged(&self) -> Vec<Shape> {
        let rise = self.top - self.eave_height;
        let depth = self.depth;
        let third = depth / 3.0;
        let gabled = vec![
            Rise::Base(1, 2.0 * rise / depth),
            Rise::Base(3, 2.0 * rise / depth),
        ];
        let dragged = vec![Rise::Base(1, rise / depth)];

        vec![
            Shape {
                eave_height: self.eave_height + rise / 3.0,
                ..Shape::band(self, [0.0, 2.0 * third], gabled, &[1])
            },
            Shape::band(self, [2.0 * third, depth], dragged, &[3]),
        ]
    }

    /// A parapet's west, south, east and north parts, mitred at the corners and level at the
    /// top, then the roof inside them, level at the eave height.
    fn parapet(&self) -> Vec<Shape> {
        let (width, depth) = (self.width, self.depth);
        let outer = [[0.0, 0.0], [0.0, depth], [width, depth], [width, 0.0]];
        let inner = [
            [PARAPET, PARAPET],
            [PARAPET, depth - PARAPET],
            [width - PARAPET, depth - PARAPET],
            [width - PARAPET, PARAPET],
        ];
        let corner = |of: &[Flat; 4], nth: usize| of.get(nth % 4).copied().unwrap_or_default();
        let pieces = (0..4).map(|side| {
            let round = [
                corner(&outer, side),
                corner(&outer, side + 1),
                corner(&inner, side + 1),
                corner(&inner, side),
            ];

            Shape::flanked(&round, self.top, Rise::Level)
        });
        let roof = Shape {
            corners: inner.to_vec(),
            eave_height: self.eave_height,
            faces: vec![Rise::Level],
            steps: (0..4).collect(),
        };

        pieces.chain([roof]).collect()
    }

    /// A Krüppelwalmdach's parts: the Satteldach, its wall line cut in at each gable to the
    /// ridge's end, and in each cut a hip from halfway up the gable.
    fn half_hipped(&self) -> Vec<Shape> {
        let (width, depth) = (self.width, self.depth);
        let rise = self.top - self.eave_height;
        let hip = width.min(depth) / 4.0;
        let (near, middle, far) = (depth / 4.0, depth / 2.0, depth * 3.0 / 4.0);
        let (west, east) = ([hip, middle], [width - hip, middle]);
        let gabled = Shape {
            corners: vec![
                [0.0, 0.0],
                [0.0, near],
                west,
                [0.0, far],
                [0.0, depth],
                [width, depth],
                [width, far],
                east,
                [width, near],
                [width, 0.0],
            ],
            eave_height: self.eave_height,
            faces: vec![Rise::Base(4, rise / middle), Rise::Base(9, rise / middle)],
            steps: vec![1, 2, 6, 7],
        };
        let halfway = self.eave_height + rise / 2.0;
        let hipped =
            |corners: [Flat; 3]| Shape::flanked(&corners, halfway, Rise::Base(0, rise / 2.0 / hip));

        vec![
            gabled,
            hipped([[0.0, near], [0.0, far], west]),
            hipped([[width, far], [width, near], east]),
        ]
    }

    /// A Tonnendach's faces: from each eave three strips a sixth of the depth wide, each on the
    /// one below, their edges on the arc through both eaves and the top.
    fn barrel(&self) -> Vec<Rise> {
        let (rise, half) = (self.top - self.eave_height, self.depth / 2.0);
        let radius = (half * half + rise * rise) / (2.0 * rise);
        let strip = self.depth / 6.0;
        // How high over the eaves the arc is this far in from one.
        let over = |inset: f64| {
            let off = half - inset;

            rise - (radius - (radius * radius - off * off).sqrt())
        };
        let slope = |nth: f64| (over(nth * strip) - over((nth - 1.0) * strip)) / strip;

        vec![
            Rise::Base(1, slope(1.0)),
            Rise::Base(3, slope(1.0)),
            Rise::On(0, strip, slope(2.0)),
            Rise::On(1, strip, slope(2.0)),
            Rise::On(2, strip, slope(3.0)),
            Rise::On(3, strip, slope(3.0)),
        ]
    }
}

/// The building a generator makes of `shapes`, turned by `turn` degrees about its `corner`: it
/// keeps `recipe`, and takes its ids from `id`.
pub(super) fn made(
    recipe: Recipe,
    shapes: &[Shape],
    corner: Flat,
    turn: f64,
    mut id: impl FnMut() -> Id,
) -> Building {
    let mut building = Building {
        id: id(),
        name: None,
        points: Vec::new(),
        edges: Vec::new(),
        parts: Vec::new(),
        recipe: Some(recipe),
        items: Vec::new(),
        fields: Vec::new(),
    };
    let turned = about([0.0, 0.0], turn);
    let place = |at: Flat| {
        let [east, south] = turned(at);

        [corner[0] + east, corner[1] + south]
    };

    for shape in shapes {
        shape.part(&mut building, Standing::Ground, place, &mut id);
    }

    building
}

/// The one slope every sloped face of `shapes` rises by; none where they differ or none slopes.
fn one_slope(shapes: &[Shape]) -> Option<f64> {
    let mut slopes = shapes
        .iter()
        .flat_map(|shape| &shape.faces)
        .filter_map(|rise| match *rise {
            Rise::Level => None,
            Rise::Base(_, slope) | Rise::On(_, _, slope) => Some(slope),
        });
    let first = slopes.next()?;

    slopes
        .all(|slope| (slope - first).abs() <= first * 1e-9)
        .then_some(first)
}

/// A Mansard roof's faces: from each of `sides` a face up to the break `inset` in, two thirds of
/// `rise` up, then one on it over the `run` left to the top.
fn broken(sides: &[usize], inset: f64, rise: f64, run: f64) -> Vec<Rise> {
    let lower = sides
        .iter()
        .map(|&side| Rise::Base(side, rise * 2.0 / 3.0 / inset));
    let upper = (0..sides.len()).map(|below| Rise::On(below, inset, rise / 3.0 / run));

    lower.chain(upper).collect()
}
