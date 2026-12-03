//! The benchmark's house and scenarios (`benches/operations`): no test runs the benchmark or
//! reads a clock, so these keep what it runs true.

#[path = "../../benches/operations/scenarios.rs"]
mod scenarios;

use scenarios::{
    AIM, AROUND, FREE_FACE, HOUSE, MISS, NEXT, STEPS, checked, compiled, drags, name, planted,
    scenarios,
};

use crate::{Engine, Id, Kind, Operation, Reading, Standing};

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

    // Its devices, its equipment objects and the grid object, and the flat annex's 26 (#993).
    assert_eq!(loaded.created.len(), 84 + 11 + 4 + 1 + 26);
    // The house, the garage and the annex.
    assert_eq!(count(Kind::Building), 3);
    // The house's part, the garage's, the annex's, and the four dormers on the house's roof.
    assert_eq!(count(Kind::Part), 7);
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
fn the_benchmarks_south_face_is_filled_and_wired_into_two_strings() {
    let engine = house();
    let read =
        |id| serde_json::to_value(&engine.read(&[Id(id)]).unwrap().derived[&Id(id)]).unwrap();
    let count = |kind| {
        engine
            .elements()
            .iter()
            .filter(|element| element.kind == kind)
            .count()
    };

    assert_eq!(count(Kind::ModuleType), 1);
    // Beside the annex's: its railing's field, its rack field's modules and its string.
    assert_eq!(count(Kind::ModuleField), 3);
    assert_eq!(count(Kind::Module), 7 + 2 + 8);
    assert_eq!(count(Kind::PvString), 3);
    assert_eq!(read(89)["carrier"]["face"], 28);
    assert_eq!(read(95)["modules"], serde_json::json!([90, 91, 92]));
    assert_eq!(read(96)["modules"], serde_json::json!([93, 94]));
    // The first id the house leaves free is what the scenarios name their first new element.
    assert_eq!(NEXT, 138);
    assert!(engine.elements().iter().all(|element| element.id.0 < NEXT));
}

#[test]
fn the_benchmarks_annex_carries_a_rack_field_wired_into_a_string_and_a_railing_row() {
    let engine = house();
    let read =
        |id| serde_json::to_value(&engine.read(&[Id(id)]).unwrap().derived[&Id(id)]).unwrap();
    let rack = read(123);

    // A rack field of the usual recipe on the annex's level face, wired whole into one string.
    assert_eq!(rack["kind"], "rackField");
    assert_eq!(rack["face"], 122);
    assert_eq!(rack["needsNewPlace"], false);
    assert_eq!(
        rack["modules"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|row| row.as_array().unwrap())
            .count(),
        8
    );
    assert_eq!(
        read(132)["modules"],
        serde_json::json!([124, 125, 126, 127, 128, 129, 130, 131])
    );
    assert_eq!(read(132)["device"], 1);
    // One balcony's front railing filled with a row, the other's left for the benchmark to fill.
    assert_eq!(read(134)["carrier"]["balcony"], 133);
    assert_eq!(read(134)["carrier"]["side"], "front");
    let laid: Vec<u64> = engine
        .elements()
        .iter()
        .filter(|element| element.field == Some(Id(134)))
        .map(|element| element.id.0)
        .collect();

    assert_eq!(laid, [135, 136]);
    assert!(
        engine
            .elements()
            .iter()
            .all(|element| element.field != Some(Id(137)))
    );
}

#[test]
fn the_benchmarks_railing_fill_lays_a_row_along_the_empty_balconys_front() {
    let mut engine = house();
    let before = engine.save().unwrap();
    let answer = engine.apply(&scenarios::railing().unwrap()).unwrap();

    // A field and the modules along 3 m of railing.
    assert_eq!(answer.created.len(), 3);
    assert_ne!(engine.save().unwrap(), before);
}

