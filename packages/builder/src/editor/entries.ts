// A value entered in the inspector (#908, #941, #945): its foot's day, or one of an element's
// numbers, set by one operation as one undo step.
import type { Id, Operation } from "@sunreye/scene";
import { isSizing, sizing, type Sizing } from "./adding.ts";
import type { Known } from "./known.ts";
import type { Measure, Measuring } from "./measures.ts";

export type Entry =
  | { readonly day: string }
  | {
      readonly id: Id;
      /** A part's eave height above what it stands on, a roof face's pitch, a building's or
       * part's measure, or an opening's size. */
      readonly field: "eaveHeight" | "pitch" | Measure | Sizing;
      readonly value: number;
    };

/** The operation that sets an element's number: a part's eave height and an opening's sizes are
 * Resize's handles. */
export function settingOf(
  { id, field, value }: Exclude<Entry, { readonly day: string }>,
  measure: Measuring["operationOf"],
  known: Pick<Known, "buildingOf">,
): Operation | undefined {
  if (field === "pitch") return { op: "setPitch", face: id, pitch: value };

  if (isSizing(field)) return sizing(id, field, value);

  if (field !== "eaveHeight") return measure(id, field, value);

  const building = known.buildingOf(id);

  return building === undefined
    ? undefined
    : { op: "resize", id: building, handle: "eaveHeight", part: id, value };
}
