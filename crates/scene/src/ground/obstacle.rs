//! An obstacle (ADR 35): a box, a cylinder, a tree or a hedge standing on the ground. Its rule is
//! its sizes alone: nothing is refused for what it overlaps.

use serde::{Deserialize, Serialize};

use crate::flat::Flat;
use crate::items::draw::Drawing;
use crate::{Code, Finish, Mesh, Solid};

/// An obstacle as the scene stores it.
///
/// A box and a hedge stand from their corner, the width or length along x and the depth along z
/// before their rotation, in degrees clockwise from +x seen from above; a cylinder and a tree
/// about their centre.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Obstacle {
    /// Opaque, as a garden wall.
    Box {
        corner: Flat,
        width: f64,
        depth: f64,
        height: f64,
        rotation: f64,
    },
    /// A pole.
    Cylinder {
        centre: Flat,
        radius: f64,
        height: f64,
    },
    /// A trunk under a crown of `radius` whose top is at `height`.
    Tree {
        crown: Crown,
        centre: Flat,
        radius: f64,
        height: f64,
    },
    /// A straight row.
    Hedge {
        corner: Flat,
        length: f64,
        depth: f64,
        height: f64,
        rotation: f64,
    },
}

/// A tree's crown, by its leaves: a broadleaf's a sphere whose top is the tree's height, a
/// conifer's a cone from a fifth of the height to its top.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Crown {
    #[default]
    Broadleaf,
    Conifer,
}

/// What kind of obstacle, as the elements list it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[cfg_attr(test, derive(Deserialize))]
#[serde(rename_all = "camelCase")]
pub enum ObstacleKind {
    Box,
    Cylinder,
    Tree,
    Hedge,
}

/// What `add` adds: an obstacle's sizes, each left out its kind's usual one.
#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Sized {
    Box {
        width: Option<f64>,
        depth: Option<f64>,
        height: Option<f64>,
    },
    Cylinder {
        radius: Option<f64>,
        height: Option<f64>,
    },
    Tree {
        #[serde(default)]
        crown: Crown,
        radius: Option<f64>,
        height: Option<f64>,
    },
    Hedge {
        length: Option<f64>,
        depth: Option<f64>,
        height: Option<f64>,
    },
}

/// A size an obstacle is resized by (ADR 31 *Resize*).
#[derive(Clone, Copy, Debug)]
pub enum Size {
    Width(f64),
    Depth(f64),
    Height(f64),
    Radius(f64),
    Length(f64),
}

/// A trunk's radius at the ground, of its crown's, and at its top, of its foot's.
const TRUNK: f64 = 0.1;
const TAPER: f64 = 0.6;
/// How far up a conifer's cone starts, of the tree's height.
const CONIFER_FOOT: f64 = 0.2;
/// Sides round a cylinder, a trunk, a cone and a ball, and a ball's bands from pole to pole.
const ROUND: u32 = 16;
const BANDS: u32 = 8;

impl Sized {
    /// The obstacle these sizes make, its middle at `middle`: the usual sizes (ADR 35) are a
    /// box 4 × 1 m and 2 m high, a pole 0.3 m in radius and 8 m high, a tree's crown 2 m in
    /// radius under a top 8 m up, and a hedge 8 × 0.8 m and 1.8 m high.
    pub fn at(self, middle: Flat) -> Obstacle {
        let corner = |[across, deep]: [f64; 2]| [middle[0] - across / 2.0, middle[1] - deep / 2.0];

        match self {
            Self::Box {
                width,
                depth,
                height,
            } => {
                let (width, depth) = (width.unwrap_or(4.0), depth.unwrap_or(1.0));

                Obstacle::Box {
                    corner: corner([width, depth]),
                    width,
                    depth,
                    height: height.unwrap_or(2.0),
                    rotation: 0.0,
                }
            }
            Self::Cylinder { radius, height } => Obstacle::Cylinder {
                centre: middle,
                radius: radius.unwrap_or(0.3),
                height: height.unwrap_or(8.0),
            },
            Self::Tree {
                crown,
                radius,
                height,
            } => Obstacle::Tree {
                crown,
                centre: middle,
                radius: radius.unwrap_or(2.0),
                height: height.unwrap_or(8.0),
            },
            Self::Hedge {
                length,
                depth,
                height,
            } => {
                let (length, depth) = (length.unwrap_or(8.0), depth.unwrap_or(0.8));

                Obstacle::Hedge {
                    corner: corner([length, depth]),
                    length,
                    depth,
                    height: height.unwrap_or(1.8),
                    rotation: 0.0,
                }
            }
        }
    }
}

