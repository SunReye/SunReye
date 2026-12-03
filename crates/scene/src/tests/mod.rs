//! Through the engine's interface only: answers, refusals, saved documents and readings.

mod ac_circuits;
mod against;
mod alone;
mod arms;
mod auto_string;
mod bake_key;
mod balconies;
mod balcony_look;
mod benchmark;
mod car_places;
mod checks;
mod clear_instant;
mod collide;
mod delete;
mod delete_point;
mod devices;
mod document;
mod drag;
mod draw_line;
mod draw_rectangle;
mod duplicate;
mod eave_height;
mod edit_shape;
mod elements;
mod equipment;
mod equipment_kinds;
mod existing_pv;
mod face_notes;
mod fences;
mod field_resize;
mod fill_face;
mod fixed_face;
mod flow_lines;
mod free_lines;
mod grid;
mod ground_equipment;
mod ground_free;
mod ground_racks;
mod ground_surfaces;
mod half_hours;
mod held;
mod import_building;
mod insert_point;
mod irradiance_maps;
mod items;
mod kept;
mod kept_layers;
mod kept_results;
mod landing;
mod lay_row;
mod micro_inverters;
mod module_fields;
mod module_moves;
mod module_places;
mod module_results;
mod module_set;
mod module_turns;
mod module_types;
mod r#move;
mod move_point;
mod nearby;
mod night_light;
mod obstacle_edits;
mod obstacles;
mod open_part;
mod opening_edits;
mod opening_look;
mod opening_open_part;
mod openings;
mod optimizers;
mod pick;
mod pitched_roofs;
mod place_dormer;
mod place_roof;
mod plant;
mod profile_plant;
mod profile_year;
mod pv_proof;
mod rack_life;
mod rack_shading;
mod racked_wiring;
mod racks;
mod railing_fields;
mod read;
mod ready_roofs;
mod rectangle;
mod reshape;
mod resize;
mod roof_chimney_edits;
mod roof_chimney_place;
mod roof_chimneys;
mod roof_from_lines;
mod roof_item_overlaps;
mod roof_window_edits;
mod roof_windows;
mod rotate;
mod set;
mod set_overhang;
mod set_pitch;
mod setback;
mod shading;
mod shading_rules;
mod silhouette;
mod specials;
mod standing;
mod strings;
mod template_openings;
mod templates;
mod trace_parts;
mod traced_dormers;
mod traced_valley;
mod undo;
mod valley;
mod wire;
mod wire_fit;
mod wiring;
mod year_parts;
mod year_run;

/// A plan position: x and z.
type Flat = [f64; 2];

use crate::{Answer, Derived, Engine, Id, Mesh, Operation, PlaceRoof, Reading, ReadyRoof};

/// A ready roof 10 m along x and 8 m along z from the origin, eaves at 3 m, top at 7 m.
fn roof(roof: ReadyRoof) -> PlaceRoof {
    PlaceRoof {
        roof,
        corner: [0.0, 0.0],
        width: 10.0,
        depth: 8.0,
        eave_height: 3.0,
        top: 7.0,
        pitch: None,
        turn: 0.0,
        turned_ridge: false,
        against: None,
    }
}

/// An engine with `roof` placed: building 1, part 2, its north-west, south-west, south-east
/// and north-east points 3 to 6, its west, south, east and north edges 7 to 10, faces from 11.
fn placed(placing: ReadyRoof) -> (Engine, Answer) {
    let mut engine = Engine::default();
    let answer = engine.apply(&Operation::PlaceRoof(roof(placing))).unwrap();

    (engine, answer)
}

/// A mesh's corners in millimetres, in order.
fn corners(mesh: &Mesh) -> Vec<[i64; 3]> {
    #[expect(clippy::cast_possible_truncation, reason = "millimetres of a house")]
    let millimetres = |at: f32| (f64::from(at) * 1000.0).round() as i64;

    mesh.positions
        .chunks(3)
        .map(|at| [millimetres(at[0]), millimetres(at[1]), millimetres(at[2])])
        .collect()
}

/// A mesh's corners in millimetres, sorted.
fn sorted(mesh: &Mesh) -> Vec<[i64; 3]> {
    let mut corners = corners(mesh);

    corners.sort_unstable();

    corners
}

fn close(value: f64, to: f64) {
    assert!((value - to).abs() < 1e-9, "{value} is not {to}");
}

fn face(reading: &Reading, id: u64) -> (f64, f64) {
    match reading.derived[&Id(id)] {
        Derived::Face { pitch, area, .. } => (pitch, area),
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
        | Derived::Point { .. } => panic!("{id} is no face"),
    }
}

fn heights(reading: &Reading, id: u64) -> (f64, f64) {
    match reading.derived[&Id(id)] {
        Derived::Part {
            eave_height,
            ridge_height,
            ..
        } => (eave_height, ridge_height),
        Derived::Face { .. }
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
        | Derived::Point { .. } => panic!("{id} is no part"),
    }
}

/// The saved document is one the engine loads again, and saves the same.
fn reloads(engine: &Engine) {
    let mut loaded = Engine::default();

    loaded.load(&engine.save().unwrap()).unwrap();
    assert_eq!(loaded.save().unwrap(), engine.save().unwrap());
}
