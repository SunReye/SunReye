//! Special constructions, each traced by lines alone and saved and loaded again (ADR 35):
//! T-shaped houses, roofs joined at different heights, an attached garage, a bay, a tower and
//! a terrace cut into a roof. The L-shaped house is `traced_valley`'s.

use super::draw_line::draw;
use super::roof_from_lines::edge;
use super::{close, corners, face, heights, placed, reloads, sorted};
use crate::{Derived, Engine, Id, Operation, Reading, ReadyRoof, RoofFromLines, Standing};

use super::Flat;
type Line = [Flat; 2];

/// One part made of drawn lines.
struct Traced<'a> {
    lines: &'a [Line],
    eaves: &'a [Line],
    steps: &'a [Line],
    /// The eave height and the top.
    heights: (f64, Option<f64>),
    standing: Standing,
}

impl Traced<'_> {
    /// Makes the part, without a warning, and gives its id.
    fn roofed(&self, engine: &mut Engine) -> u64 {
        let named = |lines: &[Line]| lines.iter().map(|&[a, b]| edge(engine, a, b)).collect();
        let roof = RoofFromLines {
            edges: named(self.lines),
            eaves: named(self.eaves),
            steps: named(self.steps),
            eave_height: self.heights.0,
            top: self.heights.1,
            standing: self.standing,
        };
        let answer = engine.apply(&Operation::RoofFromLines(roof)).unwrap();
        let part = |id: &&Id| matches!(answer.changed.derived.get(id), Some(Derived::Part { .. }));

        assert_eq!(answer.warnings, []);

        answer.created.iter().find(part).unwrap().0
    }
}

/// The lines between the places of a chain.
fn chain(places: &[Flat]) -> Vec<Line> {
    places.windows(2).map(|pair| [pair[0], pair[1]]).collect()
}

fn whole(engine: &Engine) -> Reading {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let buildings = saved["scene"]["buildings"].as_array().unwrap();

    // Every special construction is one building.
    assert_eq!(buildings.len(), 1, "{saved}");
    engine
        .read(&[Id(buildings[0]["id"].as_u64().unwrap())])
        .unwrap()
}

/// The faces of a reading, and each one's area seen from above.
fn level(reading: &Reading) -> Vec<(u64, f64)> {
    let faces = reading
        .derived
        .iter()
        .filter_map(|(id, value)| match value {
            Derived::Face { pitch, area, .. } => Some((id.0, area * pitch.to_radians().cos())),
            Derived::Part { .. }
            | Derived::Edge { .. }
            | Derived::WallItem { .. }
            | Derived::Opening { .. }
            | Derived::Balcony { .. }
            | Derived::Equipment { .. }
            | Derived::GroundEquipment { .. }
            | Derived::RoofItem { .. }
            | Derived::RoofChimney { .. }
            | Derived::RoofWindow { .. }
            | Derived::ExistingPv { .. }
            | Derived::Obstacle { .. }
            | Derived::GroundSurface { .. }
            | Derived::CarPlace { .. }
            | Derived::Fence { .. }
            | Derived::ModuleType { .. }
            | Derived::OptimizerType { .. }
            | Derived::Optimizer { .. }
            | Derived::MicroInverterType { .. }
            | Derived::MicroInverter { .. }
            | Derived::AcCircuit { .. }
            | Derived::PvString { .. }
            | Derived::ModuleField { .. }
            | Derived::RackField { .. }
            | Derived::Module { .. }
            | Derived::Point { .. } => None,
        });

    faces.collect()
}

/// The wall-line edges of the part `part`.
fn walls(engine: &Engine, part: u64) -> Vec<Id> {
    let saved: serde_json::Value = serde_json::from_str(&engine.save().unwrap()).unwrap();
    let parts = saved["scene"]["buildings"][0]["parts"].as_array().unwrap();
    let part = parts.iter().find(|held| held["id"] == part).unwrap();
    let sides = part["wallLine"].as_array().unwrap().iter();

    sides
        .map(|side| Id(side["edge"].as_u64().unwrap()))
        .collect()
}

