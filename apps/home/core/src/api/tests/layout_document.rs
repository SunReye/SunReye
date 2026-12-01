//! The layout route (ADR 30, #931): a change is the instant it applies from and the engine's
//! document, read by the native engine.

use axum::http::StatusCode;
use serde_json::{Value, json};
use sunreye_scene::Engine;

use super::layout::{send, string};
use super::{Core, get, json as body_of, with_cookie};

/// An engine on an empty document of the key the browser gave it (ADR 34).
fn keyed() -> Engine {
    let mut engine = Engine::default();
    engine
        .load(r#"{"version":1,"nextId":1,"key":"k","scene":{"buildings":[]}}"#)
        .unwrap();
    engine
}

/// A document as the browser's engine saves it: a building drawn from two corners, `width` wide.
fn drawn(width: f64) -> String {
    let mut engine = keyed();
    let rectangle = json!({
        "op": "drawRectangle", "corners": [[0.0, 0.0], [width, -3.0]], "eaveHeight": 3.0,
    });
    engine
        .apply(&serde_json::from_value(rectangle).unwrap())
        .unwrap();
    engine.save().unwrap()
}

impl Core {
    /// The answer to a layout change of `body`.
    async fn put(&self, set_cookie: &str, body: &Value) -> (StatusCode, Value) {
        let response = self
            .send(with_cookie(set_cookie, send("PUT", "/api/v1/layout", body)))
            .await;
        (response.status(), body_of(response).await)
    }

    /// The answer to a layout change of `document` from `applies_from`.
    async fn put_document(
        &self,
        set_cookie: &str,
        applies_from: &str,
        document: &str,
    ) -> (StatusCode, Value) {
        let body = json!({ "appliesFrom": applies_from, "document": document });
        self.put(set_cookie, &body).await
    }

    async fn layout(&self, set_cookie: &str) -> (StatusCode, Value) {
        let response = self
            .send(with_cookie(set_cookie, get("/api/v1/layout")))
            .await;
        (response.status(), body_of(response).await)
    }
}

const FIRST: &str = "2026-11-01T00:00:00Z";
const SECOND: &str = "2026-11-02T00:00:00Z";

#[tokio::test]
async fn the_engines_document_is_stored_and_returned_byte_for_byte() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = drawn(4.0);

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["document"], json!(document));
    assert_eq!(saved["strings"], json!([]));
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(document));
}