impl Obstacle {
    #[must_use]
    pub const fn kind(&self) -> ObstacleKind {
        match self {
            Self::Box { .. } => ObstacleKind::Box,
            Self::Cylinder { .. } => ObstacleKind::Cylinder,
            Self::Tree { .. } => ObstacleKind::Tree,
            Self::Hedge { .. } => ObstacleKind::Hedge,
        }
    }

    #[must_use]
    /// Why it may not stand: a size that is no positive number, a place that is no number, or a
    /// broadleaf's crown reaching the ground. None where it may.
    pub fn broken(&self) -> Option<Code> {
        let (place, sizes, turn) = self.numbers();
        let finite = place.iter().chain(&[turn]).all(|number| number.is_finite());
        let positive = sizes.iter().all(|size| size.is_finite() && *size > 0.0);

        if !(finite && positive) {
            return Some(Code::InvalidNumber);
        }

        match *self {
            Self::Tree {
                crown: Crown::Broadleaf,
                radius,
                height,
                ..
            } if height <= 2.0 * radius => Some(Code::CrownOnGround),
            Self::Box { .. } | Self::Cylinder { .. } | Self::Tree { .. } | Self::Hedge { .. } => {
                None
            }
        }
    }

    /// Its corner or centre, its sizes, and its rotation (0 for one without).
    fn numbers(&self) -> (Flat, Vec<f64>, f64) {
        match *self {
            Self::Box {
                corner,
                width: across,
                depth,
                height,
                rotation,
            }
            | Self::Hedge {
                corner,
                length: across,
                depth,
                height,
                rotation,
            } => (corner, vec![across, depth, height], rotation),
            Self::Cylinder {
                centre,
                radius,
                height,
            }
            | Self::Tree {
                centre,
                radius,
                height,
                ..
            } => (centre, vec![radius, height], 0.0),
        }
    }

    /// Its corner or centre.
    const fn place(&mut self) -> &mut Flat {
        match self {
            Self::Box { corner, .. } | Self::Hedge { corner, .. } => corner,
            Self::Cylinder { centre, .. } | Self::Tree { centre, .. } => centre,
        }
    }

    /// Carried `by` metres along x and z.
    pub fn moved(&mut self, [x, z]: Flat) {
        let place = self.place();

        *place = [place[0] + x, place[1] + z];
    }

    /// Turned `angle` degrees clockwise seen from above, its place landing where `turned` says:
    /// a box and a hedge add the angle to their rotation, a cylinder and a tree have none.
    pub fn turned(&mut self, turned: impl Fn(Flat) -> Flat, angle: f64) {
        let place = self.place();

        *place = turned(*place);

        if let Self::Box { rotation, .. } | Self::Hedge { rotation, .. } = self {
            // A negative zero is no rotation the engine writes.
            *rotation = (*rotation + angle).rem_euclid(360.0) + 0.0;
        }
    }

    #[must_use]
    /// Resized to `size`, its corner or centre kept; none where its kind has no such size.
    pub const fn sized(mut self, size: Size) -> Option<Self> {
        let held = match (&mut self, size) {
            (Self::Box { width: held, .. }, Size::Width(value))
            | (Self::Hedge { length: held, .. }, Size::Length(value))
            | (
                Self::Box { depth: held, .. } | Self::Hedge { depth: held, .. },
                Size::Depth(value),
            )
            | (
                Self::Box { height: held, .. }
                | Self::Cylinder { height: held, .. }
                | Self::Tree { height: held, .. }
                | Self::Hedge { height: held, .. },
                Size::Height(value),
            )
            | (
                Self::Cylinder { radius: held, .. } | Self::Tree { radius: held, .. },
                Size::Radius(value),
            ) => Some((held, value)),
            _ => None,
        };

        match held {
            Some((held, value)) => {
                *held = value;

                Some(self)
            }
            None => None,
        }
    }

    #[must_use]
    /// The level direction its width or length runs, one long; along x for one without.
    pub fn along(&self) -> Flat {
        let (_, _, rotation) = self.numbers();
        let (sin, cos) = crate::flat::turn(rotation);

        // Clockwise seen from above: +x turns to +z.
        [cos, sin]
    }

