//! Valleys traced, not loaded: wings of unequal pitch under roofs that overhang their walls.

use super::roof_from_lines::{traced, whole};
use super::{close, corners, sorted};
use crate::{Derived, Engine, Id, Operation, Reading, SetOverhang};

use super::Flat;

/// An L-shaped house traced along its roof's edge. Its walls stand on (0, 0), (0, 12),
/// (12, 12), (12, 7), (6, 7), (6, 0): a wing 6 m wide running north and one 5 m deep running
/// east, both ridges at 6 m over eaves at 3 m, so the first rises 1 m per metre and the second
/// 1.2 m. Eaves reach 0.5 m past their walls, the north and east gables' verges 0.3 m.
pub(super) fn house() -> (Engine, Reading) {
    let outline: [Flat; 7] = [
        [-0.5, -0.3],
        [-0.5, 12.5],
        [12.3, 12.5],
        [12.3, 6.5],
        [6.5, 6.5],
        [6.5, -0.3],
        [-0.5, -0.3],
    ];
    let meet = [3.0, 9.5];
    let ridges: [Flat; 3] = [[3.0, -0.3], meet, [12.3, 9.5]];
    let (engine, answer) = traced(
        &[
            &outline,
            &ridges,
            &[[-0.5, 12.5], meet],
            &[[6.5, 6.5], meet],
        ],
        &[
            [[-0.5, -0.3], [-0.5, 12.5]],
            [[-0.5, 12.5], [12.3, 12.5]],
            [[12.3, 6.5], [6.5, 6.5]],
            [[6.5, 6.5], [6.5, -0.3]],
        ],
        Some(6.0),
    );

    answer.unwrap();

    let reading = whole(&engine);

    (engine, reading)
}

/// The faces' ids in the wall line's order: west, south, south of the yard, west of the yard.
fn faces(reading: &Reading) -> [Id; 4] {
    let faces = reading
        .derived
        .iter()
        .filter_map(|(id, value)| match value {
            Derived::Face { .. } => Some(*id),
            Derived::Part { .. }
            | Derived::Edge { .. }
            | Derived::WallItem { .. }
            | Derived::Opening { .. }
            | Derived::Balcony { .. }
            | Derived::Equipment { .. }
            | Derived::GroundEquipment { .. }
            | Derived::RoofItem { .. }
            | Derived::RoofChimney { .. }
            | Derived::RoofWindow { .. }
            | Derived::ExistingPv { .. }
            | Derived::Obstacle { .. }
            | Derived::GroundSurface { .. }
            | Derived::CarPlace { .. }
            | Derived::Fence { .. }
            | Derived::ModuleType { .. }
            | Derived::OptimizerType { .. }
            | Derived::Optimizer { .. }
            | Derived::MicroInverterType { .. }
            | Derived::MicroInverter { .. }
            | Derived::AcCircuit { .. }
            | Derived::PvString { .. }
            | Derived::ModuleField { .. }
            | Derived::RackField { .. }
            | Derived::Module { .. }
            | Derived::Point { .. } => None,
        });

    faces.collect::<Vec<_>>().try_into().unwrap()
}

fn face(reading: &Reading, id: Id) -> (f64, f64) {
    super::face(reading, id.0)
}

/// The steeper wing's rise per metre, and how much longer than level a metre of it is.
const STEEP: f64 = 1.2;

fn steep() -> f64 {
    STEEP.hypot(1.0)
}

#[test]
fn a_traced_valley_and_hip_solve_two_wings_pitches_from_one_top() {
    let (_, reading) = house();
    let [west, south, yard_south, yard_west] = faces(&reading);

    close(face(&reading, west).0, 45.0);
    close(face(&reading, yard_west).0, 45.0);
    close(face(&reading, south).0, STEEP.atan().to_degrees());
    close(face(&reading, yard_south).0, STEEP.atan().to_degrees());
}

#[test]
fn faces_of_unequal_pitch_meet_in_a_valley_from_the_walls_corner_to_the_ridges() {
    let (_, reading) = house();
    let [_, _, yard_south, yard_west] = faces(&reading);

    for id in [yard_south, yard_west] {
        let corners = sorted(&reading.meshes[&id]);

        // From where the ridges meet, over the walls' inner corner (6, 7) at the eave height,
        // on down the overhangs to the roof's edge 0.6 m further out and 0.6 m lower.
        assert!(corners.contains(&[3000, 6000, 9500]), "{corners:?}");
        assert!(corners.contains(&[6600, 2400, 6500]), "{corners:?}");
    }

    // The roof's inner corner is the flatter face's, 0.5 m under its eave: the steeper one
    // would lie lower there.
    assert!(sorted(&reading.meshes[&yard_west]).contains(&[6500, 2500, 6500]));
    assert!(!sorted(&reading.meshes[&yard_south]).contains(&[6500, 2500, 6500]));
}