/// No wall of `part` ends under `eave`, in millimetres above the ground: its roof lies
/// nowhere under its eaves.
fn never_under(engine: &Engine, part: u64, eave: i64) {
    let reading = whole(engine);

    for edge in walls(engine, part) {
        let wall = corners(&reading.meshes[&edge]);
        let top = wall.iter().map(|corner| corner[1]).max().unwrap();
        let low = wall
            .iter()
            .filter(|corner| corner[1] > 0 && corner[1] < eave);

        assert!(top >= eave && low.count() == 0, "{edge:?}: {wall:?}");
    }
}

/// A T-shaped house traced as one part, and that part.
fn t_shaped() -> (Engine, u64) {
    // Walls: a bar 12 m by 6 m and a stem 4 m wide 6 m south of its middle. Eaves reach 0.5 m,
    // the three gables' verges 0.3 m.
    let outline = [
        [-0.3, -0.5],
        [-0.3, 6.5],
        [3.5, 6.5],
        [3.5, 12.3],
        [8.5, 12.3],
        [8.5, 6.5],
        [12.3, 6.5],
        [12.3, -0.5],
        [-0.3, -0.5],
    ];
    let meet = [6.0, 4.0];
    let inside = [
        chain(&[[-0.3, 3.0], [12.3, 3.0]]),
        chain(&[[6.0, 12.3], meet]),
        chain(&[[3.5, 6.5], meet, [8.5, 6.5]]),
    ];
    let mut engine = Engine::default();

    draw(&mut engine, &outline).unwrap();

    for line in inside.iter().flatten() {
        draw(&mut engine, line).unwrap();
    }

    // The ridges split the gables' lines, and the stem's ridge the bar's.
    let lines: Vec<Line> = super::draw_line::drawn(&engine)
        .pop()
        .map(|drawing| {
            let at = |id: u64| drawing.1.iter().find(|point| point.0 == id).unwrap();

            drawing
                .2
                .iter()
                .map(|line| [[at(line.1).1, at(line.1).2], [at(line.2).1, at(line.2).2]])
                .collect()
        })
        .unwrap();
    let part = Traced {
        lines: &lines,
        eaves: &[
            [[12.3, -0.5], [-0.3, -0.5]],
            [[-0.3, 6.5], [3.5, 6.5]],
            [[8.5, 6.5], [12.3, 6.5]],
            [[3.5, 6.5], [3.5, 12.3]],
            [[8.5, 12.3], [8.5, 6.5]],
        ],
        steps: &[],
        heights: (3.0, Some(6.0)),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);

    (engine, part)
}

#[test]
fn a_traced_t_shaped_house_is_a_bar_and_a_stem_meeting_in_valleys() {
    let (engine, part) = t_shaped();
    let reading = whole(&engine);
    let faces = level(&reading);

    assert_eq!(faces.len(), 4);

    for &(id, _) in &faces {
        close(face(&reading, id).0, 45.0);
    }

    // The bar's roof, 12.6 m by 7 m, and the stem's 5 m by 5.8 m beyond it.
    close(faces.iter().map(|face| face.1).sum::<f64>(), 88.2 + 29.0);
    assert_eq!(heights(&reading, part), (3.0, 6.0));
    never_under(&engine, part, 3000);
    reloads(&engine);
}

/// The pieces of the house's east line at x = 10, cut where the lines `beside` end on it.
fn east(beside: &[&[Flat]]) -> Vec<Line> {
    let mut ends: Vec<f64> = beside
        .iter()
        .flat_map(|chain| chain.iter())
        .filter(|place| place[0].to_bits() == 10.0_f64.to_bits())
        .map(|place| place[1])
        .chain([-0.5, 4.0, 8.5])
        .collect();

    ends.sort_by(f64::total_cmp);
    ends.dedup();
    ends.windows(2)
        .map(|pair| [[10.0, pair[0]], [10.0, pair[1]]])
        .collect()
}

