// Modules (ADR 34): the operations that add their types and lay them, and what the engine reads
// of them beside `Derived` in `engine.d.ts`.

import type { Datasheet } from "./schema.d.ts";
import type { Position } from "./engine.d.ts";
import type { Carrier, Id, Orientation } from "./names.d.ts";

/** A type copied by value into the document: a module type, from the core's library or the
 * catalogue, or typed by hand. One a datasheet would not print is refused (`invalid_number`). */
export interface AddType {
  readonly op: "addType";
  readonly type: { readonly kind: "module" } & Datasheet;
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
  /** A roof face, or a fixed one. */
  readonly face: Id;
  /** Where the drag began and where it is, x and z, seen from above. */
  readonly start: readonly [number, number];
  readonly end: readonly [number, number];
  /** None: the face's field's, else portrait. */
  readonly orientation?: Orientation;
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
  /** A roof face, or a fixed one. */
  readonly face: Id;
  readonly rules?: FillRules;
  /** None: the face's field's, else portrait. */
  readonly orientation?: Orientation;
}

export type ModuleOperation = AddType | LayRow | FillFace;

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

/** A module type, as the document carries it. `delete` with its id is refused while a field is
 * of it (`type_in_use`, naming the fields). */
export interface ModuleTypeValues {
  readonly kind: "moduleType";
  readonly datasheet: Datasheet;
}

/** A module field: a plain group of modules of one type on one carrier. It exists only while it
 * holds modules; `delete` with its id clears it. */
export interface ModuleFieldValues {
  readonly kind: "moduleField";
  readonly carrier: Carrier;
  readonly moduleType: Id;
  /** The orientation a new module takes. */
  readonly orientation: Orientation;
  /** Its carrier is gone. */
  readonly needsNewPlace: boolean;
}

/** A module, drawn by a host from its place alone, all of them in one instanced draw: from
 * `corner` its sides run `across` and `up`, each as long as the module. */
export interface ModuleValues {
  readonly kind: "module";
  readonly field: Id;
  /** Its lower left corner across and up its face's outline, in metres on the roof, seen from
   * the front. */
  readonly at: readonly [number, number];
  readonly orientation: Orientation;
  /** None of the three where its face is gone. */
  readonly corner?: Position;
  readonly across?: Position;
  readonly up?: Position;
  /** It is off its face, crosses its setback, or overlaps a roof item or a module of a lower
   * id. */
  readonly needsNewPlace: boolean;
}

export type ModuleDerived = ModuleTypeValues | ModuleFieldValues | ModuleValues;
