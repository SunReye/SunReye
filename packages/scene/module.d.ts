// Modules, optimizers, micro-inverters, strings and AC circuits (ADR 34): the operations that add
// module, optimizer and micro-inverter types, lay modules, attach devices and add strings and
// circuits, and what the engine reads of them beside `Derived` in `engine.d.ts`.

import type { Datasheet, MicroInverterType, OptimizerType } from "./schema.d.ts";
import type { Position } from "./engine.d.ts";
import type { Carrier, Id, Orientation, RailingSide } from "./names.d.ts";

/** A type copied by value into the document: a module, optimizer or micro-inverter type, from the
 * core's library or the catalogue, or typed by hand. One a datasheet would not print is refused
 * (`invalid_number`); an optimizer or micro-inverter serves 1, 2 or 4 modules, a micro-inverter
 * with one input for each. */
export interface AddType {
  readonly op: "addType";
  readonly type:
    | ({ readonly kind: "module" } & Datasheet)
    | ({ readonly kind: "optimizer" } & OptimizerType)
    | ({ readonly kind: "microInverter" } & MicroInverterType);
}

/** Groups modules in the order given into optimizers or micro-inverters of as many as `type`
 * serves, each with its own id, which `created` names in order; one step. Refused whole: a count
 * no multiple of what it serves (`modules_left_over`, the modules over), a module that has a
 * device already (`module_has_device`); for an optimizer, one optimizer's modules in two strings,
 * or in a string and in none (`across_strings`, its modules); for a micro-inverter, a module in
 * a string (`module_wired`). `type` names an optimizer or micro-inverter type the document
 * carries (`wrong_kind` for another). */
export interface Attach {
  readonly op: "attach";
  /** Modules. */
  readonly ids: readonly Id[];
  readonly type: Id;
}

/** Lays a row of modules on a roof face: along its across or up, whichever the drag from `start`
 * to `end` is nearer, never at a slant, each module 2 cm past the last; a tap, its `start` its
 * `end`, lays one. The first module sits centred under `start`, snapped 2 cm off the nearest
 * module's edges and in line with it, else on whole centimetres. They join the face's field,
 * made where it has none, of the type of the module laid last, else the document's first
 * (`no_module_type` without one). Refused, naming the module that would not fit and then what
 * is in its way: off its face (`off_face`, the face), inside its setback or nearer a dormer's
 * wall line than it (`crossed_setback`, the face or the dormer), over a roof item
 * (`overlapping_roof_item`) or under 2 cm off another module (`overlapping_module`). A drag:
 * a refused preview keeps the last valid row. */
export interface LayRow {
  readonly op: "layRow";
  /** A roof face, or a fixed one; with `side`, a balcony. */
  readonly face: Id;
  /** The side of the balcony's railing the row hangs on, one row from its floor. A module too
   * tall or past the side's ends, or no railing, is `off_railing`; no balcony, `wrong_kind`. */
  readonly side?: RailingSide;
  /** Where the drag began and where it is, x and z, seen from above. */
  readonly start: readonly [number, number];
  readonly end: readonly [number, number];
  /** None: the face's field's, else portrait. */
  readonly orientation?: Orientation;
}

/** A string, the document being the one writer of strings (ADR 34): on no input, of no type,
 * with nothing typed, its loss 0. Its name is not blank and at most 80 characters
 * (`invalid_name`). One step; `delete` with its id is another, and unwires its modules. */
export interface AddString {
  readonly op: "addString";
  readonly name: string;
}

/** An AC circuit of no micro-inverters yet (ADR 34): it names no device. Its name is not blank
 * and at most 80 characters (`invalid_name`). One step; `set` `name` renames it, and `delete`
 * with its id takes it out and unwires its micro-inverters. */
export interface AddAcCircuit {
  readonly op: "addAcCircuit";
  readonly name: string;
}

/** How Fill face lays the free roof: passed with each call, never stored. Without them, the
 * builder's own: 2 cm, from the lower left, no margin. A number under 0 is `invalid_number`. */
export interface FillRules {
  /** Metres between two modules; under 2 cm, 2 cm. */
  readonly gap?: number;
  /** From the setback's lower left, or the spare roof inside it shared out on both sides. */
  readonly alignment?: "lowerLeft" | "centred";
  /** Metres kept free round each roof chimney, roof window, existing PV and dormer. */
  readonly keepOut?: number;
}

