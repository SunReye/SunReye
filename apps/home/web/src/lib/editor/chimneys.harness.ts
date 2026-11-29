// A house with a roof chimney for the chimney tests (#948): the gabled house round the origin,
// its south face 11 falling from the ridge at z = 0, 6 m high, over its wall at z = 4, 3 m high,
// to its eave 0.5 m further: the roof over it is `6 − 0.75 z` high.
import type { Operation } from "@sunreye/scene";
import { documentOf } from "./editor.harness.ts";

export const GABLE: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [-5, -4],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 6,
};

/** The house's building, part, faces, and the first item added. */
export const ROOF = { building: 1, part: 2, south: 11, north: 12, first: 13 } as const;

/** A roof chimney in its usual size, 0.6 m by 0.6 m and 1 m high, about x 0, z 2 on the south
 * face: its top is level at 5.725 m. */
const CHIMNEY: Operation = {
  op: "add",
  object: { kind: "roofChimney" },
  place: { part: 2, face: 11, centre: [0, 2] },
};

/** The gabled house without a chimney. */
export const roofed = (): string => documentOf(GABLE);

/** The gabled house with the chimney, item 13, then `more`. */
export const chimneyed = (...more: readonly Operation[]): string =>
  documentOf(GABLE, CHIMNEY, ...more);

/** A place on the chimney's top, one on the south face away from it, and one near its eave. */
export const ON_TOP = [0.1, 5.725, 2.1] as const;
export const ON_FACE = [-2, 4.5, 2] as const;
export const AT_EAVE = [2, 2.7, 4.4] as const;
