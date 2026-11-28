//! The benchmark's house and scenarios (`benches/operations`): no test runs the benchmark or
//! reads a clock, so these keep what it runs true.

#[path = "../../benches/operations/scenarios.rs"]
mod scenarios;

use scenarios::{AIM, AROUND, HOUSE, MISS, STEPS, drag, name, scenarios};

use crate::{Answer, Engine, Id, Operation};

fn house() -> Engine {
    let mut engine = Engine::default();

    engine.load(HOUSE).unwrap();

    engine
}

#[test]
fn the_benchmarks_house_is_the_largest_special_construction() {
    // The terrace cut into a roof: 34 elements, more than any other special construction.
    let (terraced, ..) = super::specials::terraced();
    let mut engine = Engine::default();
    let loaded = engine.load(HOUSE).unwrap();

    assert_eq!(engine.save().unwrap(), terraced.save().unwrap());
    assert_eq!(loaded.created.len(), 34);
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
            "addRoofItem",
            "addWallItem",
            "delete",
            "deletePoint",
            "drawLine",
            "drawRectangle",
            "duplicate",
            "importBuilding",
            "insertPoint",
            "move",
            "movePoint",
            "placeDormer",
            "placeRoof",
            "placeTemplate",
            "resize",
            "roofFromLines",
            "rotate",
            "setOverhang",
            "setPitch",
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

    assert_eq!((rectangle.width, rectangle.depth), (10.0, 8.0));
}

#[test]
fn the_benchmarks_pick_strikes_the_houses_south_face() {
    let hit = house().pick(&AIM).unwrap().unwrap();

    assert_eq!((hit.id, hit.part), (Id(29), Id(28)));
    assert_eq!(house().pick(&MISS).unwrap(), None);
}