    /// The corners of a box's or hedge's footprint, counter-clockwise seen from above, from its
    /// corner; none for one about a centre.
    fn footprint(&self) -> Option<[Flat; 4]> {
        let (corner, sizes, _) = self.numbers();
        let ([along_x, along_z], [across, depth]) = (
            self.along(),
            [sizes.first()?, sizes.get(1)?].map(|size| *size),
        );
        let [x, z] = corner;
        let at = |run: f64, deep: f64| {
            [
                x + along_x * run - along_z * deep,
                z + along_z * run + along_x * deep,
            ]
        };

        matches!(self, Self::Box { .. } | Self::Hedge { .. }).then(|| {
            [
                at(0.0, 0.0),
                at(0.0, depth),
                at(across, depth),
                at(across, 0.0),
            ]
        })
    }

    #[must_use]
    /// How far west and east it reaches.
    pub fn reach(&self) -> [f64; 2] {
        match (self.footprint(), *self) {
            (Some(corners), _) => corners
                .iter()
                .fold([f64::MAX, f64::MIN], |[west, east], at| {
                    [west.min(at[0]), east.max(at[0])]
                }),
            (None, Self::Cylinder { centre, radius, .. } | Self::Tree { centre, radius, .. }) => {
                [centre[0] - radius, centre[0] + radius]
            }
            (None, Self::Box { corner, .. } | Self::Hedge { corner, .. }) => [corner[0]; 2],
        }
    }

    #[must_use]
    /// Its shading faces or analytical solids (ADR 35 *Obstacles*, *Physics*): a box and a hedge
    /// shade as faces (four sides and a lid), a cylinder as an upright cylinder, a tree as its
    /// trunk cylinder and its broadleaf sphere or conifer cone.
    pub fn shading(&self) -> (Vec<Vec<[f64; 3]>>, Vec<Solid>) {
        match *self {
            Self::Box { height, .. } | Self::Hedge { height, .. } => {
                let faces = self.footprint().map_or_else(Vec::new, |corners| {
                    prism_faces(&corners, height)
                        .into_iter()
                        .map(Vec::from)
                        .collect()
                });

                (faces, Vec::new())
            }
            Self::Cylinder {
                centre: [x, z],
                radius,
                height,
            } => (
                Vec::new(),
                vec![Solid::Cylinder {
                    base: [x, 0.0, z],
                    radius,
                    height,
                }],
            ),
            Self::Tree {
                crown,
                centre,
                radius,
                height,
            } => (Vec::new(), tree_solids(crown, centre, [radius, height])),
        }
    }

    #[must_use]
    /// Drawn in clay (ADR 35 *Look*): a box and a pole off-white, a hedge and a crown with a
    /// breath of green, a trunk with a breath of wood.
    pub fn drawn(&self) -> Mesh {
        let mut drawing = Drawing::default();

        match *self {
            Self::Box { height, .. } | Self::Hedge { height, .. } => {
                if let Some(corners) = self.footprint() {
                    prism(&mut drawing, &corners, height);
                }

                drawing.finish(match self {
                    Self::Hedge { .. } => Finish::Crown,
                    Self::Box { .. } | Self::Cylinder { .. } | Self::Tree { .. } => Finish::Frame,
                });
            }
            Self::Cylinder {
                centre,
                radius,
                height,
            } => {
                upright(&mut drawing, centre, [radius, radius], [0.0, height]);
                lid(&mut drawing, centre, radius, height);
                drawing.finish(Finish::Frame);
            }
            Self::Tree {
                crown,
                centre,
                radius,
                height,
            } => tree(&mut drawing, crown, centre, [radius, height]),
        }

        drawing.done()
    }
}

/// The analytical trunk and crown solids of a tree (ADR 35 *Obstacles*).
fn tree_solids(crown: Crown, [x, z]: Flat, [radius, height]: [f64; 2]) -> Vec<Solid> {
    let trunk = |top| Solid::Cylinder {
        base: [x, 0.0, z],
        radius: radius * TRUNK,
        height: top,
    };

    match crown {
        Crown::Broadleaf => {
            let middle = height - radius;

            vec![
                trunk(middle),
                Solid::Sphere {
                    centre: [x, middle, z],
                    radius,
                },
            ]
        }
        Crown::Conifer => {
            let foot = height * CONIFER_FOOT;

            vec![
                trunk(foot),
                Solid::Cone {
                    base: [x, foot, z],
                    radius,
                    height: height - foot,
                },
            ]
        }
    }
}

/// The sides and top of an upright prism over `corners`, counter-clockwise seen from above,
/// from the ground to `height`.
pub(super) fn prism(drawing: &mut Drawing, corners: &[Flat; 4], height: f64) {
    for sheet in prism_faces(corners, height) {
        drawing.quad(sheet);
    }
}