#[test]
fn the_benchmarks_first_string_carries_optimizers_and_its_west_face_micro_inverters_on_one_circuit()
{
    let engine = house();
    let read =
        |id| serde_json::to_value(&engine.read(&[Id(id)]).unwrap().derived[&Id(id)]).unwrap();
    let count = |kind| {
        engine
            .elements()
            .iter()
            .filter(|element| element.kind == kind)
            .count()
    };

    assert_eq!(count(Kind::Optimizer), 3);
    assert_eq!(count(Kind::MicroInverter), 2);
    assert_eq!(count(Kind::AcCircuit), 1);
    assert_eq!(read(98)["modules"], serde_json::json!([90]));
    assert_eq!(read(100)["modules"], serde_json::json!([92]));
    assert_eq!(read(102)["carrier"]["face"], 27);
    assert_eq!(read(105)["modules"], serde_json::json!([103]));
    assert_eq!(read(105)["acCircuit"], 107);
    assert!(read(106).get("acCircuit").is_none());
    assert_eq!(read(107)["microInverters"], serde_json::json!([105]));
}

#[test]
fn the_benchmarks_check_plant_and_plan_each_answer_for_the_house() {
    let engine = house();
    let plant = planted(&engine);

    // The strings are on an inverter but on no input, and the second micro-inverter on no circuit.
    assert_eq!(checked(&engine), 4);
    assert_eq!(plant.modules.len(), 7 + 2 + 8);
    assert_eq!(plant.optimizers.len(), 3);
    assert_eq!(plant.micro_inverters.len(), 2);
    assert_eq!(plant.ac_circuits.len(), 1);
    assert_eq!(compiled(&plant), 4);
}

/// Every operation's row, in order: each operation's name, then wiring a circuit and hanging an
/// inverter.
const NAMES: [&str; 34] = [
    "add",
    "addAcCircuit",
    "addRoofItem",
    "addString",
    "addType",
    "addWallItem",
    "attach",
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
    "reshape",
    "resize",
    "roofFromLines",
    "rotate",
    "set",
    "setOverhang",
    "setPitch",
    "unwire",
    "wire",
    "wire: a circuit",
    "add: an inverter",
];

