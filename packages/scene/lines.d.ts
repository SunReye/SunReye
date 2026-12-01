// Flow lines (ADR 34 *The grid object and flow lines*, #984): what the engine derives between the
// objects power runs between, as `crates/scene` gives them.

import type { Id } from "./names.d.ts";

/** What current a flow line carries: direct, from modules and a hybrid's battery to their
 * inverter, or alternating, to the grid object. */
export type Current = "dc" | "ac";

/** A flow line (ADR 34): derived from the document, never stored, keyed by what it runs from, a
 * string or an equipment object, to an equipment object. Its points, x, y, z, run down a wall,
 * along the ground round every building and up to the other; none where it went. */
export interface FlowLine {
  readonly from: Id;
  readonly to: Id;
  readonly current: Current;
  readonly points: readonly (readonly [number, number, number])[];
}