/// A house traced with a second part against its east wall. The house: walls 10 m by 8 m,
/// eaves north and south at 5 m, a ridge along x at 8 m, a verge west; its east side is a
/// step. The other part's lines are `beside`, each ending on the house's east line at x = 10.
fn with_a_part_beside(beside: &[&[Flat]]) -> (Engine, u64) {
    let mut engine = Engine::default();

    draw(
        &mut engine,
        &[
            [-0.3, -0.5],
            [-0.3, 8.5],
            [10.0, 8.5],
            [10.0, -0.5],
            [-0.3, -0.5],
        ],
    )
    .unwrap();
    draw(&mut engine, &[[-0.3, 4.0], [10.0, 4.0]]).unwrap();

    for chain in beside {
        draw(&mut engine, chain).unwrap();
    }

    let east = east(beside);
    let lines = [
        chain(&[
            [10.0, -0.5],
            [-0.3, -0.5],
            [-0.3, 4.0],
            [-0.3, 8.5],
            [10.0, 8.5],
        ]),
        chain(&[[-0.3, 4.0], [10.0, 4.0]]),
        east.clone(),
    ]
    .concat();
    let house = Traced {
        lines: &lines,
        eaves: &[[[10.0, -0.5], [-0.3, -0.5]], [[-0.3, 8.5], [10.0, 8.5]]],
        steps: &east,
        heights: (5.0, Some(8.0)),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);

    (engine, house)
}

#[test]
fn a_lower_wing_traced_against_a_house_is_a_part_with_eaves_and_ridge_of_its_own() {
    // The wing: walls from x = 10 to 16 and z = 2 to 6, its ridge along x.
    let (mut engine, house) = with_a_part_beside(&[
        &[[10.0, 1.5], [16.3, 1.5], [16.3, 6.5], [10.0, 6.5]],
        &[[10.0, 4.0], [16.3, 4.0]],
    ]);
    let lines = [
        chain(&[
            [10.0, 1.5],
            [16.3, 1.5],
            [16.3, 4.0],
            [16.3, 6.5],
            [10.0, 6.5],
        ]),
        chain(&[[10.0, 6.5], [10.0, 4.0], [10.0, 1.5]]),
        chain(&[[10.0, 4.0], [16.3, 4.0]]),
    ]
    .concat();
    let wing = Traced {
        lines: &lines,
        eaves: &[[[10.0, 1.5], [16.3, 1.5]], [[16.3, 6.5], [10.0, 6.5]]],
        steps: &chain(&[[10.0, 6.5], [10.0, 4.0], [10.0, 1.5]]),
        heights: (3.0, Some(4.5)),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);
    let reading = whole(&engine);

    assert_eq!(heights(&reading, house), (5.0, 8.0));
    assert_eq!(heights(&reading, wing), (3.0, 4.5));
    never_under(&engine, house, 5000);
    never_under(&engine, wing, 3000);
    // The wing's roof ends on the house's wall: 6 m by 5 m seen from above.
    let wing_faces = level(&engine.read(&[Id(wing)]).unwrap());

    close(wing_faces.iter().map(|face| face.1).sum::<f64>(), 6.3 * 5.0);
    reloads(&engine);
}

#[test]
fn a_garage_traced_against_a_house_is_a_part_under_a_level_roof() {
    // Walls from x = 10 to 13 and z = 4 to 8, 2.5 m high.
    let (mut engine, house) =
        with_a_part_beside(&[&[[10.0, 3.7], [13.3, 3.7], [13.3, 8.3], [10.0, 8.3]]]);
    let garage = Traced {
        lines: &chain(&[
            [10.0, 3.7],
            [13.3, 3.7],
            [13.3, 8.3],
            [10.0, 8.3],
            [10.0, 4.0],
            [10.0, 3.7],
        ]),
        eaves: &[],
        steps: &chain(&[[10.0, 8.3], [10.0, 4.0], [10.0, 3.7]]),
        heights: (2.5, None),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);
    let reading = whole(&engine);

    assert_eq!(heights(&reading, house), (5.0, 8.0));
    assert_eq!(heights(&reading, garage), (2.5, 2.5));
    close(level(&engine.read(&[Id(garage)]).unwrap())[0].1, 3.3 * 4.6);
    reloads(&engine);
}