#[test]
fn the_benchmark_runs_every_operation_and_the_house_takes_each() {
    let mut names = Vec::new();

    for scenario in scenarios().unwrap() {
        let mut engine = house();

        for before in &scenario.before {
            engine.apply(before).unwrap();
        }

        let before = engine.save().unwrap();
        let answer = engine.apply(&scenario.operation);

        // Each one is taken and edits the scene: a refused or idle one would measure nothing. A
        // circuit's wiring is answered with nothing changed that a renderer draws.
        assert!(
            answer.is_ok() && engine.save().unwrap() != before,
            "{:?}: {answer:?}",
            scenario.operation
        );
        names.push(scenario.label);
    }

    assert_eq!(names, NAMES);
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
fn the_benchmarks_drags_are_sixty_previews_each_that_the_house_takes() {
    assert_eq!(STEPS, 60);

    let all = drags().unwrap();
    let names: Vec<_> = all.iter().map(|drag| drag.name).collect();

    assert_eq!(
        names,
        [
            "move the house",
            "lay a row",
            "move a module",
            "resize a field",
            "move a battery"
        ]
    );

    for drag in all {
        let mut engine = house();
        let (begin, steps) = drag.steps.split_first().unwrap();

        assert_eq!(steps.len(), 60, "{}", drag.name);

        for before in &drag.before {
            engine.apply(before).unwrap();
        }

        let mut created = engine.begin(begin).unwrap().created.len();
        let mut deleted = 0;

        for (step, preview) in steps.iter().enumerate() {
            let answer = engine.preview(preview);

            assert!(answer.is_ok(), "{} step {step}: {answer:?}", drag.name);

            let answer = answer.unwrap();

            created += answer.created.len();
            deleted += answer.deleted.len();

            // The house, the module and the battery move at every step; a row and a field change
            // when they reach a place.
            if ["move the house", "move a module", "move a battery"].contains(&drag.name) {
                assert_ne!(
                    answer.changed,
                    Reading::default(),
                    "{} step {step}",
                    drag.name
                );
            }
        }

        engine.commit().unwrap();

        // The row lays the two modules the face holds across, and the field they join.
        if drag.name == "lay a row" {
            assert_eq!(created, 3);
        }

        // The field pulled in loses the four modules in its two right columns and the two
        // optimizers on them, and stays.
        if drag.name == "resize a field" {
            assert_eq!(deleted, 6);
        }
    }
}

#[test]
fn the_benchmarks_drags_lay_on_the_free_wing_face_and_move_its_lone_module() {
    let mut engine = house();
    let all = drags().unwrap();

    assert_eq!(FREE_FACE, 30);

    let slide = &all[2];

    engine.apply(&slide.before[0]).unwrap();

    let at = |engine: &Engine| {
        serde_json::to_value(&engine.read(&[Id(NEXT + 1)]).unwrap().derived[&Id(NEXT + 1)]).unwrap()
            ["at"]
            .clone()
    };
    let before = at(&engine);

    engine.begin(&slide.steps[0]).unwrap();
    engine.preview(&slide.steps[60]).unwrap();
    engine.commit().unwrap();

    assert_ne!(at(&engine), before);
}

#[test]
fn the_benchmarks_smallest_rectangle_is_the_one_around_the_house() {
    let rectangle = house().rectangle(&[Id(AROUND)]).unwrap();

    assert_eq!((rectangle.width, rectangle.depth), (12.0, 12.0));
}

#[test]
fn the_benchmarks_pick_strikes_the_houses_south_face() {
    let hit = house().pick(&AIM).unwrap().unwrap();

    assert_eq!((hit.id, hit.part), (Id(28), Id(26)));
    assert_eq!(house().pick(&MISS).unwrap(), None);
}

#[test]
fn the_benchmarks_house_has_a_flow_line_of_every_kind_none_through_a_building() {
    let engine = house();
    let lines: Vec<serde_json::Value> = engine
        .lines()
        .iter()
        .map(|line| serde_json::json!(line))
        .collect();
    let ends: Vec<_> = lines
        .iter()
        .map(|line| {
            (
                line["from"].as_u64().unwrap(),
                line["to"].as_u64().unwrap(),
                line["current"].as_str().unwrap(),
            )
        })
        .collect();
    let house = [
        [0.0, 0.0],
        [0.0, 12.0],
        [12.0, 12.0],
        [12.0, 7.0],
        [6.0, 7.0],
        [6.0, 0.0],
    ];
    let garage = [[0.0, 16.0], [0.0, 19.2], [6.0, 19.2], [6.0, 16.0]];

    assert_eq!(
        ends,
        [
            (95, 108, "dc"),
            (96, 108, "dc"),
            (108, 0, "ac"),
            (109, 108, "dc"),
            (110, 0, "ac"),
            (111, 0, "ac"),
            (132, 108, "dc"),
        ]
    );

    for line in &lines {
        assert!(!super::flow_lines::through(line, &house), "{line}");
        assert!(!super::flow_lines::through(line, &garage), "{line}");
    }
}

#[test]
fn a_line_from_a_dormers_wall_steps_out_of_the_house_before_it_runs_on_the_ground() {
    let mut engine = house();
    let add = serde_json::json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "inverter", "device": 5},
        "place": {"on": 33},
    });
    let made = engine
        .apply(&serde_json::from_value(add).unwrap())
        .unwrap()
        .created[0];

    let house = [
        [0.0, 0.0],
        [0.0, 12.0],
        [12.0, 12.0],
        [12.0, 7.0],
        [6.0, 7.0],
        [6.0, 0.0],
    ];
    let lines: Vec<serde_json::Value> = engine
        .lines()
        .iter()
        .filter(|line| line.from == made)
        .map(|line| serde_json::json!(line))
        .collect();

    assert_eq!(lines.len(), 1);
    assert!(
        !super::flow_lines::through(&lines[0], &house),
        "{}",
        lines[0]
    );

    // As a cable would, it comes down to the house's roof, runs down it and drops to the ground
    // past its eave, 0.5 m over the walls: never down through the roof.
    let points: Vec<[f64; 3]> = serde_json::from_value(lines[0]["points"].clone()).unwrap();
    let eaves = [
        [-0.5, -0.5],
        [-0.5, 12.5],
        [12.5, 12.5],
        [12.5, 6.5],
        [6.5, 6.5],
        [6.5, -0.5],
    ];
    let drops = points
        .windows(2)
        .filter(|pair| pair[0][1] > 0.03 && pair[1][1] < 0.03);

    for pair in drops {
        assert!(!within(&eaves, [pair[1][0], pair[1][2]]), "{points:?}");
    }
}

/// Whether `at` lies within `outline`, by the crossings of a ray east from it.
fn within(outline: &[[f64; 2]], at: [f64; 2]) -> bool {
    let sides = outline.iter().zip(outline.iter().cycle().skip(1));

    sides
        .filter(|&(&a, &b)| {
            (a[1] > at[1]) != (b[1] > at[1])
                && at[0] < a[0] + (at[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0])
        })
        .count()
        % 2
        == 1
}