/// The four sides and top lid of an upright prism over `corners`, counter-clockwise seen from
/// above, from the ground to `height`: drawn and shading alike.
fn prism_faces(corners: &[Flat; 4], height: f64) -> [[[f64; 3]; 4]; 5] {
    let side = |from: Flat, to: Flat| {
        [
            [from[0], 0.0, from[1]],
            [to[0], 0.0, to[1]],
            [to[0], height, to[1]],
            [from[0], height, from[1]],
        ]
    };
    let lid = corners.map(|[x, z]| [x, height, z]);

    [
        side(corners[0], corners[1]),
        side(corners[1], corners[2]),
        side(corners[2], corners[3]),
        side(corners[3], corners[0]),
        lid,
    ]
}

/// The plan position `radius` from `centre` at the `step`th of [`ROUND`] steps round it,
/// counter-clockwise seen from above.
fn round([x, z]: Flat, radius: f64, step: u32) -> Flat {
    let (sin, cos) = (f64::from(step) * std::f64::consts::TAU / f64::from(ROUND)).sin_cos();

    // Counter-clockwise seen from above runs from east toward north, -z.
    [x + radius * cos, z - radius * sin]
}

/// The sides of an upright round body about `centre`, its radius from `radii[0]` at `heights[0]`
/// to `radii[1]` at `heights[1]`.
fn upright(drawing: &mut Drawing, centre: Flat, [low, high]: [f64; 2], [foot, top]: [f64; 2]) {
    for step in 0..ROUND {
        let [from, to] =
            [step, step + 1].map(|step| [round(centre, low, step), round(centre, high, step)]);

        drawing.quad([
            [from[0][0], foot, from[0][1]],
            [to[0][0], foot, to[0][1]],
            [to[1][0], top, to[1][1]],
            [from[1][0], top, from[1][1]],
        ]);
    }
}

/// A level lid of `radius` about `centre` at `top`, facing up.
fn lid(drawing: &mut Drawing, centre: Flat, radius: f64, top: f64) {
    for step in 1..ROUND - 1 {
        let [first, from, to] = [0, step, step + 1].map(|step| round(centre, radius, step));

        drawing.triangle([
            [first[0], top, first[1]],
            [from[0], top, from[1]],
            [to[0], top, to[1]],
        ]);
    }
}

/// A tapered trunk under a ball or a cone (ADR 35 *Trees*), as the `pv` crate shades them.
fn tree(drawing: &mut Drawing, crown: Crown, centre: Flat, [radius, height]: [f64; 2]) {
    let trunk = radius * TRUNK;
    let [x, z] = centre;

    match crown {
        Crown::Broadleaf => {
            let middle = height - radius;

            upright(drawing, centre, [trunk, trunk * TAPER], [0.0, middle]);
            drawing.finish(Finish::Trunk);
            ball(drawing, [x, middle, z], radius);
        }
        Crown::Conifer => {
            let foot = height * CONIFER_FOOT;

            upright(drawing, centre, [trunk, trunk * TAPER], [0.0, foot]);
            drawing.finish(Finish::Trunk);

            for step in 0..ROUND {
                let [from, to] = [step, step + 1].map(|step| round(centre, radius, step));

                drawing.triangle([
                    [from[0], foot, from[1]],
                    [to[0], foot, to[1]],
                    [x, height, z],
                ]);
                // Its underside, seen from below.
                drawing.triangle([[x, foot, z], [to[0], foot, to[1]], [from[0], foot, from[1]]]);
            }
        }
    }

    drawing.finish(Finish::Crown);
}

/// A ball about `middle`, band by band from its foot to its top.
fn ball(drawing: &mut Drawing, [x, y, z]: [f64; 3], radius: f64) {
    let ring = |band: u32| {
        let (sin, cos) = (f64::from(band) * std::f64::consts::PI / f64::from(BANDS)
            - std::f64::consts::FRAC_PI_2)
            .sin_cos();

        (y + radius * sin, radius * cos)
    };

    for band in 0..BANDS {
        let [(low, out_low), (high, out_high)] = [ring(band), ring(band + 1)];

        for step in 0..ROUND {
            let [from, to] = [step, step + 1]
                .map(|step| [round([x, z], out_low, step), round([x, z], out_high, step)]);
            let [foot_from, foot_to] = [from[0], to[0]].map(|[px, pz]| [px, low, pz]);
            let [top_from, top_to] = [from[1], to[1]].map(|[px, pz]| [px, high, pz]);

            if band == 0 {
                drawing.triangle([[x, low, z], top_to, top_from]);
            } else if band == BANDS - 1 {
                drawing.triangle([foot_from, foot_to, [x, high, z]]);
            } else {
                drawing.quad([foot_from, foot_to, top_to, top_from]);
            }
        }
    }
}
