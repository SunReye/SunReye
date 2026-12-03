//! How a balcony is drawn, struck and listed (ADR 35 *Look*, ADR 31): a clay slab hanging free
//! under its floor and a solid clay railing on its three free sides, in a mesh under its id.

use serde_json::json;

use super::balconies::balcony;
use super::opening_look::{bounds, finishes};
use super::openings::apply;
use super::pick::ray;
use super::placed;
use crate::{Element, Finish, Id, Kind, Mesh, ReadyRoof, Struck};

/// The room `mesh` closes in, in cubic metres: positive only where every closed box of it is
/// wound counter-clockwise seen from outside.
fn volume(mesh: &Mesh) -> f64 {
    let at = |corner: u32| {
        let index = corner as usize * 3;

        [0, 1, 2].map(|axis| f64::from(mesh.positions[index + axis]))
    };

    mesh.indices
        .chunks(3)
        .map(|triangle| {
            let [a, b, c] = [0, 1, 2].map(|corner| at(triangle[corner]));

            (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0])
                + a[2] * (b[0] * c[1] - b[1] * c[0]))
                / 6.0
        })
        .sum()
}

#[test]
fn a_balcony_is_a_clay_slab_under_its_floor_and_a_railing_on_its_three_free_sides() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // From 2 m to 5 m along the south wall, at z = 8; its floor 2.8 m up, 1.2 m deep.
    let answer = apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();
    let mesh = &answer.changed.meshes[&Id(13)];

    // Nothing else is drawn again: the wall behind it stays whole.
    assert_eq!(answer.changed.meshes.keys().collect::<Vec<_>>(), [&Id(13)]);
    assert_eq!(finishes(mesh), [Finish::Frame]);
    assert_eq!(mesh.finishes[0].count as usize, mesh.indices.len());
    // Its slab 20 cm under its floor, its railing 1 m over it.
    assert_eq!(bounds(mesh), [[2000, 5000], [2600, 3800], [8000, 9200]]);
    // Closed boxes, each wound outward: the slab, 3 m by 20 cm by 1.2 m, a front of 5 cm and two
    // ends of 5 cm by 1.15 m, each 1 m high.
    assert!((volume(mesh) - (0.72 + 0.15 + 2.0 * 0.0575)).abs() < 1e-4);
    assert_eq!(engine.read(&[Id(13)]).unwrap().meshes[&Id(13)], *mesh);
}

#[test]
fn a_balcony_without_a_railing_is_its_slab() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, &balcony(8, 2.0, &json!({"railing": 0.0}))).unwrap();
    let mesh = &answer.changed.meshes[&Id(13)];

    assert_eq!(bounds(mesh), [[2000, 5000], [2600, 2800], [8000, 9200]]);
    assert!((volume(mesh) - 0.72).abs() < 1e-4);
}

#[test]
fn a_ray_strikes_a_balcony_before_its_wall_and_it_is_listed_with_its_part() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);

    apply(&mut engine, &balcony(8, 2.0, &json!({}))).unwrap();

    let railing = engine
        .pick(&ray([3.0, 3.2, 20.0], [0.0, 0.0, -1.0]))
        .unwrap()
        .unwrap();

    assert_eq!(
        (railing.id, railing.kind, railing.part, railing.wall_spot),
        (Id(13), Struck::Balcony, Id(2), None)
    );
    assert!((railing.at[2] - 9.2).abs() < 1e-6);
    assert_eq!(
        engine.elements()[13],
        Element {
            id: Id(13),
            kind: Kind::Balcony,
            building: Id(1),
            part: Some(Id(2)),
            standing: None,
            opening: None,
            obstacle: None,
            name: None,
            field: None,
            device: None,
            roof: None,
            turned_ridge: false,
        }
    );
}
