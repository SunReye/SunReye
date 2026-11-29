// A house with a balcony for the balcony tests (#947): the gabled house of the opening tests, its
// south wall, edge 8, running east along z = 4 from x = -5, 3 m high under its eave.
import type { Operation } from "@sunreye/scene";
import { documentOf } from "./editor.harness.ts";
import { bare } from "./openings.harness.ts";

const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** A balcony in its usual size on the south wall, balcony 13: from x = -3 to x = 0, its floor
 * 2.8 m up, 1.2 m out to z = 5.2, its railing 1 m high. */
const BALCONY: Operation = {
  op: "add",
  object: { kind: "balcony" },
  place: { part: 2, edge: 8, offset: 2 },
};

/** The gabled house with the balcony, then `more`. */
export const balconied = (...more: readonly Operation[]): string =>
  documentOf(GABLE, BALCONY, ...more);

export { bare };

/** A place on the front of the balcony's slab, and on its railing's front. */
export const ON_SLAB = [-1.5, 2.7, 5.2] as const;
export const ON_RAILING = [-1.5, 3.3, 5.2] as const;
