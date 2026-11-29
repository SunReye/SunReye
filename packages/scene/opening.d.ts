// What the engine reads of an opening (ADR 35 *Openings*), as `crates/scene` gives it.

import type { Flat, Position } from "./engine.d.ts";
import type { Id, OpeningKind } from "./names.d.ts";
import type { Light } from "./property.d.ts";

/** A window or a door: a wall item with a size. Its mesh is under its id. */
export interface OpeningValues {
  readonly kind: "opening";
  readonly opening: OpeningKind;
  readonly part: Id;
  readonly edge: Id;
  readonly offset: number;
  readonly width: number;
  readonly height: number;
  /** Metres from the wall's foot under it, at its highest, to its lower side. */
  readonly sill: number;
  /** Its night light; none on a garage door, which has no glass. */
  readonly light?: Light;
  /** Its lower corner at the edge's start side, on the wall; none where its wall is gone. */
  readonly at?: Position;
  /** The level direction its wall runs, one long: to the right seen from outside. */
  readonly along?: Flat;
  readonly needsNewPlace: boolean;
}
