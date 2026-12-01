//! Ready dormers (ADR 35): each a part standing on a roof face.

use super::{close, corners, face, heights, placed, reloads};
use crate::{Answer, Code, Engine, Id, Operation, PlaceDormer, ReadyDormer, ReadyRoof, Refusal};

/// A dormer 2 m wide and 2 m deep about (5, 6) on face 11, the south face of a Satteldach
/// 10 m by 8 m that rises 1 m per metre north from its eave at z = 8, 3 m up. The face lies 4 m
/// up under the dormer's front at z = 7 and 6 m up under its back.
pub(super) fn dormer(dormer: ReadyDormer, eave_height: Option<f64>) -> PlaceDormer {
    PlaceDormer {
        dormer,
        face: Id(11),
        middle: [5.0, 6.0],
        width: 2.0,
        depth: 2.0,
        eave_height,
    }
}

/// `engine`'s scene loaded again with its part `part` carried `east` metres along x: a document
/// may lay one dormer over another, which no edit does.
pub(super) fn laid_over(engine: &Engine, part: u64, east: f64) -> Engine {
    let mut saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let building = &mut saved["scene"]["buildings"][0];
    let lines: Vec<u64> = building["parts"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|own| own["id"] == part)
        .flat_map(|own| own["wallLine"].as_array().unwrap())
        .filter_map(|side| side["edge"].as_u64())
        .collect();
    let ends: Vec<u64> = building["edges"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|edge| edge["id"].as_u64().is_some_and(|id| lines.contains(&id)))
        .flat_map(|edge| [edge["from"].as_u64(), edge["to"].as_u64()])
        .flatten()
        .collect();

    for point in building["points"].as_array_mut().unwrap() {
        if point["id"].as_u64().is_some_and(|id| ends.contains(&id)) {
            point["x"] = (point["x"].as_f64().unwrap() + east).into();
        }
    }

    let mut loaded = Engine::default();

    loaded.load(&saved.to_string()).unwrap();

    loaded
}

/// The Satteldach with `placing` on it: part 13, points 14 to 17 from the back's west end round
/// by the front, edges 18 west cheek, 19 front, 20 east cheek, 21 back, faces from 22.
pub(super) fn on_a_satteldach(placing: PlaceDormer) -> (Engine, Result<Answer, Refusal>) {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = engine.apply(&Operation::PlaceDormer(placing));

    (engine, answer)
}

fn part(engine: &Engine) -> serde_json::Value {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"][0]["parts"][1].clone()
}

fn refused(placing: PlaceDormer, code: Code, ids: &[u64]) {
    let (engine, answer) = on_a_satteldach(placing);
    let (untouched, _) = placed(ReadyRoof::Satteldach);

    assert_eq!(
        answer,
        Err(Refusal {
            code,
            ids: ids.iter().map(|&id| Id(id)).collect()
        })
    );
    assert_eq!(engine.save().unwrap(), untouched.save().unwrap());
}

#[test]
fn a_schleppgaube_is_a_part_on_its_face_under_one_face_rising_from_its_front() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));
    let answer = answer.unwrap();

    assert_eq!(answer.created, (13..23).map(Id).collect::<Vec<_>>());
    assert_eq!(
        part(&engine),
        serde_json::json!({
            "id": 13,
            "standing": {"face": 11},
            "wallLine": [
                {"edge": 18, "overhang": 0.3},
                {"edge": 19, "overhang": 0.5},
                {"edge": 20, "overhang": 0.3},
                {"edge": 21, "overhang": 0.0},
            ],
            "eaveHeight": 1.0,
            "faces": [{"id": 22, "pitch": part(&engine)["faces"][0]["pitch"], "baseEdge": 19}],
        })
    );
    close(face(&answer.changed, 22).0, 0.5_f64.atan().to_degrees());
    // Its front wall stands on the face, 4 m up, to its eave 1 m above.
    assert_eq!(
        corners(&answer.changed.meshes[&Id(19)]),
        [
            [4000, 4000, 7000],
            [6000, 4000, 7000],
            [6000, 5000, 7000],
            [4000, 5000, 7000]
        ]
    );
    // Its top meets the face at its back.
    close(heights(&answer.changed, 13).1, 2.0);
    reloads(&engine);
}

#[test]
fn a_dormer_placed_drops_its_buildings_recipe() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, None));

    answer.unwrap();
    assert!(!engine.save().unwrap().contains("recipe"));
}

#[test]
fn a_dormers_front_eave_stands_halfway_up_to_its_top_where_none_is_given() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, None));

    answer.unwrap();
    close(part(&engine)["eaveHeight"].as_f64().unwrap(), 1.0);
}