/** Fills a roof face's free roof row by row, joining its field or making it, the field's id
 * first, of the type `layRow` lays. A first column or row on a face a little off square that
 * holds no module moves a centimetre in, five times at most, kept only where it lays more; the
 * setback is never crossed. Refused where no module fits (`no_room`, the face). */
export interface FillFace {
  readonly op: "fillFace";
  /** A roof face, or a fixed one; with `side`, a balcony. */
  readonly face: Id;
  /** The side of the balcony's railing filled with one row; `no_room` names the balcony. */
  readonly side?: RailingSide;
  readonly rules?: FillRules;
  /** None: the face's field's, else portrait. */
  readonly orientation?: Orientation;
}

/** Resize's handle on a module field (`id` the field's): a side of its extent, read from its
 * modules on its face's sheet, pulled out by `value` metres, in under zero. What a side pulled
 * out gains is filled in the field's rows and columns, 2 cm apart from its lower left on, where
 * a module fits; pulled in, the modules no longer wholly inside are deleted, the last taking the
 * field. Every module that stays keeps its id, place and orientation. */
export interface FieldHandle {
  readonly handle: "field";
  readonly side: "left" | "right" | "bottom" | "top";
  readonly value: number;
}

/** Puts placed modules after a string's last, or micro-inverters after an AC circuit's last, in
 * the order given; the first id says which, and an id of the other kind is refused
 * (`wrong_kind`, naming it), as is `into` naming the other wiring. One named twice counts once,
 * one in another string or circuit leaves it, one already in it moves to its end. `"new"` makes
 * a string of their field's type, "String" and one past the number of strings, on the first free
 * input of the first inverter listing inputs, else none (ADR 31), or circuit "AC" and one past;
 * `created` names it. Its modules are of one type, the string's own modules' where it has any
 * (`mixed_module_type`, naming those of another). A string without placed modules takes any
 * type: wired, it loses its typed count, tilt and azimuth. Micro-inverters of different types
 * share a circuit. */
export interface Wire {
  readonly op: "wire";
  /** Modules, or micro-inverters. */
  readonly ids: readonly Id[];
  readonly into: Id | "new";
}

/** Takes placed modules out of their strings, or micro-inverters off their AC circuits, whose
 * rest close up; one in none is passed by, and the first id says which kind (`wrong_kind` for
 * the other). A string emptied counts 0, which `set` may type again. */
export interface Unwire {
  readonly op: "unwire";
  /** Modules, or micro-inverters. */
  readonly ids: readonly Id[];
}

/** Wires a roof face's modules in no string into new strings at once, each field on it apart,
 * in a serpentine row by row from the lower left. The strings go to the inputs no string names
 * of the first inverter by device id that lists inputs, in its type in the document, else in
 * the limits handed, cut by its limits; without such an inverter, into one string on no input.
 * It never changes a wired module. Refused, naming the face: `no_unwired_module`,
 * `no_free_input`. Warns, naming the modules left in no string: `no_equal_cut`, and
 * `no_free_input` for a field the inputs did not reach. */
export interface AutoString {
  readonly op: "autoString";
  /** A roof face, or a fixed one; with `side`, a balcony. */
  readonly face: Id;
  /** The side of the balcony's railing whose field is wired, as a roof face's is. */
  readonly side?: RailingSide;
}

export type ModuleOperation =
  | AddType
  | Attach
  | LayRow
  | FillFace
  | AddString
  | AddAcCircuit
  | Wire
  | Unwire
  | AutoString;

/** A module type, as the document carries it. `delete` with its id is refused while a field or a
 * string is of it (`type_in_use`, naming them). */
export interface ModuleTypeValues {
  readonly kind: "moduleType";
  readonly datasheet: Datasheet;
}

/** An optimizer type, as the document carries it. `delete` with its id is refused while an
 * optimizer is of it (`type_in_use`, naming them). */
export interface OptimizerTypeValues {
  readonly kind: "optimizerType";
  readonly datasheet: OptimizerType;
}

/** An optimizer: drawn as a marker on its modules, never placed on its own. Its modules sit in
 * one string, or all in none: wiring or unwiring one wires or unwires them all. `delete` with its
 * id leaves its modules; a module deleted takes it, leaving its others without one. */
export interface OptimizerValues {
  readonly kind: "optimizer";
  readonly type: Id;
  /** As many as its type serves, in the order attached. */
  readonly modules: readonly Id[];
}

