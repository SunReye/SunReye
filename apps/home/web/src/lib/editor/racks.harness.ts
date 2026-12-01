// A level roof to rack modules on (ADR 35 *Racks*, #987): a Flachdach 10 m by 8 m, 3 m high,
// building 1, part 2, its face 11 reaching 30 cm past its walls; module type 12, and a rack field
// of the usual recipe, item 13, two rows of four portrait modules, 14 to 21, from x 2.7 to 7.3 and
// z 1.845 to 6.155.
import type { Operation } from "@sunreye/scene";
import { documentOf } from "./editor.harness.ts";
import { TYPED } from "./modules.harness.ts";

const FLAT: Operation = {
  op: "placeRoof",
  roof: "flachdach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 7,
};

export const RACKED = { building: 1, part: 2, face: 11, type: 12, rack: 13, module: 14 } as const;

/** The usual rack field about x 5, z 4. */
const RACK: Operation = {
  op: "add",
  object: { kind: "rackField" },
  place: { part: 2, face: 11, centre: [5, 4] },
};

/** A rack field of the usual recipe on the ground, its middle at x 20, z 4: the same ids, its
 * front row's first module's place 14.5 m east of the roof rack's. */
const GARDEN: Operation = {
  op: "add",
  object: { kind: "rackField" },
  place: { ground: [20, 4] },
};

/** The Flachdach with module type 12, then `more`. */
export const flat = (...more: readonly Operation[]): string => documentOf(FLAT, TYPED, ...more);

/** The Flachdach with the rack field, item 13, then `more`. */
export const racked = (...more: readonly Operation[]): string => flat(RACK, ...more);

/** The Flachdach with the rack field on the ground, item 13, then `more`. */
export const gardened = (...more: readonly Operation[]): string => flat(GARDEN, ...more);

/** The face's middle, where the usual rack field has room, and a place on the rack's front row's
 * first module, up its slope from the face. */
export const ON_FLAT = [5, 3, 4] as const;
export const ON_RACK = [3.2, 3.2, 5.6] as const;

/** A place on the ground rack's front row's first module. */
export const ON_GARDEN_RACK = [18.27, 0.2, 5.3] as const;
