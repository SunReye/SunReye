use super::r#move::{drawn, points};
use crate::{Code, Engine, Id, Operation, Refusal, Rotate};

fn rotated(ids: &[u64], centre: [f64; 2], angle: f64) -> Operation {
    Operation::Rotate(Rotate {
        ids: ids.iter().copied().map(Id).collect(),
        centre,
        angle,
    })
}

/// Every saved point's x and z.
fn places(engine: &Engine) -> Vec<[f64; 2]> {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();

    saved["scene"]["buildings"][0]["points"]
        .as_array()
        .unwrap()
        .iter()
        .map(|point| [point["x"].as_f64().unwrap(), point["z"].as_f64().unwrap()])
        .collect()
}

#[test]
fn a_quarter_turn_is_clockwise_seen_from_above_and_exact() {
    let mut engine = drawn();

    // About the south-west corner: the corner due north of it, (0, -3), lands due east.
    engine.apply(&rotated(&[1], [0.0, 0.0], 90.0)).unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":3.0,"z":4.0},{"id":4,"x":3.0,"z":0.0},"#,
            r#"{"id":5,"x":0.0,"z":0.0},{"id":6,"x":0.0,"z":4.0}]"#,
        )
    );
}

#[test]
fn quarter_turns_about_a_centre_stay_exact_whichever_way_they_are_named() {
    for (angle, north_east) in [
        (180.0, [0.0, 1.0]),
        (270.0, [0.0, -3.0]),
        (-90.0, [0.0, -3.0]),
        (360.0, [4.0, -3.0]),
        (450.0, [4.0, 1.0]),
    ] {
        let mut engine = drawn();

        // About the middle of the east wall, (4, -1).
        engine.apply(&rotated(&[2], [2.0, -1.0], angle)).unwrap();

        assert_eq!(places(&engine)[0], north_east, "turned {angle}");
    }
}

#[test]
fn a_turn_between_quarters_keeps_every_length() {
    let mut engine = drawn();

    let answer = engine.apply(&rotated(&[1], [0.0, 0.0], 30.0)).unwrap();
    let [x, z] = places(&engine)[3];

    // The south-east corner, 4 m east of the centre, swings south: 4 cos 30 and 4 sin 30.
    assert!((x - 12.0_f64.sqrt()).abs() < 1e-12, "{x}");
    assert!((z - 2.0).abs() < 1e-12, "{z}");
    // Its four walls, its face and the grid object by it.
    assert_eq!(answer.changed.meshes.len(), 6);
}

#[test]
fn rotating_points_turns_only_them() {
    let mut engine = drawn();

    engine.apply(&rotated(&[3], [4.0, 0.0], 90.0)).unwrap();

    assert_eq!(
        points(&engine),
        concat!(
            r#"[{"id":3,"x":7.0,"z":0.0},{"id":4,"x":0.0,"z":-3.0},"#,
            r#"{"id":5,"x":0.0,"z":0.0},{"id":6,"x":4.0,"z":0.0}]"#,
        )
    );
}

#[test]
fn a_rotation_is_refused_as_a_move_is() {
    let refused = |operation, code, ids: &[u64]| {
        let mut engine = drawn();

        assert_eq!(
            engine.apply(&operation),
            Err(Refusal {
                code,
                ids: ids.iter().copied().map(Id).collect()
            })
        );
        assert_eq!(engine.save().unwrap(), drawn().save().unwrap());
    };

    refused(rotated(&[1, 40], [0.0, 0.0], 90.0), Code::UnknownId, &[40]);
    refused(rotated(&[9], [0.0, 0.0], 90.0), Code::WrongKind, &[9]);
    refused(
        rotated(&[1], [0.0, 0.0], f64::NAN),
        Code::InvalidNumber,
        &[],
    );
    refused(
        rotated(&[1], [f64::INFINITY, 0.0], 90.0),
        Code::InvalidNumber,
        &[],
    );
}