#[test]
fn a_flachdachgaube_is_level_at_its_top() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Flachdachgaube, None));
    let reading = answer.unwrap().changed;

    close(part(&engine)["eaveHeight"].as_f64().unwrap(), 2.0);
    close(part(&engine)["faces"][0]["height"].as_f64().unwrap(), 2.0);
    assert_eq!(part(&engine)["faces"][0]["pitch"], 0.0);
    assert!(
        corners(&reading.meshes[&Id(22)])
            .iter()
            .all(|corner| corner[1] == 6000)
    );
    // A cheek: from the face under the front up to the roof, which the face meets at the back.
    assert_eq!(
        corners(&reading.meshes[&Id(20)]),
        [[6000, 4000, 7000], [6000, 6000, 5000], [6000, 6000, 7000]]
    );
}

#[test]
fn a_satteldachgaubes_cheeks_meet_the_face_where_its_eaves_do() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Satteldachgaube, Some(1.0)));
    let reading = answer.unwrap().changed;

    // A ridge up its middle, 2 m above the face under its front, 1 m above its eaves.
    close(heights(&reading, 13).1, 2.0);
    close(face(&reading, 22).0, 45.0);
    close(face(&reading, 23).0, 45.0);
    assert_eq!(part(&engine)["faces"][0]["baseEdge"], 18);
    assert_eq!(part(&engine)["faces"][1]["baseEdge"], 20);
    // The east cheek ends where the face reaches the eave, 1 m behind the front.
    assert_eq!(
        corners(&reading.meshes[&Id(20)]),
        [[6000, 4000, 7000], [6000, 5000, 6000], [6000, 5000, 7000]]
    );
    // Its faces end in valleys where they run into the face: none of them under it.
    for id in [22, 23] {
        for corner in corners(&reading.meshes[&Id(id)]) {
            assert!(corner[1] >= 3000 + 8000 - corner[2], "{corner:?}");
        }

        assert!(corners(&reading.meshes[&Id(id)]).contains(&[5000, 6000, 5000]));
    }
}

#[test]
fn a_walmgaube_has_a_hip_at_its_front() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Walmgaube, Some(1.0)));
    let reading = answer.unwrap().changed;
    let bases: Vec<_> = part(&engine)["faces"]
        .as_array()
        .unwrap()
        .iter()
        .map(|face| face["baseEdge"].as_u64().unwrap())
        .collect();

    assert_eq!(bases, [18, 19, 20]);
    close(heights(&reading, 13).1, 2.0);
    // The hip's apex, 1 m behind the front.
    assert!(corners(&reading.meshes[&Id(23)]).contains(&[5000, 6000, 6000]));
}

#[test]
fn a_zwerchhaus_stands_on_its_faces_eave_its_eaves_at_the_houses() {
    let (engine, answer) = on_a_satteldach(dormer(ReadyDormer::Zwerchhaus, None));
    let reading = answer.unwrap().changed;

    assert_eq!(part(&engine)["eaveHeight"], 0.0);
    // Its gable stands in the house's wall, on its eave at z = 8, up to a ridge 2 m higher.
    assert_eq!(
        corners(&reading.meshes[&Id(19)]),
        [[4000, 3000, 8000], [6000, 3000, 8000], [5000, 5000, 8000]]
    );
    // Its valleys run up the face to where its ridge meets it, 2 m in.
    for id in [22, 23] {
        assert!(corners(&reading.meshes[&Id(id)]).contains(&[5000, 5000, 6000]));
    }

    assert_eq!(corners(&reading.meshes[&Id(18)]), Vec::<[i64; 3]>::new());
    reloads(&engine);
}

#[test]
fn a_dormer_not_wholly_on_its_face_is_refused() {
    let off = PlaceDormer {
        middle: [9.9, 6.0],
        ..dormer(ReadyDormer::Schleppgaube, None)
    };

    refused(off, Code::OffFace, &[11]);
    // Over the ridge.
    refused(
        PlaceDormer {
            middle: [5.0, 4.5],
            ..dormer(ReadyDormer::Schleppgaube, None)
        },
        Code::OffFace,
        &[11],
    );
}

#[test]
fn a_dormer_on_a_face_without_slope_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Flachdach);
    let answer = engine.apply(&Operation::PlaceDormer(dormer(
        ReadyDormer::Schleppgaube,
        None,
    )));

    assert_eq!(
        answer,
        Err(Refusal {
            code: Code::WrongKind,
            ids: vec![Id(11)]
        })
    );
}

#[test]
fn a_dormer_on_no_face_is_refused() {
    let unknown = PlaceDormer {
        face: Id(99),
        ..dormer(ReadyDormer::Schleppgaube, None)
    };
    let wall = PlaceDormer {
        face: Id(8),
        ..dormer(ReadyDormer::Schleppgaube, None)
    };

    refused(unknown, Code::UnknownId, &[99]);
    refused(wall, Code::WrongKind, &[8]);
}