/** A micro-inverter type, as the document carries it. `delete` with its id is refused while a
 * micro-inverter is of it (`type_in_use`, naming them). */
export interface MicroInverterTypeValues {
  readonly kind: "microInverterType";
  readonly datasheet: MicroInverterType;
}

/** A micro-inverter: drawn as a marker on its modules, never placed on its own. Its modules are
 * in no string: `wire` refuses one (`module_has_micro_inverter`, naming them). `delete` with its
 * id leaves its modules; a module deleted takes it, leaving its others without one. */
export interface MicroInverterValues {
  readonly kind: "microInverter";
  readonly type: Id;
  /** As many as its type serves, in the order attached. */
  readonly modules: readonly Id[];
  /** The AC circuit it is wired into, where it is. */
  readonly acCircuit?: Id;
}

/** An AC circuit: a name and its micro-inverters in wiring order; it names no device. A
 * micro-inverter removed leaves it, and the rest close up. */
export interface AcCircuitValues {
  readonly kind: "acCircuit";
  readonly name: string;
  readonly microInverters: readonly Id[];
}

/** A module field: a plain group of modules of one type on one carrier. It exists only while it
 * holds modules; `delete` with its id clears it. */
export interface ModuleFieldValues {
  readonly kind: "moduleField";
  readonly carrier: Carrier;
  readonly moduleType: Id;
  /** The orientation a new module takes. */
  readonly orientation: Orientation;
  /** Its carrier is gone: its roof face, or its balcony, its wall or its railing. */
  readonly needsNewPlace: boolean;
}

/** A module, drawn by a host from its place alone, all of them in one instanced draw: from
 * `corner` its sides run `across` and `up`, each as long as the module. */
export interface ModuleValues {
  readonly kind: "module";
  readonly field: Id;
  /** Its lower left corner across and up its face's outline, metres on the roof, seen from the
   * front; in a rack field, its column's and its row's offset from the anchor, seen from above. */
  readonly at: readonly [number, number];
  readonly orientation: Orientation;
  /** The string it is wired into, where it is. */
  readonly string?: Id;
  /** The micro-inverter it is under, where it is: then it is in no string. */
  readonly microInverter?: Id;
  /** None of the three where its face is gone. */
  readonly corner?: Position;
  readonly across?: Position;
  readonly up?: Position;
  /** It is off its face, crosses its setback, or overlaps a roof item or a module of a lower
   * id. */
  readonly needsNewPlace: boolean;
}

/** A string as the document stores it. The engine checks neither its device nor its input
 * against the plant. A scene-wired string holds placed modules in wiring order, and its count,
 * plane and type are theirs (`scene_wired` where `set` names them); a typed one holds a count,
 * tilt and azimuth typed on the Strings level. */
export interface StringValues {
  readonly kind: "string";
  readonly name: string;
  /** The inverter's device id. */
  readonly device?: number;
  /** The MPPT input, from 1. */
  readonly input?: number;
  /** Wiring, soiling and mismatch, in %. */
  readonly loss: number;
  readonly moduleType?: Id;
  readonly count?: number;
  /** Degrees from horizontal. */
  readonly tilt?: number;
  /** Degrees: 0 south, −90 east, 90 west. */
  readonly azimuth?: number;
  /** Its placed modules in wiring order. */
  readonly modules: readonly Id[];
  /** Its open-circuit voltage at −10 °C, in volts, of its modules' type and count; none without
   * a type or a module. */
  readonly coldVoltage?: number;
}

/** An inverter's limits from its profile, handed to the engine for an inverter without a type
 * (ADR 34); never saved. */
export interface ProfileLimits {
  /** Volts. */
  readonly maxInputVoltage: number;
  /** Watts; none where the profile declares none. */
  readonly acRating?: number;
  /** The MPPT inputs from 1, in order. */
  readonly inputs: readonly {
    readonly maxCurrent: number;
    readonly minVoltage: number;
    readonly maxVoltage: number;
    readonly startVoltage: number;
  }[];
}

export type ModuleDerived =
  | ModuleTypeValues
  | OptimizerTypeValues
  | OptimizerValues
  | MicroInverterTypeValues
  | MicroInverterValues
  | AcCircuitValues
  | ModuleFieldValues
  | ModuleValues
  | StringValues;
