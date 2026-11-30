//! What optimizers and micro-inverters share (ADR 34), each case run over both kinds: types
//! copied by value, devices attached to as many modules as their type serves, each its own id,
//! going with their modules and taking another type serving as many.
//!
//! On `wiring::laid`, field 14 holds modules 15, 16 and 17 in a row on face 11, of module type
//! 13; the first device type added is 19.

use serde_json::{Value, json};

use super::micro_inverters::micro_inverter_type;
use super::openings::{apply, read, refused};
use super::optimizers::{attach, optimizer_type};
use super::strings::set;
use super::wiring::laid;
use crate::{Code, Engine, Id};

/// One kind of device as the tests send and read it.
struct Kind {
    /// What a device reads as.
    read: &'static str,
    /// `addType` of a type of this kind, by its model and how many modules it serves.
    typed: fn(&str, u8) -> Value,
    /// The property `set` gives a device of this kind another type by.
    property: &'static str,
    /// The other kind's.
    other: &'static str,
}

const KINDS: [Kind; 2] = [
    Kind {
        read: "optimizer",
        typed: optimizer_type,
        property: "optimizerType",
        other: "microInverterType",
    },
    Kind {
        read: "microInverter",
        typed: micro_inverter_type,
        property: "microInverterType",
        other: "optimizerType",
    },
];

/// `laid` with a type of `kind` serving `served` modules, 19.
fn typed(kind: &Kind, served: u8) -> Engine {
    let mut engine = laid();

    apply(&mut engine, &(kind.typed)("T", served)).unwrap();

    engine
}

/// `engine` saved, `from` replaced by `to`, as another build might have written it.
pub(super) fn edited(engine: &Engine, from: &str, to: &str) -> String {
    let saved = engine.save().unwrap();

    assert!(saved.contains(from), "{saved}");

    saved.replace(from, to)
}

#[test]
fn attach_groups_the_modules_in_the_order_given_into_devices_each_its_own_id_as_one_step() {
    for kind in &KINDS {
        let mut engine = typed(kind, 1);
        let answer = apply(&mut engine, &attach(&[17, 15], 19)).unwrap();

        assert_eq!(answer.created, [Id(20), Id(21)], "{}", kind.read);
        assert_eq!(
            read(&engine, 20),
            json!({"kind": kind.read, "type": 19, "modules": [17]})
        );
        assert_eq!(read(&engine, 21)["modules"], json!([15]));
        assert_eq!(engine.kept(), engine.fresh());
        super::reloads(&engine);

        engine.undo().unwrap();

        assert!(engine.read(&[Id(20)]).is_err(), "{}", kind.read);
    }
}

#[test]
fn a_device_serving_two_takes_two_modules_in_the_order_given() {
    for kind in &KINDS {
        let mut engine = typed(kind, 2);

        apply(&mut engine, &attach(&[16, 15], 19)).unwrap();

        assert_eq!(
            read(&engine, 20)["modules"],
            json!([16, 15]),
            "{}",
            kind.read
        );
    }
}

#[test]
fn a_field_resized_past_a_module_takes_its_device() {
    for kind in &KINDS {
        let mut engine = typed(kind, 1);

        apply(&mut engine, &attach(&[15, 17], 19)).unwrap();

        let answer = apply(
            &mut engine,
            &json!({"op": "resize", "handle": "field", "id": 14, "side": "right", "value": -1.1}),
        )
        .unwrap();

        assert_eq!(answer.deleted, [Id(17), Id(21)], "{}", kind.read);
        assert_eq!(read(&engine, 20)["modules"], json!([15]));
    }
}

#[test]
fn a_device_takes_another_type_of_its_kind_serving_as_many_modules_as_one_step() {
    for kind in &KINDS {
        let mut engine = typed(kind, 2);

        apply(&mut engine, &attach(&[15, 16], 19)).unwrap();
        apply(&mut engine, &(kind.typed)("Q", 2)).unwrap();
        apply(&mut engine, &(kind.typed)("R", 1)).unwrap();
        apply(&mut engine, &set(20, kind.property, &json!(21))).unwrap();

        assert_eq!(read(&engine, 20)["type"], json!(21), "{}", kind.read);
        assert_eq!(
            apply(&mut engine, &set(20, kind.property, &json!(22))),
            refused(Code::ModulesLeftOver, &[20])
        );
        assert_eq!(
            apply(&mut engine, &set(20, kind.property, &json!(13))),
            refused(Code::WrongKind, &[13])
        );
        assert_eq!(
            apply(&mut engine, &set(15, kind.property, &json!(21))),
            refused(Code::WrongKind, &[15])
        );
        // The two kinds' types are not each other's.
        assert_eq!(
            apply(&mut engine, &set(20, kind.other, &json!(21))),
            refused(Code::WrongKind, &[20])
        );

        engine.undo().unwrap();

        assert_eq!(read(&engine, 20)["type"], json!(19));
    }
}
