//! Irradiance maps (ADR 37, #997): each roof face's year of light on a square grid in its plane,
//! by the year's run's shading and sky model, keyed by the face's id.
//!
//! On the Satteldach of `year_run::house`, face 11 falls south at 45° from its ridge at z 4 to
//! its eave at z 8, and its overhang carries it on to z 8.5.

use serde_json::{Value, json};

use super::openings::apply;
use super::place_dormer::{dormer, on_a_satteldach};
use super::roof_chimneys::chimneyed;
use super::roof_windows::windowed;
use super::year_run::{BERLIN, clear, house, run, year};
use crate::maps::{CAP, SPACING};
use crate::{
    Code, Engine, FaceMap, Id, MapRun, Maps, ReadyDormer, ReadyRoof, Refusal, YearResults,
};

/// 00:00 UTC on 2026-01-01.
const NEW_YEAR: i64 = 1_767_225_600;
const HOUR: i64 = 3600;
/// 12:00 UTC on 2026-06-21.
const JUNE_NOON: i64 = 1_782_043_200;

/// A clear year sampled every seven hours, which walks each sample through the hours of the day.
fn clear_year() -> Value {
    clear(NEW_YEAR, 7 * HOUR, 1252)
}

/// The maps over Berlin under `weather` with what `given` adds.
fn maps_run(weather: Value, given: &Value) -> MapRun {
    let mut sent = json!({"latitude": BERLIN.latitude, "longitude": BERLIN.longitude});

    sent["weather"] = weather;
    for (name, value) in given.as_object().into_iter().flatten() {
        sent[name] = value.clone();
    }

    serde_json::from_value(sent).unwrap()
}

fn maps(engine: &Engine, weather: Value, given: &Value) -> Maps {
    engine.maps(&maps_run(weather, given)).unwrap()
}

/// The map of face `id`.
fn face(maps: &Maps, id: u64) -> &FaceMap {
    maps.faces.iter().find(|map| map.id == Id(id)).unwrap()
}

/// The face's samples that lie on it.
fn on_face(map: &FaceMap) -> Vec<f64> {
    map.values.iter().copied().filter(|v| !v.is_nan()).collect()
}

/// The light on the house's three modules' plane before the glass takes its share, in kWh/m²:
/// the chain's energy after its last loss before `incidence` over the modules' kWp.
fn irradiation(engine: &Engine, results: &YearResults) -> f64 {
    let steps = &results.chain.steps;
    let incidence = steps
        .iter()
        .position(|step| step.id == "incidence")
        .unwrap();
    let before = incidence
        .checked_sub(1)
        .and_then(|at| steps.get(at))
        .map_or(&results.chain.planes, |step| &step.after);
    let plant = engine.plant();
    let module = plant.modules[0].kind;
    #[expect(clippy::cast_precision_loss, reason = "three modules")]
    let modules = plant.modules.len() as f64;

    before.total / (modules * module.vmp * module.imp)
}

fn close(found: f64, expected: f64) {
    assert!(
        (found - expected).abs() <= 1e-9 * expected.abs(),
        "{found} against {expected}"
    );
}

#[test]
fn an_unshaded_faces_map_reads_the_years_run_irradiation_on_its_plane() {
    let mut engine = house();
    let results = year(&mut engine, &run(clear_year(), &json!({})));

    let found = maps(&engine, clear_year(), &json!({}));

    let south = on_face(face(&found, 11));
    // Some 10.6 m by 6.4 m up the slope at 0.5 m.
    assert!(south.len() > 200, "{}", south.len());
    let expected = irradiation(&engine, &results);
    // A 45° south roof in a clear year: well over 1,000 kWh/m².
    assert!(expected > 1000.0 && expected < 3000.0, "{expected}");
    for sample in south {
        close(sample, expected);
    }
}

/// The value of the sample whose middle lies nearest the plan position `[x, z]`.
fn at(map: &FaceMap, [x, z]: [f64; 2]) -> f64 {
    let middle = |column: u32, row: u32| {
        let (a, b) = (
            (f64::from(column) + 0.5) * map.spacing,
            (f64::from(row) + 0.5) * map.spacing,
        );
        [0, 2].map(|k| map.origin[k] + a * map.across[k] + b * map.up[k])
    };
    let samples = (0..map.rows).flat_map(|row| (0..map.columns).map(move |column| (column, row)));
    let nearest = samples
        .map(|(column, row)| {
            let [mx, mz] = middle(column, row);
            (
                (mx - x).hypot(mz - z),
                (row * map.columns + column) as usize,
            )
        })
        .min_by(|one, other| one.0.total_cmp(&other.0))
        .unwrap();
    map.values[nearest.1]
}

/// Each value's bits, so that empty samples compare equal.
fn bits(map: &FaceMap) -> Vec<u64> {
    map.values.iter().map(|value| value.to_bits()).collect()
}

/// A far horizon at `elevation` all round.
fn level_horizon(elevation: f64) -> Value {
    let pairs: Vec<[f64; 2]> = (-180..180)
        .map(|azimuth| [f64::from(azimuth), elevation])
        .collect();

    json!({ "horizon": pairs })
}

