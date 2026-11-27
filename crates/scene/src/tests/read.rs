use super::draw_rectangle::rectangle;
use crate::{Code, Derived, Engine, Id, Refusal};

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
    assert_eq!(keys(&engine, 4), (vec![], vec![]));
    assert_eq!(
        engine.read(&[Id(9)]).unwrap().derived[&Id(9)],
        Derived::Edge { length: 4.0 }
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