#[test]
fn a_valleyed_roof_of_unequal_pitches_covers_its_overhanging_outline_once() {
    let (_, reading) = house();
    let [west, south, yard_south, yard_west] = faces(&reading);
    let root = std::f64::consts::SQRT_2;

    // Seen from above: 39.40416…, 33.29583…, 22.5 and 29.2 m², together the outline's 124.4.
    close(
        face(&reading, west).1,
        (3.5 * (12.3 + 5.0 / 12.0 + 9.8) / 2.0) * root,
    );
    close(
        face(&reading, south).1,
        (27.9 + 3.5 * (1.0 / 12.0 + 3.0) / 2.0) * steep(),
    );
    close(face(&reading, yard_south).1, 22.5 * steep());
    close(face(&reading, yard_west).1, 29.2 * root);
}

#[test]
fn every_corner_of_a_face_of_a_valleyed_roof_lies_on_its_plane() {
    let (_, reading) = house();
    let [west, south, yard_south, yard_west] = faces(&reading);

    // Millimetres: 3 m over each base edge's wall, rising inward.
    for corner in corners(&reading.meshes[&west]) {
        assert_eq!(corner[1], 3000 + corner[0]);
    }

    for corner in corners(&reading.meshes[&yard_west]) {
        assert_eq!(corner[1], 3000 + 6000 - corner[0]);
    }

    for corner in corners(&reading.meshes[&south]) {
        assert!((corner[1] * 5 - (15000 + 6 * (12000 - corner[2]))).abs() <= 5);
    }

    for corner in corners(&reading.meshes[&yard_south]) {
        assert!((corner[1] * 5 - (15000 + 6 * (corner[2] - 7000))).abs() <= 5);
    }
}

#[test]
fn a_gable_wall_under_a_traced_valleyed_roof_closes_up_to_its_ridge() {
    let (engine, _) = house();
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let wall_line = saved["scene"]["buildings"][0]["parts"][0]["wallLine"].clone();
    // West, south, then the east gable in its two pieces from the south.
    let gable = [2, 3].map(|nth| Id(wall_line[nth]["edge"].as_u64().unwrap()));
    let reading = engine.read(&gable).unwrap();

    assert_eq!(
        corners(&reading.meshes[&gable[0]]),
        [
            [12000, 0, 12000],
            [12000, 0, 9500],
            [12000, 6000, 9500],
            [12000, 3000, 12000]
        ]
    );
    assert_eq!(
        corners(&reading.meshes[&gable[1]]),
        [
            [12000, 0, 9500],
            [12000, 0, 7000],
            [12000, 3000, 7000],
            [12000, 6000, 9500]
        ]
    );
}

#[test]
fn a_valleyed_roof_covers_its_outline_once_whatever_each_eave_overhangs() {
    let (mut engine, reading) = house();
    let [west, south, yard_south, yard_west] = faces(&reading);
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let wall_line = &saved["scene"]["buildings"][0]["parts"][0]["wallLine"];
    // The eave south of the yard, fifth along the wall line, now reaches 1 m out and the one
    // west of it not at all: the roof's inner corner moves to (6, 6).
    let eaves = [4, 5].map(|nth| Id(wall_line[nth]["edge"].as_u64().unwrap()));

    for (edge, overhang) in eaves.into_iter().zip([1.0, 0.0]) {
        engine
            .apply(&Operation::SetOverhang(SetOverhang { edge, overhang }))
            .unwrap();
    }

    let reading = whole(&engine);
    let level = [
        face(&reading, west).1 / std::f64::consts::SQRT_2,
        face(&reading, south).1 / steep(),
        face(&reading, yard_south).1 / steep(),
        face(&reading, yard_west).1 / std::f64::consts::SQRT_2,
    ];

    // 12.8 m square less the yard, 6.3 m by 6.3 m.
    close(level.iter().sum::<f64>(), 163.84 - 39.69);
    // The valley runs on from the walls' corner under the other face's overhang, down to the
    // roof's edge at (7.2, 6), 1.2 m under the eaves: west of the yard the roof is the strip
    // between ridge and wall up to the valley, and that corner beyond its wall.
    close(level[3], 3.0 * (7.3 + 9.8) / 2.0 + 1.2 / 2.0);

    for id in [yard_south, yard_west] {
        assert!(sorted(&reading.meshes[&id]).contains(&[7200, 1800, 6000]));
    }

    assert!(sorted(&reading.meshes[&yard_south]).contains(&[12300, 1800, 6000]));
}
