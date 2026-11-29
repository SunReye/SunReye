// A roof to lay modules on (ADR 34, #957): a Satteldach whose south face is 11, and one module
// type, 13, added to it.
import type { Datasheet, Operation } from "@sunreye/scene";

export const DATASHEET: Datasheet = {
  name: "AIKO-A440-MAH54Db",
  pmax: 440,
  vmp: 34.38,
  imp: 12.8,
  voc: 40.82,
  isc: 13.92,
  powerCoefficient: -0.26,
  voltageCoefficient: -0.22,
  currentCoefficient: 0.05,
  width: 1.134,
  height: 1.757,
  bypassDiodes: 3,
};

/** A Satteldach 10 m by 8 m: building 1, part 2, its south face 11 and its north face 12. */
export const ROOF: Operation = {
  op: "placeRoof",
  roof: "satteldach",
  corner: [0, 0],
  width: 10,
  depth: 8,
  eaveHeight: 3,
  top: 7,
};

export const SOUTH = 11;

export const TYPED: Operation = { op: "addType", type: { kind: "module", ...DATASHEET } };

/** A row on the south face from `start` to `end`, x and z, portrait. */
export const row = (start: readonly [number, number], end = start): Operation => ({
  op: "layRow",
  face: SOUTH,
  start,
  end,
  orientation: "portrait",
});
