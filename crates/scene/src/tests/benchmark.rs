//! The benchmark's house and scenarios (`benches/operations`): no test runs the benchmark or
//! reads a clock, so these keep what it runs true.

#[path = "../../benches/operations/scenarios.rs"]
mod scenarios;

use scenarios::{AIM, AROUND, HOUSE, MISS, STEPS, drag, name, scenarios};

use crate::{Answer, Engine, Id, Kind, Operation, Standing};

pub(super) fn house() -> Engine {
    let mut engine = Engine::default();

    engine.load(HOUSE).unwrap();

    engine
}

#[test]
fn the_benchmarks_house_is_an_l_house_under_a_hip_roof_with_four_dormers_and_a_garage() {
    let mut engine = Engine::default();
    let loaded = engine.load(HOUSE).unwrap();
    let elements = engine.elements();
    let count = |kind| {
        elements
            .iter()
            .filter(|element| element.kind == kind)
            .count()
    };
    let on_a_face = |element: &&crate::Element| {
        element.kind == Kind::Part && matches!(element.standing, Some(Standing::Face(_)))
    };

    assert_eq!(loaded.created.len(), 75);
    assert_eq!(count(Kind::Building), 2);
    // The house's part, the garage's, and the four dormers on the house's roof.
    assert_eq!(count(Kind::Part), 6);
    assert_eq!(elements.iter().filter(on_a_face).count(), 4);

    // The L's six walls under six roof faces: a hip at each outer corner, a valley at the inner.
    let house = Id(AROUND);
    let walls = elements
        .iter()
        .filter(|e| e.building == house && e.part == Some(Id(26)));

    assert_eq!(walls.clone().filter(|e| e.kind == Kind::Face).count(), 6);
    assert_eq!(walls.filter(|e| e.kind == Kind::Edge).count(), 6);
}

#[test]
fn the_benchmark_runs_every_operation_and_the_house_takes_each() {
    let mut names = Vec::new();

    for scenario in scenarios().unwrap() {
        let mut engine = house();

        for before in &scenario.before {
            engine.apply(before).unwrap();
        }

        let answer = engine.apply(&scenario.operation);

        // Each one is taken and edits the scene: a refused or idle one would measure nothing.
        assert!(
            answer
                .as_ref()
                .is_ok_and(|answer| *answer != Answer::default()),
            "{:?}: {answer:?}",
            scenario.operation
        );
        names.push(name(&scenario.operation));
    }

    assert_eq!(
        names,
        [
            "add",
            "addRoofItem",
            "addString",
            "addType",
            "addWallItem",
            "autoString",
            "delete",
            "deletePoint",
            "drawLine",
            "drawRectangle",
            "duplicate",
            "extendFence",
            "fillFace",
            "importBuilding",
            "insertPoint",
            "layRow",
            "move",
            "movePoint",
            "placeDormer",
            "placeRoof",
            "placeTemplate",
            "resize",
            "roofFromLines",
            "rotate",
            "set",
            "setOverhang",
            "setPitch",
            "unwire",
            "wire",
        ]
    );
}

#[test]
fn an_operations_name_in_the_benchmark_is_its_name_on_the_wire() {
    for scenario in scenarios().unwrap() {
        let wire = serde_json::json!({"op": name(&scenario.operation)});
        let refused = serde_json::from_value::<Operation>(wire).unwrap_err();

        // Its arguments are missing, never its name.
        assert!(
            refused.to_string().starts_with("missing field"),
            "{refused}"
        );
    }
}

#[test]
fn the_benchmarks_drag_is_sixty_previews_that_each_move_the_house() {
    let mut engine = house();

    assert_eq!(STEPS, 60);
    engine.begin(&drag(0).unwrap()).unwrap();

    for step in 1..=STEPS {
        let answer = engine.preview(&drag(step).unwrap()).unwrap();

        assert_ne!(answer.changed.meshes.len(), 0, "step {step}");
    }

    engine.commit().unwrap();
}

#[test]
fn the_benchmarks_smallest_rectangle_is_the_one_around_the_house() {
    let rectangle = house().rectangle(&[Id(AROUND)]).unwrap();

    assert_eq!((rectangle.width, rectangle.depth), (12.0, 12.0));
}

#[test]
fn the_benchmarks_pick_strikes_the_houses_north_face() {
    let hit = house().pick(&AIM).unwrap().unwrap();

    assert_eq!((hit.id, hit.part), (Id(28), Id(26)));
    assert_eq!(house().pick(&MISS).unwrap(), None);
}
