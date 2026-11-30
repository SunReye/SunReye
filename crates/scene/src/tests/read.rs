use super::draw_line::draw;
use super::draw_rectangle::rectangle;
use super::placed;
use crate::{Code, Derived, Engine, Id, LevelLine, ReadyRoof, Refusal};

fn drawn() -> Engine {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();

    engine
}

fn keys(engine: &Engine, id: u64) -> (Vec<u64>, Vec<u64>) {
    let reading = engine.read(&[Id(id)]).unwrap();

    (
        reading.meshes.keys().map(|id| id.0).collect(),
        reading.derived.keys().map(|id| id.0).collect(),
    )
}

#[test]
fn reading_a_building_or_its_part_reads_all_they_are_made_of() {
    let engine = drawn();
    let answer = Engine::default().apply(&rectangle()).unwrap();

    assert_eq!(engine.read(&[Id(1)]).unwrap(), answer.changed);
    assert_eq!(engine.read(&[Id(2)]).unwrap(), answer.changed);
}

#[test]
fn reading_a_face_an_edge_or_a_point_reads_that_alone() {
    let engine = drawn();

    assert_eq!(keys(&engine, 11), (vec![11], vec![11]));
    assert_eq!(keys(&engine, 9), (vec![9], vec![9]));
    assert_eq!(keys(&engine, 4), (vec![], vec![4]));
}

#[test]
fn a_point_reads_its_plan_position_and_an_edge_its_ends_and_length() {
    let engine = drawn();
    let reading = engine.read(&[Id(4), Id(9)]).unwrap();

    // The rectangle's north-west corner, and its south edge from the south-west corner east.
    assert_eq!(reading.derived[&Id(4)], Derived::Point { x: 0.0, z: -3.0 });
    assert_eq!(
        reading.derived[&Id(9)],
        Derived::Edge {
            from: Id(5),
            to: Id(6),
            length: 4.0
        }
    );
}

#[test]
fn a_face_reads_the_base_edge_or_the_level_line_it_rises_from() {
    let (engine, _) = placed(ReadyRoof::Mansarddach);
    let reading = engine.read(&[Id(11), Id(13)]).unwrap();
    let rises = |id: u64| match reading.derived[&Id(id)] {
        Derived::Face {
            base_edge,
            level_line,
            ..
        } => (base_edge, level_line),
        Derived::Part { .. }
        | Derived::Edge { .. }
        | Derived::Point { .. }
        | Derived::WallItem { .. }
        | Derived::Opening { .. }
        | Derived::Balcony { .. }
        | Derived::RoofItem { .. }
        | Derived::RoofChimney { .. }
        | Derived::RoofWindow { .. }
        | Derived::ExistingPv { .. }
        | Derived::Obstacle { .. }
        | Derived::GroundSurface { .. }
        | Derived::CarPlace { .. }
        | Derived::ModuleType { .. }
        | Derived::OptimizerType { .. }
        | Derived::Optimizer { .. }
        | Derived::MicroInverterType { .. }
        | Derived::MicroInverter { .. }
        | Derived::PvString { .. }
        | Derived::ModuleField { .. }
        | Derived::Module { .. }
        | Derived::Fence { .. } => panic!("{id} is no face"),
    };

    // The south face from the south eave; the face above it from the break, a sixth of the
    // depth in.
    assert_eq!(rises(11), (Some(Id(8)), None));
    assert_eq!(
        rises(13),
        (
            None,
            Some(LevelLine {
                face: Id(11),
                inset: 8.0 / 6.0
            })
        )
    );

    // A level face rises from neither.
    let flat = drawn().read(&[Id(11)]).unwrap();

    assert!(matches!(
        flat.derived[&Id(11)],
        Derived::Face {
            base_edge: None,
            level_line: None,
            ..
        }
    ));
}

#[test]
fn a_drawing_is_read_from_its_answers_alone() {
    let mut engine = Engine::default();
    let answer = draw(&mut engine, &[[0.0, 0.0], [3.0, 4.0]]).unwrap();

    // Points 1 and 2, the line 3 between them, in the building 4: no document is parsed.
    assert_eq!(
        answer.changed.derived.into_iter().collect::<Vec<_>>(),
        [
            (Id(1), Derived::Point { x: 0.0, z: 0.0 }),
            (Id(2), Derived::Point { x: 3.0, z: 4.0 }),
            (
                Id(3),
                Derived::Edge {
                    from: Id(1),
                    to: Id(2),
                    length: 5.0
                }
            ),
        ]
    );
    assert_eq!(
        engine.read(&[Id(4)]).unwrap().derived.len(),
        3,
        "a building reads its points and lines"
    );
}

#[test]
fn reading_several_ids_reads_each_once() {
    let reading = drawn().read(&[Id(11), Id(8), Id(11)]).unwrap();

    assert_eq!(
        reading.meshes.keys().copied().collect::<Vec<_>>(),
        [Id(8), Id(11)]
    );
}

#[test]
fn reading_an_unknown_id_is_refused_with_every_unknown_id() {
    assert_eq!(
        drawn().read(&[Id(11), Id(12), Id(0)]),
        Err(Refusal {
            code: Code::UnknownId,
            ids: vec![Id(12), Id(0)]
        })
    );
}
