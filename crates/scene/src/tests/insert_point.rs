use super::valley::house;
use super::{close, face, heights, placed, reloads, sorted};
use crate::{Answer, Code, Derived, Engine, Id, InsertPoint, Operation, ReadyRoof, Refusal};

pub(super) fn inserted(edge: u64, offset: f64) -> Operation {
    Operation::InsertPoint(InsertPoint {
        edge: Id(edge),
        offset,
    })
}

fn apply(engine: &mut Engine, edge: u64, offset: f64) -> Result<Answer, Refusal> {
    engine.apply(&inserted(edge, offset))
}

#[test]
fn an_inserted_point_splits_its_edge_and_the_start_piece_keeps_the_id() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    // The south eave, from the south-west corner 4 to the south-east corner 5.
    let answer = apply(&mut engine, 8, 4.0).unwrap();
    let saved = engine.save().unwrap();

    assert_eq!(
        (&answer.created, &answer.deleted),
        (&vec![Id(13), Id(14)], &vec![])
    );
    assert!(saved.contains(r#"{"id":13,"x":4.0,"z":8.0}"#));
    assert!(saved.contains(r#"{"id":8,"from":4,"to":13}"#));
    assert!(saved.contains(r#"{"id":14,"from":13,"to":5}"#));
    // The new piece follows the start piece in the wall line, under the same overhang.
    assert!(saved.contains(concat!(
        r#"{"edge":7,"overhang":0.3},{"edge":8,"overhang":0.5},"#,
        r#"{"edge":14,"overhang":0.5},{"edge":9,"overhang":0.3}"#
    )));
    assert!(saved.contains(r#"{"id":11,"pitch":45.0,"baseEdge":8}"#));
    assert!(!saved.contains(r#""recipe""#));
    reloads(&engine);
}

#[test]
fn an_inserted_point_changes_no_face() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let answer = apply(&mut engine, 8, 4.0).unwrap();

    // The wall under the split edge is drawn again in its two pieces, and the face over it
    // with one corner more; no pitch, area or height is another.
    assert_eq!(
        answer.changed.meshes.keys().copied().collect::<Vec<_>>(),
        [8, 11, 14].map(Id)
    );
    assert_eq!(
        answer.changed.derived,
        [
            (
                Id(8),
                Derived::Edge {
                    from: Id(4),
                    to: Id(13),
                    length: 4.0
                }
            ),
            (Id(13), Derived::Point { x: 4.0, z: 8.0 }),
            (
                Id(14),
                Derived::Edge {
                    from: Id(13),
                    to: Id(5),
                    length: 6.0
                }
            )
        ]
        .into()
    );
}

#[test]
fn a_point_inserted_into_an_eave_beside_a_valley_leaves_the_valley() {
    let mut engine = Engine::default();

    engine.load(&house()).unwrap();

    // The eave south of the yard, 3 m before its inner corner.
    let answer = apply(&mut engine, 11, 3.0).unwrap();

    // Faces are drawn again, cut otherwise into triangles: each covers what it did, and the
    // two at the yard still meet in the valley from its corner up to the ridges.
    let reading = engine.read(&[Id(14)]).unwrap();
    let root = std::f64::consts::SQRT_2;

    assert_eq!(answer.created, [19, 20].map(Id));
    close(face(&reading, 15).1, 31.5 * root);
    close(face(&reading, 16).1, 31.5 * root);
    close(face(&reading, 17).1, 22.5 * root);
    close(face(&reading, 18).1, 22.5 * root);
    close(heights(&reading, 14).1, 6.0);
    assert!(sorted(&reading.meshes[&Id(17)]).contains(&[3000, 6000, 9000]));
}

#[test]
fn a_point_inserted_off_its_edge_or_into_no_edge_is_refused() {
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let before = engine.save().unwrap();
    let refused = |code, ids: &[u64]| {
        Err(Refusal {
            code,
            ids: ids.iter().copied().map(Id).collect(),
        })
    };

    assert_eq!(apply(&mut engine, 99, 1.0), refused(Code::UnknownId, &[99]));
    assert_eq!(apply(&mut engine, 4, 1.0), refused(Code::WrongKind, &[4]));

    for offset in [0.0, -1.0, 10.0, 11.0, f64::NAN] {
        assert_eq!(
            apply(&mut engine, 8, offset),
            refused(Code::InvalidNumber, &[])
        );
    }

    assert_eq!(engine.save().unwrap(), before);
}

#[test]
fn a_point_inserted_into_an_edge_of_a_turned_roof_changes_no_area() {
    for (turn, offset) in [
        (30.0, 1.0),
        (30.0, 2.5),
        (17.0, 3.3),
        (17.0, 7.1),
        (211.3, 0.7),
    ] {
        let mut engine = Engine::default();
        let roof = crate::PlaceRoof {
            turn,
            ..super::roof(ReadyRoof::Satteldach)
        };

        engine.apply(&Operation::PlaceRoof(roof)).unwrap();

        let before = engine.read(&[Id(2)]).unwrap();

        // The south eave and the west gable.
        apply(&mut engine, 8, offset).unwrap();
        apply(&mut engine, 7, offset).unwrap();

        let after = engine.read(&[Id(2)]).unwrap();

        for id in [11, 12] {
            close(face(&after, id).1, face(&before, id).1);
        }

        close(heights(&after, 2).1, heights(&before, 2).1);
    }
}

#[test]
fn pieces_of_a_turned_eave_that_overhang_unlike_leave_the_outline_at_the_house() {
    for (turn, offset) in [
        (30.0, 1.0),
        (30.0, 2.5),
        (17.0, 3.3),
        (17.0, 7.1),
        (211.3, 0.7),
    ] {
        let mut engine = Engine::default();
        let roof = crate::PlaceRoof {
            turn,
            ..super::roof(ReadyRoof::Satteldach)
        };

        engine.apply(&Operation::PlaceRoof(roof)).unwrap();

        // The south eave's new piece reaches further out than its start piece.
        let piece = apply(&mut engine, 8, offset).unwrap().created[1];

        engine
            .apply(&Operation::SetOverhang(crate::SetOverhang {
                edge: piece,
                overhang: 0.8,
            }))
            .unwrap();

        // The pieces are a rounding off one line: where their outer lines would meet is nowhere
        // near, and the corner between them squares out instead.
        let reading = engine.read(&[Id(1)]).unwrap();
        let far = reading.meshes.values().flat_map(|mesh| &mesh.positions);

        assert!(far.into_iter().all(|at| at.abs() < 20.0), "{turn} {offset}");
    }
}
