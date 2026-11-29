//! The meshes the engine keeps between calls (#932): each step re-meshes only the buildings it
//! changed, and what is kept is always what a fresh build of the scene would draw.

use super::draw_rectangle::{beside, rectangle};
use super::r#move::moved;
use super::pick::down;
use crate::kept::{self, built};
use crate::pick::tested;
use crate::{Engine, Reach, Standing};

/// Two 4 m by 3 m rectangles 10 m apart: building 1 (part 2) and building 12.
fn two() -> Engine {
    let mut engine = Engine::default();

    engine.apply(&rectangle()).unwrap();
    engine.apply(&beside(10.0)).unwrap();

    engine
}

/// The kept meshes are a fresh build's.
fn fresh(engine: &Engine) {
    assert_eq!(engine.kept(), engine.fresh());
}

/// How many buildings `call` meshed.
fn meshed(engine: &mut Engine, call: impl FnOnce(&mut Engine)) -> usize {
    let before = kept::meshed();

    call(engine);

    kept::meshed() - before
}

#[test]
fn the_kept_meshes_are_a_fresh_builds_after_every_step() {
    let mut engine = two();

    fresh(&engine);
    engine.apply(&moved(&[1], [0.0, 2.0])).unwrap();
    fresh(&engine);
    engine.begin(&moved(&[12], [0.0, 0.0])).unwrap();
    engine.preview(&moved(&[12], [1.0, 0.0])).unwrap();
    fresh(&engine);
    engine.commit().unwrap();
    fresh(&engine);
    engine.undo().unwrap();
    fresh(&engine);
    engine.redo().unwrap();
    fresh(&engine);
    engine.load(&two().save().unwrap()).unwrap();
    fresh(&engine);
}

#[test]
fn a_cancelled_drag_gives_back_the_meshes_it_began_from() {
    let mut engine = two();
    let before = engine.kept();

    engine.begin(&moved(&[12], [0.0, 0.0])).unwrap();
    engine.preview(&moved(&[12], [3.0, 1.0])).unwrap();
    engine.cancel().unwrap();

    assert_eq!(engine.kept(), before);
    fresh(&engine);
}

#[test]
fn a_step_re_meshes_only_the_buildings_it_changed() {
    let mut engine = two();

    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.apply(&moved(&[1], [0.0, 2.0])).unwrap();
        }),
        1
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.begin(&moved(&[12], [1.0, 0.0])).unwrap();
        }),
        1
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.preview(&moved(&[12], [2.0, 0.0])).unwrap();
        }),
        1
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.commit().unwrap();
        }),
        0
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.undo().unwrap();
        }),
        1
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.redo().unwrap();
        }),
        1
    );
    assert_eq!(
        meshed(&mut engine, |engine| {
            engine.begin(&moved(&[1], [1.0, 0.0])).unwrap();
            engine.cancel().unwrap();
        }),
        1
    );
}

#[test]
fn picking_and_snap_candidates_build_no_meshes() {
    let mut engine = two();
    let reach = Reach {
        place: [0.0, 0.0],
        level: Standing::Ground,
        radius: 1.0,
    };
    let asked = |engine: &Engine| {
        let before = built();

        engine.pick(&down(2.0, -1.5)).unwrap();
        engine.nearby(&reach).unwrap();

        built() - before
    };

    assert_eq!(asked(&engine), 0);

    engine.begin(&moved(&[1], [0.0, 1.0])).unwrap();

    assert_eq!(asked(&engine), 0);
}

#[test]
fn a_ray_that_passes_every_building_by_tests_no_triangle() {
    let engine = two();
    let before = tested();

    assert_eq!(engine.pick(&down(30.0, 30.0)).unwrap(), None);
    assert_eq!(tested() - before, 0);
}

#[test]
fn wiring_a_module_meshes_no_building_and_the_kept_values_are_still_a_fresh_builds() {
    let mut engine = super::wiring::laid();

    // A string of one module, then moved, a second one added, and one taken out.
    for call in [
        super::wiring::wire(&[15], &serde_json::json!(18)),
        super::wiring::wire(&[16, 17], &serde_json::json!("new")),
        super::wiring::wire(&[17], &serde_json::json!(18)),
        super::wiring::unwire(&[15]),
    ] {
        let meshed = meshed(&mut engine, |engine| {
            super::openings::apply(engine, &call).unwrap();
        });

        assert_eq!(meshed, 0, "{call}");
        fresh(&engine);
    }

    for _ in 0..4 {
        assert_eq!(
            meshed(&mut engine, |engine| {
                engine.undo().unwrap();
            }),
            0
        );
        fresh(&engine);
    }
}
