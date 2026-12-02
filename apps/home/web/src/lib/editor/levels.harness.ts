// One scene with an object of every level, for the tests of picking across levels (ADR 31, #1018):
// the gabled house of the module tests (building 1, part 2, south face 11, a module field 14 of
// modules 15 and 16 on it), a box on the ground (17) and an inverter on its south wall (18).
import type { Operation } from "@sunreye/scene";
import type { Level } from "../../../../../../packages/builder/src/editor/levels.ts";
import { bench, documentOf, type Bench } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

export const THE = { part: 2, face: 11, field: 14, module: 15, box: 17, inverter: 18 } as const;

/** Places seen from the opening camera: a module, bare roof beside it, a wall, the box's top and
 * the inverter. */
export const ON = {
  module: [2.5, 4.5, 6.5],
  roof: [5, 4.5, 6.5],
  wall: [2, 1.5, 8],
  box: [-8, 2, 8],
  inverter: [5.25, 1.5, 8.3],
} as const satisfies Record<string, readonly [number, number, number]>;

const BOX: Operation = {
  op: "add",
  object: { kind: "obstacle", obstacle: { kind: "box" } },
  place: { ground: [-8, 8] },
};

const INVERTER: Operation = {
  op: "add",
  object: { kind: "equipment", equipment: "inverter", device: 7 },
  place: { part: 2, edge: 8, offset: 5 },
};

/** An editor on the scene, on `level`. */
export function onLevel(level: Level): Bench {
  const opened = bench(documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5]), BOX, INVERTER), {
    plant: [{ id: 7, name: "Deye SUN-10K", kinds: ["inverter"] }],
  });

  opened.editor.act(`level.${level}`);

  return opened;
}
