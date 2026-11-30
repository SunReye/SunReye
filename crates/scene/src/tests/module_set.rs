//! What `set` sets on modules and fields (ADR 31, ADR 34): a module's orientation, turning it a
//! quarter about its own centre; a field's orientation, the one a new module takes; and a
//! field's module type, for all its modules at once. Each is refused where a module would not
//! fit.

use serde_json::{Value, json};

use super::lay_row::{row, tap, typed};
use super::module_types::datasheet;
use super::openings::{apply, read, refused};
use super::roof_chimneys::micro;
use crate::{Code, Engine};

fn set(ids: &[u64], property: &str, value: &Value) -> Value {
    json!({"op": "set", "ids": ids, "property": property, "value": value})
}

/// The typed Satteldach with one module, 15, of field 14, its lower left at [4.73, 1.95].
fn one() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &tap(11, [5.0, 6.5])).unwrap();

    engine
}

/// The typed Satteldach with a row of three, 15 to 17, of field 14, each 1.134 m wide and 2 cm
/// apart from [1.73, 1.95] across.
fn three() -> Engine {
    let mut engine = typed();

    apply(&mut engine, &row(11, [2.0, 6.5], [4.4, 6.5])).unwrap();

    engine
}

/// A module type `width` by `height`, added by value.
fn sized(width: f64, height: f64) -> Value {
    let mut sent = datasheet("Wide");

    sent["kind"] = json!("module");
    sent["width"] = json!(width);
    sent["height"] = json!(height);

    json!({"op": "addType", "type": sent})
}

#[test]
fn a_modules_orientation_set_turns_it_a_quarter_about_its_own_centre() {
    let mut engine = one();

    apply(&mut engine, &set(&[15], "orientation", &json!("landscape"))).unwrap();

    let read = read(&engine, 15);

    // Its centre stays at [5.297, 2.8285]; landscape it is 1.757 m across and 1.134 m up.
    assert_eq!(
        (micro(&read["at"]), &read["orientation"]),
        (json!([4.4185, 2.2615]), &json!("landscape"))
    );
    assert_eq!(read["needsNewPlace"], json!(false));
    // Its field's orientation, the one a new module takes, stays.
    assert_eq!(
        super::openings::read(&engine, 14)["orientation"],
        json!("portrait")
    );
    super::reloads(&engine);
}

#[test]
fn a_modules_orientation_is_refused_where_it_would_not_fit_naming_what_is_in_its_way() {
    let mut engine = three();

    assert_eq!(
        apply(&mut engine, &set(&[16], "orientation", &json!("landscape"))),
        refused(Code::OverlappingModule, &[16, 15, 17])
    );
}

#[test]
fn a_fields_orientation_set_is_the_one_a_new_module_takes_and_turns_none_it_holds() {
    let mut engine = one();

    apply(&mut engine, &set(&[14], "orientation", &json!("landscape"))).unwrap();

    assert_eq!(read(&engine, 14)["orientation"], json!("landscape"));
    assert_eq!(read(&engine, 15)["orientation"], json!("portrait"));

    let mut tapped = tap(11, [8.0, 6.5]);

    tapped.as_object_mut().unwrap().remove("orientation");
    apply(&mut engine, &tapped).unwrap();

    assert_eq!(read(&engine, 16)["orientation"], json!("landscape"));
}

#[test]
fn a_fields_module_type_set_changes_all_its_modules_each_keeping_its_place() {
    let mut engine = three();

    // Type 18, a little smaller.
    apply(&mut engine, &sized(1.0, 1.7)).unwrap();
    apply(&mut engine, &set(&[14], "moduleType", &json!(18))).unwrap();

    assert_eq!(read(&engine, 14)["moduleType"], json!(18));
    assert_eq!(micro(&read(&engine, 15)["across"]), json!([1.0, 0.0, 0.0]));
    assert_eq!(micro(&read(&engine, 16)["at"]), json!([2.884, 1.95]));

    // The first type is in use no more.
    apply(&mut engine, &json!({"op": "delete", "ids": [13]})).unwrap();
}

#[test]
fn a_fields_module_type_is_refused_where_a_module_would_not_fit_or_the_value_is_no_type() {
    let mut engine = three();

    apply(&mut engine, &sized(1.3, 1.757)).unwrap();

    assert_eq!(
        apply(&mut engine, &set(&[14], "moduleType", &json!(18))),
        refused(Code::OverlappingModule, &[15, 16])
    );
    assert_eq!(
        apply(&mut engine, &set(&[14], "moduleType", &json!(11))),
        refused(Code::WrongKind, &[11])
    );
    assert_eq!(
        apply(&mut engine, &set(&[15], "moduleType", &json!(18))),
        refused(Code::WrongKind, &[15])
    );
    assert_eq!(
        apply(&mut engine, &set(&[11], "orientation", &json!("portrait"))),
        refused(Code::WrongKind, &[11])
    );
    // Only a string's type is cleared; a field always has one (ADR 34).
    assert_eq!(
        apply(&mut engine, &set(&[14], "moduleType", &json!(null))),
        refused(Code::NoModuleType, &[14])
    );
}