/// A document with a Satteldach and a row of two modules on its south face, as the browser's
/// engine saves it.
fn with_modules() -> String {
    let mut engine = keyed();
    let calls = [
        json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
            "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
        }}),
        json!({"op": "layRow", "face": 11, "start": [2, 6.5], "end": [3.5, 6.5], "orientation": "portrait"}),
    ];

    for call in calls {
        engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap();
    }

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_modules_and_their_type_is_stored_and_returned_byte_for_byte() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_modules();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""fields":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// A Flachdach with a rack field of the usual recipe on its level face (ADR 35 *Racks*, #987):
/// two rows of four modules tilted 15°.
fn with_a_rack_field() -> String {
    let mut engine = keyed();
    let calls = [
        json!({"op": "placeRoof", "roof": "flachdach", "corner": [0, 0], "width": 10, "depth": 8, "eaveHeight": 3, "top": 7}),
        json!({"op": "addType", "type": {
            "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
            "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
            "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
        }}),
        json!({"op": "add", "object": {"kind": "rackField"}, "place": {"part": 2, "face": 11, "centre": [5, 4]}}),
        // Back to back, its pairs 3.5 m apart, and its second module's place left out (#988).
        json!({"op": "set", "ids": [13], "property": "spacing", "value": 3.5}),
        json!({"op": "set", "ids": [13], "property": "backToBack", "value": true, "tilt": 15.0, "spacing": 3.5}),
        json!({"op": "delete", "ids": [15]}),
    ];

    for call in calls {
        engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap();
    }

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_a_rack_field_passes_the_core_and_loads_back_still_version_1() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_a_rack_field();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""kind":"rackField""#));
    assert!(
        document.contains(r#""backToBack":true,"modules":[[14,null,16],[22,23,24]]"#),
        "{document}"
    );

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// `with_modules`, its two modules under one optimizer serving two (ADR 34).
fn with_an_optimizer() -> String {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();
    let modules: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::Module)
        .map(|element| element.id)
        .collect();
    let typed = json!({"op": "addType", "type": {
        "kind": "optimizer", "maker": "Maker", "model": "P2", "modulesServed": 2,
        "maxInputVoltage": 125, "maxInputCurrent": 14.5, "maxInputPower": 900,
        "maxOutputVoltage": 80, "maxOutputCurrent": 15, "conversion": "buck",
        "inputs": "tracked", "efficiency": 98.8
    }});
    let kind = engine
        .apply(&serde_json::from_value(typed).unwrap())
        .unwrap()
        .created[0];
    let attach = json!({"op": "attach", "ids": modules, "type": kind});
    engine
        .apply(&serde_json::from_value(attach).unwrap())
        .unwrap();
    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_an_optimizer_passes_the_core_and_loads_back_still_version_1() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_an_optimizer();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""optimizers":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// `with_modules` with an equipment object of each kind in the first free place on a wall (ADR
/// 34): device 7 a hybrid's, an inverter and a battery; and device 10's inverter on the ground
/// (#981).
fn with_equipment() -> String {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();

    for (kind, device) in [
        ("inverter", 7),
        ("battery", 7),
        ("meter", 8),
        ("wallbox", 9),
    ] {
        let add = json!({
            "op": "add",
            "object": {"kind": "equipment", "equipment": kind, "device": device},
            "place": {"on": 1},
        });
        engine.apply(&serde_json::from_value(add).unwrap()).unwrap();
    }

    let grounded = json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "inverter", "device": 10},
        "place": {"ground": [-20.0, -20.0]},
    });
    engine
        .apply(&serde_json::from_value(grounded).unwrap())
        .unwrap();

    // The grid object, moved, is stored (#983).
    let moved = json!({"op": "move", "ids": [0], "offset": [-30.0, 0.0]});
    engine
        .apply(&serde_json::from_value(moved).unwrap())
        .unwrap();

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_one_equipment_object_of_each_kind_passes_the_core_and_loads_back_still_version_1()
 {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_equipment();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""equipment":"wallbox""#));
    assert!(document.contains(r#""middle":[-20.0,-20.0]"#), "{document}");
    assert!(document.contains(r#""equipment":"grid""#), "{document}");

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    // The core stores nothing else for it: the layout's rows are the modules' alone.
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// `with_modules`, its modules under micro-inverters serving one each, but the last, which is
/// wired into a string where `mixed` (ADR 34).
fn with_micro_inverters(mixed: bool) -> String {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();
    let mut modules: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::Module)
        .map(|element| element.id)
        .collect();
    let last = modules.pop().unwrap();
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 13.0
    });
    let typed = json!({"op": "addType", "type": {
        "kind": "microInverter", "maker": "Maker", "model": "M1", "modulesServed": 1,
        "inputs": [input], "tracking": "tracked", "acRating": 400, "efficiency": 96.5, "maxOnCircuit": 5
    }});
    let kind = engine
        .apply(&serde_json::from_value(typed).unwrap())
        .unwrap()
        .created[0];
    let attach = json!({"op": "attach", "ids": modules, "type": kind});
    engine
        .apply(&serde_json::from_value(attach).unwrap())
        .unwrap();

    if mixed {
        let wire = json!({"op": "wire", "ids": [last], "into": "new"});
        engine
            .apply(&serde_json::from_value(wire).unwrap())
            .unwrap();
    }

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_micro_inverters_and_no_string_passes_the_core_with_no_row_for_them() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(false);

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""microInverters":[{"#));
    assert!(!document.contains(r#""strings":["#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// The engine warns of micro-inverters on no circuit, but the layout's answer carries the cold
/// open-circuit voltage of its rows alone (ADR 34).
#[tokio::test]
async fn a_layout_answer_carries_no_micro_inverter_warning() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(false);
    let mut engine = Engine::default();
    engine.load(&document).unwrap();

    assert!(
        engine
            .check()
            .iter()
            .any(|found| found.code == sunreye_scene::Code::MicroInverterOnNoCircuit)
    );

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["warnings"], json!([]));
    assert_eq!(core.layout(&set_cookie).await.1["warnings"], json!([]));
}

/// A string on no input has no row, so what a row is made of cannot be shown here: the string
/// and the micro-inverters pass the core together and come back as saved.
#[tokio::test]
async fn a_document_with_both_a_string_and_micro_inverters_passes_the_core_and_loads_back() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_micro_inverters(true);

    assert!(document.contains(r#""microInverters":[{"#) && document.contains(r#""strings":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// The micro-inverters of `with_micro_inverters`, wired into an AC circuit, which names no
/// device (ADR 34).
fn with_an_ac_circuit() -> String {
    let mut engine = Engine::default();
    engine.load(&with_micro_inverters(false)).unwrap();
    let micros: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::MicroInverter)
        .map(|element| element.id)
        .collect();
    let wire = json!({"op": "wire", "ids": micros, "into": "new"});
    engine
        .apply(&serde_json::from_value(wire).unwrap())
        .unwrap();

    engine.save().unwrap()
}

#[tokio::test]
async fn a_document_with_an_ac_circuit_passes_the_core_with_no_row_and_loads_back() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_an_ac_circuit();

    assert!(document.contains(r#""version":1,"#) && document.contains(r#""acCircuits":[{"#));

    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["strings"], json!([]));

    let (_, read) = core.layout(&set_cookie).await;
    let mut engine = Engine::default();

    assert_eq!(read["document"], json!(document));
    engine.load(read["document"].as_str().unwrap()).unwrap();
    assert_eq!(engine.save().unwrap(), document);
}

/// An optimizer type and a micro-inverter type whose inputs take 13 A, under the module's 13.92 A.
fn devices() -> (Value, Value) {
    let optimizer = json!({
        "kind": "optimizer", "maker": "Maker", "model": "P1", "modulesServed": 1,
        "maxInputVoltage": 80, "maxInputCurrent": 13, "maxInputPower": 500,
        "maxOutputVoltage": 60, "maxOutputCurrent": 15, "conversion": "buckAndBoost",
        "inputs": "series", "efficiency": 99
    });
    let input = json!({
        "mpptMinVoltage": 16.0, "mpptMaxVoltage": 60.0, "startVoltage": 22.0,
        "maxVoltage": 65.0, "maxCurrent": 13.0
    });
    let micro = json!({
        "kind": "microInverter", "maker": "Maker", "model": "M1", "modulesServed": 1,
        "inputs": [input], "tracking": "tracked", "acRating": 400, "efficiency": 96.5,
        "maxOnCircuit": 5
    });

    (optimizer, micro)
}

/// A roof of 40 m with a row of modules: the first 19 in a string on input 1 of device 1, the next
/// two each under an optimizer, and the two after each under a micro-inverter, on one AC circuit,
/// every input taking less current than the module's (ADR 34).
fn with_every_kind() -> String {
    let mut engine = keyed();
    let module = json!({
        "kind": "module", "name": "AIKO-A440-MAH54Db", "pmax": 440, "vmp": 34.38, "imp": 12.8,
        "voc": 40.82, "isc": 13.92, "powerCoefficient": -0.26, "voltageCoefficient": -0.22,
        "currentCoefficient": 0.05, "width": 1.134, "height": 1.757, "bypassDiodes": 3
    });
    let (optimizer, micro) = devices();
    // The ids this makes: the roof's 1 to 14, the module type 15 and the row from 16 on.
    let row = json!({"op": "layRow", "face": 11, "start": [1.0, 6.5], "end": [38.0, 6.5], "orientation": "portrait"});
    let roof = json!({"op": "placeRoof", "roof": "satteldach", "corner": [0, 0], "width": 40, "depth": 8, "eaveHeight": 3, "top": 7});
    let mut apply = |call: Value| {
        engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap()
            .created
    };

    apply(roof);
    apply(json!({"op": "addType", "type": module}));
    let modules = apply(row)[1..].to_vec();
    let string = apply(json!({"op": "wire", "ids": &modules[..19], "into": "new"}))[0];
    for (property, value) in [("device", 1), ("input", 1)] {
        apply(json!({"op": "set", "ids": [string], "property": property, "value": value}));
    }
    let kind = apply(json!({"op": "addType", "type": optimizer}))[0];
    apply(json!({"op": "attach", "ids": &modules[19..21], "type": kind}));
    let kind = apply(json!({"op": "addType", "type": micro}))[0];
    apply(json!({"op": "attach", "ids": &modules[21..23], "type": kind}));
    let micros: Vec<_> = engine
        .elements()
        .into_iter()
        .filter(|element| element.kind == sunreye_scene::Kind::MicroInverter)
        .map(|element| element.id)
        .collect();
    engine
        .apply(
            &serde_json::from_value(json!({"op": "wire", "ids": micros, "into": "new"})).unwrap(),
        )
        .unwrap();

    engine.save().unwrap()
}

/// The browser's engine checks a plant before saving and the core runs the same engine on save:
/// a string over its inverter's maximum voltage is told with the same figure by both, with
/// optimizers, micro-inverters and an AC circuit in the document, whose own checks only the
/// engine's list carries (ADR 34, 35).
#[tokio::test]
async fn the_engines_check_and_the_cores_save_agree_on_a_plant_with_every_kind() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let document = with_every_kind();
    let mut engine = Engine::default();

    engine.load(&document).unwrap();
    // The limits the core lists for the Deye in `capabilities`.
    engine.hand(
        [(
            1,
            sunreye_scene::Limits {
                max_input_voltage: 800.0,
                ac_rating: None,
                inputs: Vec::new(),
            },
        )]
        .into(),
    );

    let checks = engine.check();
    let codes: Vec<_> = checks.iter().map(|found| found.code).collect();
    let (status, saved) = core.put_document(&set_cookie, FIRST, &document).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert!(codes.contains(&sunreye_scene::Code::OptimizerOverInputCurrent));
    assert!(codes.contains(&sunreye_scene::Code::MicroInverterOverInputCurrent));

    let over = checks
        .iter()
        .find(|found| found.code == sunreye_scene::Code::OverMaximumVoltage)
        .unwrap();
    let warnings = saved["warnings"].as_array().unwrap();

    // 19 modules at −10 °C: 835.299 V over the Deye's 800 V, the one warning the answer carries.
    assert_eq!(warnings.len(), 1, "{saved}");
    assert!(
        (over.figure.unwrap() - warnings[0]["openCircuitVoltage"].as_f64().unwrap()).abs() < 1e-6
    );
    assert!((over.figure.unwrap() - 835.299).abs() < 1e-3);
    assert_eq!(warnings[0]["maxInputVoltage"], json!(800.0));
}

#[tokio::test]
async fn a_document_with_a_module_that_needs_a_new_place_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = Engine::default();
    // The face's setback made wider than the modules leave free below them.
    let set = json!({"op": "set", "ids": [11], "property": "setback", "value": 2.5});

    engine.load(&with_modules()).unwrap();
    engine.apply(&serde_json::from_value(set).unwrap()).unwrap();

    let (status, problem) = core
        .put_document(&set_cookie, FIRST, &engine.save().unwrap())
        .await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(problem["code"], "layout.module-place");
    assert_eq!(problem["pointer"], "/document");
    // The modules by scene id, so the editor names and selects them.
    assert_eq!(problem["ids"], json!([15, 16]));
}

/// `with_modules` with device 7's inverter on a wall split under it, so that it needs a new place,
/// and device 99's wallbox on the ground, a device the core does not have (ADR 34).
fn with_unwell_equipment() -> Engine {
    let mut engine = Engine::default();
    engine.load(&with_modules()).unwrap();
    let mut apply = |call: Value| {
        engine
            .apply(&serde_json::from_value(call).unwrap())
            .unwrap()
            .created
    };
    let add = json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "inverter", "device": 7},
        "place": {"on": 1},
    });
    let inverter = apply(add)[0];
    apply(json!({
        "op": "add",
        "object": {"kind": "equipment", "equipment": "wallbox", "device": 99},
        "place": {"ground": [-20.0, -20.0]},
    }));
    let read = |engine: &Engine| {
        serde_json::to_value(&engine.read(&[inverter]).unwrap().derived[&inverter]).unwrap()
    };
    let hung = read(&engine);
    let split = json!({
        "op": "insertPoint",
        "edge": hung["edge"],
        "offset": hung["offset"].as_f64().unwrap() + 0.2,
    });
    engine
        .apply(&serde_json::from_value(split).unwrap())
        .unwrap();
    assert_eq!(read(&engine)["needsNewPlace"], json!(true));

    engine
}

