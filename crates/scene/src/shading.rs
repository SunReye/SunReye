//! What the scene shades with (ADR 35 *Physics*): the faces and solids handed to the `pv` crate,
//! so what is drawn is what shades.
//!
//! Every point is in the scene's coordinates (metres: +x east, +y up, -z north). Every face is a
//! flat polygon wound counter-clockwise seen from outside, under its element's [`Id`].
//!
//! Only the kinds explicitly listed shade: buildings here (roof faces with overhangs, fixed faces
//! and walls of closed parts); roof chimneys in [`lying::shading`], balconies in
//! [`items::shading`], obstacles in [`OnGround::shading`](crate::ground::OnGround::shading), and
//! racked modules, each the tilted face it is drawn as, in
//! [`Holding::shading`](crate::modules::held::Holding::shading). Any other kind shades nothing
//! unless added to its list.

use crate::Id;
use crate::items::lying::{self, Lying};
use crate::items::{self, Stood, Wall};
use crate::modules::held;
use crate::roof::{self, Frame, Roof, Roofs};
use crate::scene::{Building, Item, Part, Scene};

/// What the scene shades with: flat polygons and analytical round solids, each under its element's
/// [`Id`].
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Shading {
    pub faces: Vec<ShadeFace>,
    pub solids: Vec<ShadeSolid>,
}

/// One flat polygon that casts shade, counter-clockwise seen from outside, under its element's
/// [`Id`].
#[derive(Clone, Debug, PartialEq)]
pub struct ShadeFace {
    pub id: Id,
    pub corners: Vec<[f64; 3]>,
}

/// One round body that casts shade, under its element's [`Id`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ShadeSolid {
    pub id: Id,
    pub solid: Solid,
}

/// A round body as the `pv` crate shades with it (ADR 35): a pole, or a tree's trunk or crown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Solid {
    Sphere {
        centre: [f64; 3],
        radius: f64,
    },
    Cylinder {
        base: [f64; 3],
        radius: f64,
        height: f64,
    },
    /// `radius` at its base, narrowing to its apex `height` above.
    Cone {
        base: [f64; 3],
        radius: f64,
        height: f64,
    },
}

/// Everything in `scene` that casts shade.
pub fn of(scene: &Scene) -> Shading {
    let mut shading = Shading::default();

    for building in &scene.buildings {
        add_building(building, &mut shading);
    }

    for on in &scene.ground {
        let id = on.id();
        let (faces, solids) = on.shading();

        push_faces(&mut shading, id, faces);
        shading
            .solids
            .extend(solids.into_iter().map(|solid| ShadeSolid { id, solid }));
    }

    // After every other kind, so a scene without a rack field hands over what it did before.
    let mut roofs = Roofs::default();

    for holding in held::holdings(scene) {
        for (id, face) in holding.shading(&mut roofs) {
            push_faces(&mut shading, id, [face]);
        }
    }

    shading
}

fn add_building(building: &Building, shading: &mut Shading) {
    let roofs: Vec<(&Part, Roof)> = building
        .parts
        .iter()
        .map(|part| (part, roof::of(building, part)))
        .collect();

    for (part, roof) in &roofs {
        add_part(part, roof, shading);
    }

    for item in &building.items {
        add_item(building, &roofs, item, shading);
    }
}

fn add_part(part: &Part, roof: &Roof, shading: &mut Shading) {
    for (id, pieces) in &roof.faces {
        push_faces(shading, *id, pieces.iter().cloned());
    }

    for fixed in &part.fixed_faces {
        push_faces(shading, fixed.id, [fixed.polygon.clone()]);
    }

    if !part.open {
        for (id, pieces) in &roof.walls {
            push_faces(shading, *id, pieces.iter().cloned());
        }
    }
}

fn add_item(building: &Building, roofs: &[(&Part, Roof)], item: &Item, shading: &mut Shading) {
    if let Some(stood) = Stood::of(item) {
        let wall = roofs
            .iter()
            .find(|(part, _)| part.id == stood.part)
            .and_then(|(part, roof)| Wall::of(building, part, roof, stood.edge))
            .filter(|wall| !wall.open);

        if let Some(wall) = wall {
            push_faces(shading, stood.id, items::shading(&wall, &stood));
        }
    } else if let Some(lying) = Lying::of(item) {
        let frame = roofs
            .iter()
            .find(|(part, _)| part.id == lying.part)
            .and_then(|(part, roof)| Frame::on(part, roof, lying.face));

        if let Some(frame) = frame {
            push_faces(shading, lying.id, lying::shading(&frame, &lying));
        }
    }
}

fn push_faces(shading: &mut Shading, id: Id, polygons: impl IntoIterator<Item = Vec<[f64; 3]>>) {
    shading.faces.extend(
        polygons
            .into_iter()
            .filter(|corners| corners.len() >= 3)
            .map(|corners| ShadeFace { id, corners }),
    );
}
