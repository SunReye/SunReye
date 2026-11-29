//! What a part stands on (ADR 30): the ground, a fixed height, or a roof face.

use super::{corners, heights, placed, sorted};
use crate::{Code, Engine, Id, ReadyRoof, Refusal};

/// A saved document with part `part` standing on `standing`, as it is stored.
pub(super) fn standing(saved: &str, part: u64, standing: &str) -> String {
    let part = format!(r#"{{"id":{part},"#);

    assert!(saved.contains(&part), "{saved}");
    saved.replacen(&part, &format!(r#"{part}"standing":{standing},"#), 1)
}

/// A Flachdach 10 m by 8 m, its walls 3 m high, standing 2.5 m up.
fn raised() -> (Engine, crate::Reading) {
    let (flat, _) = placed(ReadyRoof::Flachdach);
    let mut engine = Engine::default();
    let answer = engine
        .load(&standing(&flat.save().unwrap(), 2, r#"{"height":2.5}"#))
        .unwrap();

    (engine, answer.changed)
}

#[test]
fn a_part_at_a_fixed_height_has_its_walls_and_roof_from_there_up() {
    let (_, reading) = raised();

    // The west wall, from 2.5 m to its eave 3 m higher.
    assert_eq!(
        corners(&reading.meshes[&Id(7)]),
        [[0, 2500, 0], [0, 2500, 8000], [0, 5500, 8000], [0, 5500, 0]]
    );
    assert!(
        sorted(&reading.meshes[&Id(11)])
            .iter()
            .all(|corner| corner[1] == 5500)
    );
}

#[test]
fn a_parts_heights_are_measured_from_what_it_stands_on() {
    let (_, reading) = raised();

    assert_eq!(heights(&reading, 2), (3.0, 3.0));
}

#[test]
fn standing_is_saved_only_where_a_part_does_not_stand_on_the_ground() {
    let (engine, _) = raised();
    let (flat, _) = placed(ReadyRoof::Flachdach);

    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""standing":{"height":2.5}"#)
    );
    assert!(!flat.save().unwrap().contains("standing"));
    super::reloads(&engine);
}

#[test]
fn a_part_standing_on_a_face_its_building_lacks_is_refused() {
    let (flat, _) = placed(ReadyRoof::Flachdach);
    let saved = standing(&flat.save().unwrap(), 2, r#"{"face":9}"#);

    assert_eq!(
        Engine::default().load(&saved),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(9)]
        })
    );
}

#[test]
fn a_part_standing_on_a_face_of_its_own_is_refused() {
    let (flat, _) = placed(ReadyRoof::Flachdach);
    let saved = standing(&flat.save().unwrap(), 2, r#"{"face":11}"#);

    assert_eq!(
        Engine::default().load(&saved),
        Err(Refusal {
            code: Code::MalformedDocument,
            ids: vec![Id(2)]
        })
    );
}

/// A Satteldach 10 m by 8 m, eaves at 3 m, ridge at 7 m: its south face 11 rises 1 m per
/// metre north from z = 8. On it part 21 over x 4 to 6 and z 5 to 7, its front to the south:
/// edges 17 west, 18 front, 19 east, 20 back; its eave 1 m above the face at its front; its
/// face 22 rises from the front to meet the face at its back.
pub(super) fn dormer() -> Engine {
    let (host, _) = placed(ReadyRoof::Satteldach);
    let mut saved: serde_json::Value = serde_json::from_str(&host.save().unwrap()).unwrap();
    let building = &mut saved["scene"]["buildings"][0];
    let walls = [[4.0, 5.0], [4.0, 7.0], [6.0, 7.0], [6.0, 5.0]];

    for (nth, [x, z]) in (0..).zip(walls) {
        building["points"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({"id": 13 + nth, "x": x, "z": z}));
        building["edges"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({"id": 17 + nth, "from": 13 + nth, "to": 13 + (nth + 1) % 4}));
    }

    building["parts"].as_array_mut().unwrap().push(serde_json::json!({
        "id": 21,
        "standing": {"face": 11},
        "wallLine": (17..21).map(|edge| serde_json::json!({"edge": edge, "overhang": 0.0})).collect::<Vec<_>>(),
        "eaveHeight": 1.0,
        "faces": [{"id": 22, "pitch": 0.5_f64.atan().to_degrees(), "baseEdge": 18}],
    }));
    saved["nextId"] = 23.into();

    let mut engine = Engine::default();

    engine.load(&saved.to_string()).unwrap();

    engine
}

#[test]
fn a_part_on_a_face_measures_its_eave_above_that_face_at_its_front_edge() {
    let engine = dormer();
    let reading = engine.read(&[Id(21)]).unwrap();

    // The face lies 4 m up under the front, so the front wall stands from there to 5 m.
    assert_eq!(
        corners(&reading.meshes[&Id(18)]),
        [
            [4000, 4000, 7000],
            [6000, 4000, 7000],
            [6000, 5000, 7000],
            [4000, 5000, 7000]
        ]
    );
    // Its roof meets the face 2 m above its front.
    assert_eq!(heights(&reading, 21), (1.0, 2.0));
    super::reloads(&engine);
}

#[test]
fn a_dormers_cheeks_are_walls_from_the_face_up_and_its_back_has_none() {
    let reading = dormer().read(&[Id(21)]).unwrap();

    assert_eq!(
        corners(&reading.meshes[&Id(19)]),
        [[6000, 4000, 7000], [6000, 6000, 5000], [6000, 5000, 7000]]
    );
    assert_eq!(reading.meshes[&Id(20)].indices, [0_u32; 0]);
}

#[test]
fn a_part_on_a_face_follows_its_plane_when_that_faces_pitch_is_typed() {
    let mut engine = dormer();
    let flatter = crate::SetPitch {
        face: Id(11),
        pitch: 0.5_f64.atan().to_degrees(),
    };

    engine.apply(&crate::Operation::SetPitch(flatter)).unwrap();

    // The face now lies 3.5 m up under the front.
    let front = corners(&engine.read(&[Id(18)]).unwrap().meshes[&Id(18)]);

    assert_eq!(front[0], [4000, 3500, 7000]);
    assert_eq!(front[3], [4000, 4500, 7000]);
}

#[test]
fn a_part_on_a_face_cuts_its_wall_line_out_of_that_faces_module_area() {
    let reading = dormer().read(&[Id(1)]).unwrap();
    let root = std::f64::consts::SQRT_2;
    let crate::Derived::Face {
        area, module_area, ..
    } = reading.derived[&Id(11)]
    else {
        panic!("11 is no face");
    };
    let crate::Derived::Face {
        area: other,
        module_area: uncut,
        ..
    } = reading.derived[&Id(12)]
    else {
        panic!("12 is no face");
    };

    // The face keeps its outline: 10.6 m by 4.5 m seen from above; the dormer's walls stand
    // on 2 m by 2 m of it.
    super::close(area, 10.6 * 4.5 * root);
    super::close(module_area, 43.7 * root);
    super::close(uncut, other);
    assert_eq!(corners(&reading.meshes[&Id(11)]).len(), 4);
}

#[test]
fn a_deleted_face_takes_the_parts_standing_on_it() {
    let mut engine = dormer();
    let answer = engine
        .apply(&crate::Operation::Delete(crate::Delete {
            ids: vec![Id(11)],
        }))
        .unwrap();

    // The face, then the dormer's points, edges, part and face.
    assert_eq!(
        answer.deleted,
        std::iter::once(11)
            .chain(13..23)
            .map(Id)
            .collect::<Vec<_>>()
    );
    super::reloads(&engine);
}

#[test]
fn a_deleted_part_takes_the_parts_standing_on_its_faces() {
    let mut engine = dormer();
    let answer = engine
        .apply(&crate::Operation::Delete(crate::Delete {
            ids: vec![Id(2)],
        }))
        .unwrap();

    assert!(answer.deleted.contains(&Id(21)), "{:?}", answer.deleted);
    assert!(!engine.save().unwrap().contains("standing"));
}

#[test]
fn a_part_on_a_face_merged_away_stands_on_the_face_that_keeps_its_id() {
    // A Pultdach 10 m by 8 m whose south eave is two edges, 8 (6 m) and 9 (4 m), with a face
    // each on one plane, 13 and 14; a part on the smaller.
    let walls = [[0.0, 0.0], [0.0, 8.0], [6.0, 8.0], [10.0, 8.0], [10.0, 0.0]];
    let host = super::arms::part(&walls, &[], &[(1, 45.0), (2, 45.0)]);
    let mut saved: serde_json::Value = serde_json::from_str(&host).unwrap();
    let building = &mut saved["scene"]["buildings"][0];
    let walls = [[7.0, 5.0], [7.0, 7.0], [9.0, 7.0], [9.0, 5.0]];

    for (nth, [x, z]) in (0..).zip(walls) {
        building["points"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({"id": 15 + nth, "x": x, "z": z}));
        building["edges"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({"id": 19 + nth, "from": 15 + nth, "to": 15 + (nth + 1) % 4}));
    }

    building["parts"].as_array_mut().unwrap().push(serde_json::json!({
        "id": 23,
        "standing": {"face": 14},
        "wallLine": (19..23).map(|edge| serde_json::json!({"edge": edge, "overhang": 0.0})).collect::<Vec<_>>(),
        "eaveHeight": 1.0,
        "faces": [{"id": 24, "pitch": 0.0, "height": 1.0}],
    }));
    saved["nextId"] = 25.into();

    let mut engine = Engine::default();

    engine.load(&saved.to_string()).unwrap();

    // The point between the two eaves goes: the faces merge, the larger keeping its id.
    let answer = engine
        .apply(&crate::Operation::DeletePoint(crate::DeletePoint {
            point: Id(4),
        }))
        .unwrap();

    assert_eq!(answer.deleted, [Id(4), Id(9), Id(14)]);
    assert!(
        engine.save().unwrap().contains(r#""standing":{"face":13}"#),
        "{}",
        engine.save().unwrap()
    );
}

#[test]
fn a_moved_part_takes_the_parts_standing_on_its_faces_along() {
    let mut engine = dormer();
    let east = crate::Move {
        ids: vec![Id(2)],
        offset: [1.0, 0.0],
        up: 0.0,
    };

    engine.apply(&crate::Operation::Move(east)).unwrap();

    let front = corners(&engine.read(&[Id(18)]).unwrap().meshes[&Id(18)]);

    assert_eq!(front[0], [5000, 4000, 7000]);
}
