// A value entered in the inspector (#908, #941, #944, #945): its foot's day, or one of an
// element's numbers or properties, set by one operation as one undo step.
import type {
  Datasheet,
  Id,
  MicroInverterType,
  Operation,
  OptimizerType,
  Property,
} from "@sunreye/scene";
import { isSizing, sizing } from "./adding.ts";
import type { Laying } from "./face-modules.ts";
import type { Field } from "./fields.ts";
import type { Known } from "./known.ts";
import type { Measuring } from "./measures.ts";
import { groundSizing, isGroundSizing } from "./obstacle-handles.ts";
import type { RoofChange } from "./roof-change.ts";

export type Entry =
  | { readonly day: string }
  /** What new modules are laid by, the editor's own (ADR 35): never stored. */
  | { readonly laying: Partial<Laying> }
  /** A module type added to the document by value, or one deleted from it by id. */
  | { readonly moduleType: Datasheet }
  | { readonly optimizerType: OptimizerType }
  | { readonly microInverterType: MicroInverterType }
  | { readonly deleteType: Id }
  /** A string added by its name, or one deleted by id (ADR 34). */
  | { readonly addString: string }
  | { readonly deleteString: Id }
  /** An AC circuit added by its name, or one deleted by id (ADR 34). */
  | { readonly addAcCircuit: string }
  | { readonly deleteAcCircuit: Id }
  /** Modules wired into a string or a new one, or unwired (ADR 31). */
  | { readonly wire: readonly Id[]; readonly into: Id | "new" }
  | { readonly unwire: readonly Id[] }
  /** Modules grouped into optimizers or micro-inverters of a type, or a device taken off its modules
   * (ADR 34). */
  | { readonly attach: readonly Id[]; readonly type: Id }
  | { readonly detach: Id }
  /** A roof chosen or the ridge turned, and the answer to the warning that modules would go
   * (ADR 35 *The roof chooser*). */
  | { readonly roofChange: RoofChange }
  | { readonly roofAnswer: "go" | "stay" }
  | ({ readonly ids: readonly Id[] } & Property)
  | {
      readonly id: Id;
      /** A part's eave height above what it stands on, a roof face's pitch or setback, a rack
       * field's tilt or spacing, a building's or part's measure, an opening's or an obstacle's
       * size. */
      readonly field: Field;
      readonly value: number;
    };

/** An entry of an element's number. */
type Numbered = Extract<Entry, { readonly field: unknown }>;

/** An entry of the editor's own, which no operation sets. */
export type Own = { readonly day: string } | { readonly laying: unknown };

/** The entries an operation answers: all but the day and the laying, which are the editor's own. */
export type Settable = Exclude<Entry, Own>;

export { RoofChanging, type Asked } from "./roof-change.ts";

/** An entry that changes a building's roof: `RoofChanging` takes it before any operation is made. */
export type Changes = { readonly roofChange: unknown } | { readonly roofAnswer: unknown };

/** An entry that wires modules or micro-inverters, adds or deletes an AC circuit, or attaches a
 * device to modules. */
type Wired =
  | { readonly addAcCircuit: unknown }
  | { readonly deleteAcCircuit: unknown }
  | { readonly wire: unknown }
  | { readonly unwire: unknown }
  | { readonly attach: unknown }
  | { readonly detach: unknown };

/** The operation of an entry that adds or deletes a type or a string. */
function listedOf(entry: Exclude<Entry, Numbered | Own | Changes>): Operation {
  if ("property" in entry) return { op: "set", ...entry };

  if ("moduleType" in entry)
    return { op: "addType", type: { kind: "module", ...entry.moduleType } };

  if ("optimizerType" in entry)
    return { op: "addType", type: { kind: "optimizer", ...entry.optimizerType } };

  if ("microInverterType" in entry)
    return { op: "addType", type: { kind: "microInverter", ...entry.microInverterType } };

  if ("addString" in entry) return { op: "addString", name: entry.addString };

  if ("deleteType" in entry) return { op: "delete", ids: [entry.deleteType] };

  if ("deleteString" in entry) return { op: "delete", ids: [entry.deleteString] };

  return wiredOf(entry);
}

/** The operation of an entry that wires, adds or deletes an AC circuit, or attaches a device. */
function wiredOf(entry: Extract<Entry, Wired>): Operation {
  if ("addAcCircuit" in entry) return { op: "addAcCircuit", name: entry.addAcCircuit };

  if ("deleteAcCircuit" in entry) return { op: "delete", ids: [entry.deleteAcCircuit] };

  if ("wire" in entry) return { op: "wire", ids: entry.wire, into: entry.into };

  if ("unwire" in entry) return { op: "unwire", ids: entry.unwire };

  if ("attach" in entry) return { op: "attach", ids: entry.attach, type: entry.type };

  return { op: "delete", ids: [entry.detach] };
}

/** The operation of a number typed: a face's pitch, a property by its name, a size by its handle. */
function numberedOf(
  { id, field, value }: Numbered,
  measure: Measuring["operationOf"],
  known: Pick<Known, "buildingOf">,
): Operation | undefined {
  if (field === "pitch") return { op: "setPitch", face: id, pitch: value };

  if (field === "setback" || field === "tilt" || field === "spacing")
    return { op: "set", ids: [id], property: field, value };

  if (isSizing(field)) return sizing(id, field, value);

  if (isGroundSizing(field)) return groundSizing(id, field, value);

  return field === "eaveHeight" || field === "roofPitch"
    ? resizedOf(id, field, value, known)
    : measure(id, field, value);
}

/** A part's eave height or a generated roof's pitch, which Resize sets on the building. */
function resizedOf(
  id: Id,
  field: "eaveHeight" | "roofPitch",
  value: number,
  known: Pick<Known, "buildingOf">,
): Operation | undefined {
  const building = known.buildingOf(id);

  if (building === undefined) return undefined;

  return field === "roofPitch"
    ? { op: "resize", id: building, handle: "roofPitch", value }
    : { op: "resize", id: building, handle: "eaveHeight", part: id, value };
}

/** The operation that sets an element's number or property: a part's eave height and an
 * opening's sizes are Resize's handles, a property `set`. */
export function settingOf(
  entry: Exclude<Entry, Own | Changes>,
  measure: Measuring["operationOf"],
  known: Pick<Known, "buildingOf">,
): Operation | undefined {
  return "field" in entry ? numberedOf(entry, measure, known) : listedOf(entry);
}