#[test]
fn the_benchmarks_rack_fields_stand_at_their_sizes_and_each_drag_makes_a_column_more() {
    for racked in scenarios::racks().unwrap() {
        let [columns, rows] = racked.size.map(|count| usize::try_from(count).unwrap());
        let mut engine = house();

        for before in &racked.before {
            engine.apply(before).unwrap();
        }

        let added = engine.apply(&racked.add).unwrap();

        assert_eq!(added.created.len(), 1 + columns * rows, "{columns}×{rows}");

        let mut engine = house();

        for before in &racked.drag.before {
            engine.apply(before).unwrap();
        }

        let (begin, steps) = racked.drag.steps.split_first().unwrap();
        let mut created = engine.begin(begin).unwrap().created.len();

        assert_eq!(steps.len(), 60);

        for preview in steps {
            created += engine.preview(preview).unwrap().created.len();
        }

        engine.commit().unwrap();

        assert_eq!(created, rows, "{columns}×{rows}");
    }
}

#[test]
fn the_benchmarks_shaded_rack_field_holds_the_most_modules_each_in_a_string_that_carries_power() {
    let mut engine = house();
    let lying = planted(&engine).modules.len();

    for operation in scenarios::shaded().unwrap() {
        engine.apply(&operation).unwrap();
    }

    let plant = planted(&engine);
    let plan = sunreye_pv::Plan::compile(&plant);
    // The sun due south, 5° up: every row behind the front one stands in its shade. The
    // benchmark traces the whole sky; one sun of it shows here that its modules are traced.
    let shade = plan.beam_shade(sunreye_pv::Sun {
        zenith: 85.0,
        azimuth: 0.0,
    });
    let rows: Vec<&Vec<f64>> = shade.iter().filter(|row| !row.is_empty()).collect();

    assert_eq!(scenarios::SHADED, [32, 16]);
    assert_eq!(plant.modules.len(), lying + 512);
    // Sixteen rows of 32 modules of three substrings.
    assert_eq!(rows.len(), 16);
    assert!(rows.iter().all(|row| row.len() == 96), "{rows:?}");
    assert!(rows[0].iter().all(|&shaded| shaded == 0.0), "{:?}", rows[0]);
    assert!(
        rows[1..]
            .iter()
            .all(|row| row.iter().all(|&shaded| shaded > 0.0))
    );
}

#[test]
fn the_benchmarks_map_roofs_rise_in_samples_and_each_chimney_darkens_its_map() {
    // A June day of the benchmark's year: its maps are measured over the whole.
    let mut run = scenarios::map_run(8760);
    let june = 171 * 24..172 * 24;
    for column in [
        &mut run.weather.ghi,
        &mut run.weather.dni,
        &mut run.weather.dhi,
    ] {
        *column = column[june.clone()].to_vec();
    }
    run.weather.temperature = run.weather.temperature[june].to_vec();
    run.weather.start += 171 * 24 * 3600;
    let mut samples = Vec::new();

    assert_eq!(scenarios::map_run(8760).weather.ghi.len(), 8760);
    for width in scenarios::MAP_WIDTHS.into_iter().take(2) {
        let mut engine = Engine::default();

        for operation in scenarios::map_roof(width).unwrap() {
            engine.apply(&operation).unwrap();
        }

        let maps = engine.maps(&run).unwrap();
        // Its two faces, the south one with a chimney every 5 m.
        assert_eq!(maps.faces.len(), 2);
        let south = &maps.faces[0];
        let lit: Vec<f64> = south
            .values
            .iter()
            .copied()
            .filter(|v| !v.is_nan())
            .collect();
        let brightest = lit.iter().copied().fold(0.0, f64::max);
        let dark = lit.iter().filter(|&&value| value < 0.5 * brightest).count();

        assert_eq!(south.id, Id(11));
        assert!(
            dark >= usize::try_from(width / 5).unwrap(),
            "{width}: {dark}"
        );
        samples.push(
            maps.faces
                .iter()
                .map(|map| map.values.iter().filter(|v| !v.is_nan()).count())
                .sum::<usize>(),
        );
    }

    // Twice as wide, about twice the samples.
    assert!(samples[1] > samples[0] * 3 / 2, "{samples:?}");
}
