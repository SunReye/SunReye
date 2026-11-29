// The gabled house of the chimney tests with a roof window and existing PV (#949): its south face
// 11 falls from the ridge at z = 0, 6 m high, over its wall at z = 4, 3 m high; the roof over it is
// `6 − 0.75 z` high, and a length of 1 m on it is 0.8 m seen from above.
import type { Operation } from "@sunreye/scene";
import { GABLE } from "./chimneys.harness.ts";
import { documentOf } from "./editor.harness.ts";

/** A roof window in its usual size, 0.78 m by 1.18 m on the roof, about x 0, z 2 on the south face:
 * element 13. */
const WINDOW: Operation = {
  op: "add",
  object: { kind: "roofWindow" },
  place: { part: 2, face: 11, centre: [0, 2] },
};

/** Existing PV 2 m wide and 2 m long on the roof, about x −3, z 2 on the south face. */
const FIELD: Operation = {
  op: "add",
  object: { kind: "existingPv", width: 2, length: 2 },
  place: { part: 2, face: 11, centre: [-3, 2] },
};

/** The house with a window, item 13, then `more`. */
export const windowed = (...more: readonly Operation[]): string =>
  documentOf(GABLE, WINDOW, ...more);

/** The house with existing PV, item 13, then `more`. */
export const fielded = (...more: readonly Operation[]): string => documentOf(GABLE, FIELD, ...more);

/** A place on the window's pane, on the existing PV, and on the south face clear of both. */
export const ON_PANE = [0.1, 4.425, 2.1] as const;
export const ON_FIELD = [-3, 4.5, 2] as const;
export const ON_ROOF = [2, 4.5, 2] as const;
