//! The typed wrapper's declarations name what the engine reads and writes: each operation,
//! ready shape, code and kind of derived value, no more and no fewer. The engine's own names
//! are serde's, told by the error it gives for a name it does not know.

use std::collections::BTreeSet;

use serde::de::DeserializeOwned;

use crate::{
    Code, Covering, Derived, Kind, Operation, ReadyDormer, ReadyRoof, Resize, Struck, Template,
};

const OPERATIONS: &str = concat!(
    include_str!("../../../../packages/scene/operation.d.ts"),
    include_str!("../../../../packages/scene/names.d.ts"),
    include_str!("../../../../packages/scene/points.d.ts"),
    include_str!("../../../../packages/scene/reshape.d.ts"),
    include_str!("../../../../packages/scene/building-handle.d.ts"),
    include_str!("../../../../packages/scene/balcony.d.ts"),
    include_str!("../../../../packages/scene/equipment.d.ts"),
    include_str!("../../../../packages/scene/roof-item.d.ts"),
    include_str!("../../../../packages/scene/ground.d.ts"),
    include_str!("../../../../packages/scene/module.d.ts")
);
const ANSWERS: &str = concat!(
    include_str!("../../../../packages/scene/engine.d.ts"),
    include_str!("../../../../packages/scene/elements.d.ts"),
    include_str!("../../../../packages/scene/codes.d.ts"),
    include_str!("../../../../packages/scene/lines.d.ts"),
    include_str!("../../../../packages/scene/balcony.d.ts"),
    include_str!("../../../../packages/scene/equipment.d.ts"),
    include_str!("../../../../packages/scene/opening.d.ts"),
    include_str!("../../../../packages/scene/roof-item.d.ts"),
    include_str!("../../../../packages/scene/ground.d.ts"),
    include_str!("../../../../packages/scene/module.d.ts")
);
const PROPERTIES: &str = include_str!("../../../../packages/scene/property.d.ts");

/// The names serde reads for `T`, an enum, from `unknown`, a value naming a variant it lacks.
fn read<T: DeserializeOwned>(unknown: &str) -> BTreeSet<String> {
    let error = serde_json::from_str::<T>(unknown).map(|_| ()).unwrap_err();
    let message = error.to_string();
    // "expected one of `a`, `b`, …", or of two "expected `a` or `b`".
    let (_, names) = message.split_once("expected ").unwrap();

    names
        .split('`')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

/// Every quoted name in `text`.
fn quoted(text: &str) -> BTreeSet<String> {
    text.split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

/// The names of the union of string literals declared as `name`.
fn union(source: &str, name: &str) -> BTreeSet<String> {
    let (_, after) = source.split_once(&format!("export type {name} =")).unwrap();
    let (union, _) = after.split_once(';').unwrap();

    quoted(union)
}

/// The names each `readonly <field>: "<name>"` in `source` gives.
fn tagged(source: &str, field: &str) -> BTreeSet<String> {
    let tag = format!("readonly {field}: \"");
    let names = source.split(&tag).skip(1);

    names
        .map(|after| after.split('"').next().unwrap().to_owned())
        .collect()
}

#[test]
fn the_wrapper_declares_the_operations_the_engine_reads() {
    assert_eq!(tagged(OPERATIONS, "op"), read::<Operation>(r#"{"op":"?"}"#));
}

#[test]
fn the_wrapper_declares_the_ready_roofs_and_dormers_the_engine_reads() {
    assert_eq!(union(OPERATIONS, "ReadyRoof"), read::<ReadyRoof>(r#""?""#));
    assert_eq!(
        union(OPERATIONS, "ReadyDormer"),
        read::<ReadyDormer>(r#""?""#)
    );
}

#[test]
fn the_wrapper_declares_the_templates_the_engine_reads() {
    assert_eq!(union(OPERATIONS, "Template"), read::<Template>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_handles_resize_takes() {
    assert_eq!(
        tagged(OPERATIONS, "handle"),
        read::<Resize>(r#"{"handle":"?"}"#)
    );
}

#[test]
fn the_wrapper_declares_the_codes_the_engine_answers_with() {
    assert_eq!(union(ANSWERS, "Code"), read::<Code>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_kinds_of_value_the_engine_derives() {
    assert_eq!(tagged(ANSWERS, "kind"), read::<Derived>(r#"{"kind":"?"}"#));
}

#[test]
fn the_wrapper_declares_the_kinds_of_element_a_ray_strikes() {
    assert_eq!(union(ANSWERS, "Struck"), read::<Struck>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_kinds_of_element_the_engine_lists() {
    assert_eq!(union(ANSWERS, "ElementKind"), read::<Kind>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_openings_and_the_finishes_the_engine_names() {
    assert_eq!(
        union(OPERATIONS, "OpeningKind"),
        read::<crate::OpeningKind>(r#""?""#)
    );
    assert_eq!(union(OPERATIONS, "Finish"), read::<crate::Finish>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_kinds_of_equipment_the_engine_reads() {
    assert_eq!(
        union(OPERATIONS, "EquipmentKind"),
        read::<crate::EquipmentKind>(r#""?""#)
    );
}

#[test]
fn the_wrapper_declares_the_properties_set_takes() {
    assert_eq!(
        tagged(PROPERTIES, "property"),
        read::<Operation>(r#"{"op":"set","ids":[],"property":"?"}"#)
    );
}

#[test]
fn the_wrapper_declares_the_coverings_the_engine_reads() {
    assert_eq!(union(PROPERTIES, "Covering"), read::<Covering>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_night_lights_the_engine_reads() {
    assert_eq!(union(PROPERTIES, "Light"), read::<crate::Light>(r#""?""#));
}

#[test]
fn the_wrapper_declares_the_currents_a_flow_line_carries() {
    assert_eq!(union(ANSWERS, "Current"), read::<crate::Current>(r#""?""#));

    // A string, or an equipment object of a kind a device is: every kind but the grid object.
    let mut sources = union(ANSWERS, "FlowSource");

    sources.extend(union(ANSWERS, "EquipmentKind"));
    sources.remove("grid");

    assert_eq!(sources, read::<crate::Source>(r#""?""#));
}