/// The browser refuses a Save only for what `Engine::unplaced` names, and the core runs the same
/// engine on save: an equipment object that needs a new place, or whose device the core does not
/// have, refuses neither; a flagged module beside them is named alone by both (ADR 34, #982).
#[tokio::test]
async fn the_engines_unplaced_and_the_cores_save_agree_on_equipment_objects() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let mut engine = with_unwell_equipment();

    assert_eq!(engine.unplaced().unwrap(), []);

    let (status, saved) = core
        .put_document(&set_cookie, FIRST, &engine.save().unwrap())
        .await;

    assert_eq!(status, StatusCode::OK, "{saved}");

    // The face's setback made wider than the modules leave free below them.
    let set = json!({"op": "set", "ids": [11], "property": "setback", "value": 2.5});

    engine.apply(&serde_json::from_value(set).unwrap()).unwrap();

    let unplaced: Vec<_> = engine.unplaced().unwrap().iter().map(|id| id.0).collect();
    let (status, problem) = core
        .put_document(&set_cookie, FIRST, &engine.save().unwrap())
        .await;

    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{problem}");
    assert_eq!(unplaced, [15, 16]);
    assert_eq!(problem["ids"], json!(unplaced));
}

#[tokio::test]
async fn a_document_of_an_unknown_format_version_or_with_an_unknown_field_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let refused = [
        r#"{"version":2,"nextId":1,"scene":{"buildings":[]}}"#,
        r#"{"version":1,"nextId":1,"scene":{"buildings":[],"gardens":[]}}"#,
        "not a document",
    ];

    for document in refused {
        let (status, problem) = core.put_document(&set_cookie, FIRST, document).await;

        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{document}");
        assert_eq!(problem["code"], "layout.document", "{document}");
        assert_eq!(problem["pointer"], "/document", "{document}");
    }
    let (status, _) = core.layout(&set_cookie).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_second_save_from_the_same_day_replaces_the_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    core.put_document(&set_cookie, FIRST, &drawn(4.0)).await;

    let (status, saved) = core.put_document(&set_cookie, FIRST, &drawn(6.0)).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read["document"], json!(drawn(6.0)));
}