#[test]
fn a_dormer_that_does_not_fit_its_size_is_refused() {
    // A front eave at or over the top, or not above the face.
    for eave in [2.0, 2.5, 0.0, -1.0] {
        refused(
            dormer(ReadyDormer::Schleppgaube, Some(eave)),
            Code::InvalidNumber,
            &[],
        );
        refused(
            dormer(ReadyDormer::Satteldachgaube, Some(eave)),
            Code::InvalidNumber,
            &[],
        );
    }

    // A Flachdachgaube and a Zwerchhaus take no eave height: the one's is its top, the
    // other's the house's.
    refused(
        dormer(ReadyDormer::Flachdachgaube, Some(1.0)),
        Code::InvalidNumber,
        &[],
    );
    refused(
        dormer(ReadyDormer::Zwerchhaus, Some(1.0)),
        Code::InvalidNumber,
        &[],
    );
    // A hip as deep as the dormer leaves no ridge.
    refused(
        PlaceDormer {
            width: 4.0,
            ..dormer(ReadyDormer::Walmgaube, Some(1.0))
        },
        Code::InvalidNumber,
        &[],
    );
    refused(
        PlaceDormer {
            width: 0.0,
            ..dormer(ReadyDormer::Schleppgaube, None)
        },
        Code::CollapsingFace,
        &[],
    );
}

#[test]
fn a_dormer_follows_a_face_turned_with_its_building() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let turn = crate::Rotate {
        ids: vec![Id(1)],
        centre: [0.0, 0.0],
        angle: 90.0,
    };

    engine.apply(&Operation::Rotate(turn)).unwrap();

    // The south face now faces west: (x, z) went to (-z, x).
    let turned = PlaceDormer {
        middle: [-6.0, 5.0],
        ..dormer(ReadyDormer::Schleppgaube, Some(1.0))
    };
    let reading = engine
        .apply(&Operation::PlaceDormer(turned))
        .unwrap()
        .changed;

    assert_eq!(
        super::sorted(&reading.meshes[&Id(19)]),
        [
            [-7000, 4000, 4000],
            [-7000, 4000, 6000],
            [-7000, 5000, 4000],
            [-7000, 5000, 6000]
        ]
    );
}

/// Every ready dormer, and the front eave height it takes.
const DORMERS: [(ReadyDormer, Option<f64>); 5] = [
    (ReadyDormer::Schleppgaube, Some(1.0)),
    (ReadyDormer::Satteldachgaube, Some(1.0)),
    (ReadyDormer::Walmgaube, Some(1.0)),
    (ReadyDormer::Flachdachgaube, None),
    (ReadyDormer::Zwerchhaus, None),
];

/// Where `ready` stands in [`DORMERS`]: a new dormer does not compile until it is listed.
const fn listed(ready: ReadyDormer) -> usize {
    match ready {
        ReadyDormer::Schleppgaube => 0,
        ReadyDormer::Satteldachgaube => 1,
        ReadyDormer::Walmgaube => 2,
        ReadyDormer::Flachdachgaube => 3,
        ReadyDormer::Zwerchhaus => 4,
    }
}

#[test]
fn every_ready_dormer_loads_back_to_the_same_document_and_reading() {
    for (at, (ready, eave_height)) in DORMERS.into_iter().enumerate() {
        let (engine, answer) = on_a_satteldach(dormer(ready, eave_height));
        let mut again = Engine::default();
        let loaded = again.load(&engine.save().unwrap()).unwrap();

        answer.unwrap();
        assert_eq!(listed(ready), at);
        assert_eq!(again.save().unwrap(), engine.save().unwrap(), "{ready:?}");
        assert_eq!(
            loaded.changed,
            engine.read(&[Id(0), Id(1)]).unwrap(),
            "{ready:?}"
        );
    }
}

/// The dormer of these tests `east` metres further east.
fn beside(east: f64) -> Operation {
    Operation::PlaceDormer(PlaceDormer {
        middle: [5.0 + east, 6.0],
        ..dormer(ReadyDormer::Schleppgaube, Some(1.0))
    })
}

#[test]
fn a_dormer_overlapping_another_on_its_face_is_refused() {
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));
    let before = engine.save().unwrap();

    // Half its width east: the two would share 1 m by 2 m of the face.
    assert_eq!(
        engine.apply(&beside(1.0)),
        Err(Refusal {
            code: Code::OverlappingPart,
            ids: vec![Id(13)]
        })
    );
    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_dormer_cheek_to_cheek_with_another_is_taken() {
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));

    assert_eq!(engine.apply(&beside(2.0)).unwrap().created[0], Id(23));
    reloads(&engine);
}

#[test]
fn dormers_laid_over_each_other_take_the_place_they_share_out_of_the_module_area_once() {
    let (mut engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, Some(1.0)));

    engine.apply(&beside(2.0)).unwrap();

    // No edit lays one part over another: a document does. The second dormer, part 23, 1 m
    // west onto the first. Seen from above their walls stand on 3 m by 2 m of the face, not on
    // 2 by 2 twice; the face rises 1 m per metre.
    let reading = laid_over(&engine, 23, -1.0).read(&[Id(11)]).unwrap();
    let crate::Derived::Face {
        area, module_area, ..
    } = reading.derived[&Id(11)]
    else {
        panic!("11 is no face");
    };

    close(area - module_area, 6.0 * std::f64::consts::SQRT_2);
}
