// Flow lines (ADR 34 *The grid object and flow lines*, #984): what the engine derives between the
// objects power runs between, as `crates/scene` gives them.

import type { DeviceEquipmentKind } from "./equipment.d.ts";
import type { Id } from "./names.d.ts";

/** What current a flow line carries: direct, from modules and a hybrid's battery to their
 * inverter, or alternating, to the grid object. */
export type Current = "dc" | "ac";

/** What a flow line runs from: a string, or an equipment object of a kind but the grid object. */
export type FlowSource = "string" | DeviceEquipmentKind;

/** A flow line (ADR 34): derived from the document, never stored, keyed by what it runs from, a
 * string or an equipment object, to an equipment object. Its points, x, y, z, run down a wall,
 * along the ground round every building and up to the other; none where it went. */
export interface FlowLine {
  readonly from: Id;
  readonly to: Id;
  /** What it runs from, and that one's device: a string's is its inverter's. What a host reads its
   * live power by (#985). */
  readonly kind: FlowSource;
  readonly device?: number;
  readonly current: Current;
  readonly points: readonly (readonly [number, number, number])[];
}