#[test]
fn a_bay_traced_at_a_fixed_height_has_its_walls_from_there_up() {
    // An oriel on the east wall: walls from x = 10 to 11 and z = 5 to 7, from 2.5 m up for 2 m.
    let (mut engine, _) =
        with_a_part_beside(&[&[[10.0, 4.7], [11.3, 4.7], [11.3, 7.3], [10.0, 7.3]]]);
    let bay = Traced {
        lines: &chain(&[
            [10.0, 4.7],
            [11.3, 4.7],
            [11.3, 7.3],
            [10.0, 7.3],
            [10.0, 4.7],
        ]),
        eaves: &[],
        steps: &[[[10.0, 7.3], [10.0, 4.7]]],
        heights: (2.0, None),
        standing: Standing::Height(2.5),
    }
    .roofed(&mut engine);
    let reading = whole(&engine);

    assert_eq!(heights(&reading, bay), (2.0, 2.0));

    for edge in walls(&engine, bay) {
        let wall = corners(&reading.meshes[&edge]);

        assert!(
            wall.iter().all(|corner| [2500, 4500].contains(&corner[1])),
            "{wall:?}"
        );
    }

    assert!(
        engine
            .save()
            .unwrap()
            .contains(r#""standing":{"height":2.5}"#)
    );
    reloads(&engine);
}

#[test]
fn a_tower_traced_on_a_face_stands_through_it_under_its_own_roof() {
    // On the south face of a Satteldach, which rises 1 m per metre north from 3 m at z = 8:
    // walls 2 m square about (5, 5.5), 3 m high at the front, under a Zeltdach 1.5 m higher.
    let (mut engine, _) = placed(ReadyRoof::Satteldach);
    let apex = [5.0, 5.5];
    let round = [[3.5, 4.0], [3.5, 7.0], [6.5, 7.0], [6.5, 4.0], [3.5, 4.0]];

    draw(&mut engine, &round).unwrap();
    draw(&mut engine, &[[3.5, 4.0], apex, [6.5, 7.0]]).unwrap();
    draw(&mut engine, &[[3.5, 7.0], apex, [6.5, 4.0]]).unwrap();

    let lines = [
        chain(&round),
        chain(&[[3.5, 4.0], apex, [6.5, 7.0]]),
        chain(&[[3.5, 7.0], apex, [6.5, 4.0]]),
    ]
    .concat();
    let tower = Traced {
        lines: &lines,
        eaves: &chain(&round),
        steps: &[],
        heights: (3.0, Some(4.5)),
        standing: Standing::Face(Id(11)),
    }
    .roofed(&mut engine);
    let reading = whole(&engine);

    assert_eq!(heights(&reading, tower), (3.0, 4.5));
    // The face lies 4.5 m up under the front at z = 6.5 and 6.5 m up under the back: the
    // walls end at one eave, 7.5 m up.
    for edge in walls(&engine, tower) {
        let wall = sorted(&reading.meshes[&edge]);

        assert_eq!(
            wall.iter().map(|corner| corner[1]).max(),
            Some(7500),
            "{wall:?}"
        );
        assert!(
            wall.iter()
                .all(|corner| corner[1] == 7500 || corner[1] == 3000 + 8000 - corner[2])
        );
    }

    // The face under it loses the tower's walls' 2 m by 2 m.
    let Derived::Face {
        area, module_area, ..
    } = reading.derived[&Id(11)]
    else {
        panic!("11 is no face");
    };

    close(area - module_area, 4.0 * std::f64::consts::SQRT_2);
    reloads(&engine);
}

/// A house with a terrace cut into its roof, the house's part and the terrace's.
pub(super) fn terraced() -> (Engine, u64, u64) {
    // A Satteldach over walls 10 m by 8 m, eaves at 3 m, ridge at 7 m. Its south side is cut
    // in from x = 4 to 6, back to z = 6, where the roof lies 5 m up: the terrace's floor is
    // level at 3 m.
    let mut engine = Engine::default();
    let cut = [
        [4.0, 8.5],
        [4.0, 8.0],
        [4.0, 6.0],
        [6.0, 6.0],
        [6.0, 8.0],
        [6.0, 8.5],
    ];
    let outline = [
        vec![[-0.3, -0.5], [-0.3, 4.0], [-0.3, 8.5]],
        cut.to_vec(),
        vec![[10.3, 8.5], [10.3, 4.0], [10.3, -0.5], [-0.3, -0.5]],
    ]
    .concat();

    draw(&mut engine, &outline).unwrap();
    draw(&mut engine, &[[-0.3, 4.0], [10.3, 4.0]]).unwrap();
    draw(&mut engine, &[[4.0, 8.0], [6.0, 8.0]]).unwrap();

    let house = Traced {
        lines: &[chain(&outline), chain(&[[-0.3, 4.0], [10.3, 4.0]])].concat(),
        eaves: &[
            [[10.3, -0.5], [-0.3, -0.5]],
            [[-0.3, 8.5], [4.0, 8.5]],
            [[6.0, 8.5], [10.3, 8.5]],
        ],
        steps: &chain(&cut),
        heights: (3.0, Some(7.0)),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);
    let floor = [[4.0, 8.0], [4.0, 6.0], [6.0, 6.0], [6.0, 8.0], [4.0, 8.0]];
    let terrace = Traced {
        lines: &chain(&floor),
        eaves: &[],
        steps: &chain(&floor),
        heights: (3.0, None),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);

    (engine, house, terrace)
}

#[test]
fn a_terrace_traced_into_a_roof_is_a_level_part_in_a_cut_of_the_wall_line() {
    let (engine, house, terrace) = terraced();
    let reading = whole(&engine);

    assert_eq!(heights(&reading, house), (3.0, 7.0));
    assert_eq!(heights(&reading, terrace), (3.0, 3.0));
    never_under(&engine, house, 3000);

    // The roof is cut out over the terrace: its south face is 10.6 m by 4.5 m less the cut's
    // 2 m by 2.5 m, seen from above; the terrace's floor 2 m by 2 m.
    let house_faces = level(&engine.read(&[Id(house)]).unwrap());
    let floor_faces = level(&engine.read(&[Id(terrace)]).unwrap());

    close(
        house_faces.iter().map(|face| face.1).sum::<f64>(),
        95.4 - 5.0,
    );
    close(floor_faces[0].1, 4.0);
    // Behind the terrace the house's wall closes up to its roof, 5 m up.
    let back = edge(&engine, [4.0, 6.0], [6.0, 6.0]);
    let tops: Vec<i64> = walls(&engine, house)
        .iter()
        .filter(|&&edge| edge == back)
        .flat_map(|edge| corners(&reading.meshes[edge]))
        .map(|corner| corner[1])
        .collect();

    assert_eq!(tops.iter().max(), Some(&5000), "{tops:?}");
    reloads(&engine);
}

#[test]
fn a_traced_l_shaped_house_loads_back_to_the_same_document() {
    reloads(&super::traced_valley::house().0);
}

#[test]
fn an_open_wing_against_a_house_stands_on_posts_at_its_free_corners_alone() {
    // The terrace roof's case (ADR 35, *Open parts*): the wing of the lower-wing test, opened.
    let (mut engine, house) = with_a_part_beside(&[
        &[[10.0, 1.5], [16.3, 1.5], [16.3, 6.5], [10.0, 6.5]],
        &[[10.0, 4.0], [16.3, 4.0]],
    ]);
    let lines = [
        chain(&[
            [10.0, 1.5],
            [16.3, 1.5],
            [16.3, 4.0],
            [16.3, 6.5],
            [10.0, 6.5],
        ]),
        chain(&[[10.0, 6.5], [10.0, 4.0], [10.0, 1.5]]),
        chain(&[[10.0, 4.0], [16.3, 4.0]]),
    ]
    .concat();
    let wing = Traced {
        lines: &lines,
        eaves: &[[[10.0, 1.5], [16.3, 1.5]], [[16.3, 6.5], [10.0, 6.5]]],
        steps: &chain(&[[10.0, 6.5], [10.0, 4.0], [10.0, 1.5]]),
        heights: (3.0, Some(4.5)),
        standing: Standing::Ground,
    }
    .roofed(&mut engine);
    let house_walls = walls(&engine, house);
    let answer = super::set::set(&mut engine, &[wing], "open", Some("true")).unwrap();
    let drawn: Vec<(Id, Vec<[i64; 3]>)> = answer
        .changed
        .meshes
        .iter()
        .filter(|(_, mesh)| !mesh.indices.is_empty())
        .map(|(id, mesh)| (*id, super::sorted(mesh)))
        .collect();

    // Two posts, at the wing's outer corners (16, 2) and (16, 6): none against the house, none
    // where the wing's ridge meets its gable wall.
    assert_eq!(drawn.len(), 2, "{drawn:?}");
    assert!(
        drawn
            .iter()
            .all(|(_, post)| post.iter().all(|at| (at[0] - 16000).abs() <= 60))
    );
    // The house's walls are as they were, its east wall down to the ground.
    assert!(
        house_walls
            .iter()
            .all(|wall| !answer.changed.meshes.contains_key(wall))
    );
    reloads(&engine);
}