/// The old builder's scene, its strings and the types are no members of a change (ADR 30,
/// *Start fresh*): a member the core does not know is refused, not dropped (ADR 25).
#[tokio::test]
async fn a_change_takes_only_the_engines_document() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let scene = json!({ "north": 0.0, "blocks": [], "obstacles": [] });
    let refused = [
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "scene": scene }),
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "strings": [] }),
        json!({ "appliesFrom": FIRST, "document": drawn(4.0), "inverterTypes": {} }),
        json!({ "appliesFrom": FIRST }),
        json!({ "appliesFrom": FIRST, "strings": [] }),
    ];

    for body in refused {
        let (status, problem) = core.put(&set_cookie, &body).await;

        assert_eq!(status, StatusCode::BAD_REQUEST, "{body}");
        assert_eq!(problem["code"], "request.body", "{body}");
    }
    let (status, _) = core.layout(&set_cookie).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

/// A save of a house that never held the plant's strings keeps them: the forecast and each
/// string's history hang on their ids (ADR 17, 34). The editor keeps its own document after
/// Save, so the saved one is as sent; they are written into it when it is next served.
#[tokio::test]
async fn a_change_keeps_the_strings_in_force_its_document_never_held() {
    let dir = tempfile::tempdir().unwrap();
    let (core, set_cookie) = Core::signed_in(&dir.path().join("core.sqlite")).await;
    let module = core.module_type(&set_cookie).await;
    let wired = core
        .put_layout(
            &set_cookie,
            FIRST,
            &[string(None, "south", &module, 1, 0.0)],
        )
        .await;

    let (status, saved) = core.put_document(&set_cookie, SECOND, &drawn(4.0)).await;

    assert_eq!(status, StatusCode::OK, "{saved}");
    assert_eq!(saved["appliesFrom"], SECOND);
    assert!(
        !saved["document"]
            .as_str()
            .unwrap()
            .contains(r#""name":"south""#)
    );
    assert_eq!(saved["strings"], wired["strings"]);
}

/// Stored before this format, a scene of the old builder's is not read (ADR 30, *Start fresh*).
#[tokio::test]
async fn a_scene_stored_in_the_old_shape_is_gone() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("core.sqlite");
    let (core, set_cookie) = Core::signed_in(&path).await;

    core.put_document(&set_cookie, FIRST, &drawn(4.0)).await;

    let tables: i64 = rusqlite::Connection::open(&path)
        .unwrap()
        .query_row(
            "SELECT count(*) FROM sqlite_master WHERE name = 'layout_scene'",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(tables, 0);
    let (_, read) = core.layout(&set_cookie).await;
    assert_eq!(read.get("scene"), None);
}
