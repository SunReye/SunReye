//! A module as every reader takes it (ADR 34, 35): what holds it, what carries that, its type,
//! and where it lies, read in one place.

use super::benchmark::house;
use crate::modules::held::{self, Holder, Stands};
use crate::modules::{Carrier, Side};
use crate::roof::Roofs;
use crate::{Id, document};

fn scene() -> crate::scene::Scene {
    let saved = house().save().unwrap();

    document::load(&saved).unwrap().0
}

/// Every module of the house: its id, holder, building, part and type.
fn modules() -> Vec<(Id, Holder, Id, Option<Id>, Id)> {
    held::every(&scene())
        .map(|module| {
            let holding = module.holding;

            (
                module.id,
                holding.holder,
                holding.building,
                holding.part(),
                holding.module_type,
            )
        })
        .collect()
}

#[test]
fn every_module_of_the_house_is_read_with_its_field_its_carrier_and_its_type() {
    let read: Vec<_> = modules()
        .into_iter()
        .filter(|(_, _, building, _, _)| *building == Id(13))
        .collect();
    let south = Holder::Field {
        id: Id(89),
        carrier: Carrier::RoofFace {
            part: Id(26),
            face: Id(28),
        },
    };
    let west = Holder::Field {
        id: Id(102),
        carrier: Carrier::RoofFace {
            part: Id(26),
            face: Id(27),
        },
    };
    let on = |id, holder| (Id(id), holder, Id(13), Some(Id(26)), Id(88));

    assert_eq!(
        read,
        [
            on(90, south),
            on(91, south),
            on(92, south),
            on(93, south),
            on(94, south),
            on(103, west),
            on(104, west),
        ]
    );
}

#[test]
fn every_module_of_the_annex_is_held_by_its_railing_row_or_its_rack_field() {
    let read: Vec<_> = modules()
        .into_iter()
        .filter(|(_, _, building, _, _)| *building == Id(112))
        .collect();
    let railing = Holder::Field {
        id: Id(134),
        carrier: Carrier::BalconyRailing {
            part: Id(113),
            balcony: Id(133),
            side: Side::Front,
        },
    };
    let rack = Holder::Rack {
        id: Id(123),
        stands: Stands::Face {
            part: Id(113),
            face: Id(122),
        },
    };
    let annexed = |id, holder| (Id(id), holder, Id(112), Some(Id(113)), Id(88));
    // The fields come before the racks.
    let held = [(135, railing), (136, railing)]
        .into_iter()
        .chain((124..=131).map(|id| (id, rack)))
        .map(|(id, holder)| annexed(id, holder))
        .collect::<Vec<_>>();

    assert_eq!(read, held);
}

#[test]
fn a_module_lies_at_its_faces_tilt_and_azimuth() {
    let scene = scene();
    let mut roofs = Roofs::default();
    let mut plane = |id| {
        let module = held::find(&scene, Id(id)).unwrap();
        let laid = module.holding.laid(&mut roofs).unwrap();

        module.plane(laid.lay())
    };
    let (tilt, azimuth) = plane(90);

    // The south face's pitch; the west face's.
    assert!((tilt - 50.194_428_907_734_81).abs() < 1e-9);
    assert!(azimuth.abs() < 1e-9);

    let (tilt, azimuth) = plane(103);

    assert!((tilt - 45.0).abs() < 1e-9);
    assert!((azimuth - 90.0).abs() < 1e-9);
}

#[test]
fn a_field_id_or_an_id_no_module_has_finds_none() {
    let scene = scene();

    assert!(held::find(&scene, Id(89)).is_none());
    assert!(held::find(&scene, Id(28)).is_none());
}
