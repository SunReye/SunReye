// What a drag of one of the mode's handles makes of the pointer (ADR 31, #924): the value box's
// values, and the operation they ask of the engine.
import type { Operation } from "@sunreye/scene";
import type { Ray } from "./camera.ts";
import type { SnapName } from "./snap.ts";
import type { Field } from "./tool.ts";

export interface Gesture {
  readonly names: readonly Field["name"][];
  /** The values at the press, where its drag begins: 0 for what counts from the press, the size
   * the engine read for what is sized. */
  readonly start: readonly number[];
  /** The values where `ray` is now; none where it misses what the handle runs on. */
  readonly at: (ray: Ray) => readonly number[] | undefined;
  readonly operation: (values: readonly number[]) => Operation;
  /** The values snapped, unless `off`, and the snap that caught; none where it never snaps. */
  readonly snap?: (values: readonly number[], off: boolean) => Caught;
}

/** Values snapped, and the snap that caught. */
export interface Caught {
  readonly values: readonly number[];
  readonly name?: SnapName;
}