#[test]
fn a_faces_map_is_a_grid_in_its_plane_along_its_eave_at_half_a_metre_over_its_overhang() {
    let (engine, _) = super::placed(ReadyRoof::Satteldach);

    let found = maps(&engine, clear_year(), &json!({}));

    // Both faces of the Satteldach, under their ids.
    let ids: Vec<Id> = found.faces.iter().map(|map| map.id).collect();
    assert_eq!(ids, [Id(11), Id(12)]);
    let south = face(&found, 11);
    assert_eq!(south.spacing, 0.5);
    // Along the eave, level; up the 45° slope, north.
    let half = std::f64::consts::FRAC_1_SQRT_2;
    assert_eq!(south.across.map(f64::abs), [1.0, 0.0, 0.0]);
    for (found, expected) in south.up.iter().zip([0.0, half, -half]) {
        assert!((found - expected).abs() < 1e-12, "{:?}", south.up);
    }
    // 10.6 m from verge to verge; 4.5 m from the ridge to the eave's overhang seen from above,
    // √2 times that up the slope.
    assert_eq!((south.columns, south.rows), (22, 13));
    assert_eq!(south.values.len(), 22 * 13);
    // A corner of the grid lies on the eave's overhang, 2.5 m up.
    assert!((south.origin[1] - 2.5).abs() < 1e-9, "{:?}", south.origin);
    assert!((south.origin[2] - 8.5).abs() < 1e-9, "{:?}", south.origin);
    // The overhang past the south wall at z 8 has its samples.
    assert!(at(south, [5.0, 8.3]).is_finite());
}

#[test]
fn a_sample_outside_its_face_is_empty() {
    let (engine, _) = super::placed(ReadyRoof::Walmdach);

    let found = maps(&engine, clear_year(), &json!({}));

    // Four faces, each a hip's triangle or trapezoid in its grid's rectangle.
    assert_eq!(found.faces.len(), 4);
    for map in &found.faces {
        let empty = map.values.iter().filter(|value| value.is_nan()).count();
        assert!(empty > 0 && empty < map.values.len(), "{:?}", map.id);
        assert!(on_face(map).iter().all(|&value| value > 0.0));
    }
}

#[test]
fn a_horizon_takes_its_share_of_the_map_as_in_the_years_run() {
    let mut engine = house();
    let hill = level_horizon(12.0);
    let results = year(&mut engine, &run(clear_year(), &hill));

    let found = maps(&engine, clear_year(), &hill);
    let open = maps(&engine, clear_year(), &json!({}));

    let expected = irradiation(&engine, &results);
    let south = on_face(face(&found, 11));
    assert_ne!(south.len(), 0);
    for sample in south {
        close(sample, expected);
    }
    // A 12° horizon takes a low sun's beam and a band of sky.
    let unhidden = on_face(face(&open, 11))[0];
    assert!(expected < 0.97 * unhidden, "{expected} against {unhidden}");
}

#[test]
fn a_roof_chimney_leaves_its_dark_patch_to_its_north() {
    let engine = chimneyed();

    let found = maps(&engine, clear_year(), &json!({}));

    // The chimney stands about x 5, z 6; the sun stands south of it, up the face's slope.
    let south = face(&found, 11);
    let (behind, beside) = (at(south, [5.0, 5.3]), at(south, [2.0, 5.3]));
    assert!(behind < 0.9 * beside, "{behind} against {beside}");
    // Below it, toward the sun, nothing is lost.
    let (below, open) = (at(south, [5.0, 7.5]), at(south, [2.0, 7.5]));
    assert!(below > 0.99 * open, "{below} against {open}");
}

#[test]
fn a_dormer_leaves_its_dark_patch_beside_it() {
    let (engine, _) = on_a_satteldach(dormer(ReadyDormer::Schleppgaube, None));

    let found = maps(&engine, clear_year(), &json!({}));

    // The dormer stands from x 4 to 6, z 5 to 7: a cheek shades the face beside it.
    let south = face(&found, 11);
    let (beside, open) = (at(south, [3.5, 6.0]), at(south, [1.0, 6.0]));
    assert!(beside < 0.9 * open, "{beside} against {open}");
    // The dormer's own roof face has its map, keyed by its id.
    assert_ne!(on_face(face(&found, 22)).len(), 0);
}

#[test]
fn a_roof_window_leaves_no_patch() {
    let (engine, _) = super::placed(ReadyRoof::Satteldach);
    let glazed = windowed();

    let bare = maps(&engine, clear_year(), &json!({}));
    let found = maps(&glazed, clear_year(), &json!({}));

    assert_eq!(found.faces.len(), bare.faces.len());
    for (map, before) in found.faces.iter().zip(&bare.faces) {
        assert_eq!(bits(map), bits(before), "{:?}", map.id);
    }
}

#[test]
fn a_scene_past_the_sample_cap_is_coarsened_alike_never_refused() {
    let mut engine = Engine::default();
    let wide = json!({
        "op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 120, "depth": 100,
        "eaveHeight": 3, "top": 40
    });
    apply(&mut engine, &wide).unwrap();
    // A clear noon in June.
    let noon = clear(JUNE_NOON, HOUR, 1);

    let found = maps(&engine, noon, &json!({}));

    let spacing = found.faces[0].spacing;
    assert!(spacing > SPACING, "{spacing}");
    assert!(
        found
            .faces
            .iter()
            .all(|map| map.spacing.to_bits() == spacing.to_bits())
    );
    let samples: usize = found.faces.iter().map(|map| on_face(map).len()).sum();
    // Within the cap, and coarsened no further than it needs.
    assert!(samples <= CAP, "{samples}");
    assert!(samples * 10 > CAP * 9, "{samples}");
}

#[test]
fn weather_or_a_horizon_of_another_shape_is_refused() {
    let engine = house();
    let mut uneven = clear_year();
    uneven["dni"] = json!([1.0]);

    let refused = engine.maps(&maps_run(uneven, &json!({}))).unwrap_err();
    assert_eq!(refused, Refusal::of(Code::InvalidNumber));

    let short = json!({"horizon": [[-180.0, 3.0]]});
    let refused = engine.maps(&maps_run(clear_year(), &short)).unwrap_err();
    assert_eq!(refused, Refusal::of(Code::InvalidNumber));
}
