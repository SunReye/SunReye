// The operation that makes a generated building again (ADR 30, *Reshape*), as `crates/scene`
// reads it.

import type { Id, ReadyRoof } from "./names.d.ts";

/** Makes a generated building again with another ready roof, or with its ridge turned a quarter,
 * over the same rectangle: its outline, eave height, name, colours and the items on its walls
 * stay, and so does the pitch of a roof of one pitch where the new one can take it. An item on a
 * wall that goes needs a new place. A module on a roof face that goes is removed in the same
 * step, and the answer warns `modules_removed` with their ids. Refused for a building no ready
 * roof made (`no_ready_roof`), naming it. */
export interface RoofChoice {
  readonly op: "reshape";
  /** A building. */
  readonly building: Id;
  /** The new roof; the building's own where left out. */
  readonly roof?: ReadyRoof;
  /** True turns the ridge, and what stands for one, a quarter: along z where it ran along x, and
   * back. */
  readonly turnRidge?: boolean;
}
