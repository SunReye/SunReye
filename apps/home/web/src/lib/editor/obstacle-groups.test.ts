/// <reference types="bun" />
// Obstacles edited with buildings as one group (ADR 31, ADR 35 *Obstacles*, story 168): picked
// together in Dach, moved in one drag and one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { GABLE, ON_FACE, ROOF } from "./chimneys.harness.ts";
import { micro } from "./resize.harness.ts";
import { dragArrow } from "./transform.harness.ts";

/** A box in its usual size, 4 m along x and 1 m along z, its middle at (-8, 8), west of the
 * gabled house: 13. */
const BOX: Operation = {
  op: "add",
  object: { kind: "obstacle", obstacle: { kind: "box" } },
  place: { ground: [-8, 8] },
};

/** A place on the box's top. */
const ON_BOX = [-8, 2, 8] as const;

/** The box's corner and the house's recipe corner, to the micrometre. */
function cornersOf(engine: ReturnType<typeof bench>["engine"]): number[][] {
  const reading = engine.read([ROOF.building, ROOF.first]);

  if ("refused" in reading) return [];

  const box = reading.derived.get(ROOF.first);
  const point = reading.derived.get(3);
  const boxed = box?.kind === "obstacle" && box.obstacle.kind === "box" ? box.obstacle.corner : [];
  const pointed = point?.kind === "point" ? [point.x, point.z] : [];

  return [boxed, pointed].map((corner) => corner.map((value) => micro(value)));
}

test("in Move a house and an obstacle picked together move as one group in one undo step", () => {
  const { editor, engine } = bench(documentOf(GABLE, BOX));
  const before = saved(engine);

  clickAt(editor, ON_FACE);
  clickAt(editor, ON_BOX, { held: { shift: true } });

  expect(editor.view.selection).toEqual([ROOF.part, ROOF.first]);

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [1, 2]));

  // The box's corner from x = -10 to -8, the house's north-west corner from -5 to -3.
  expect(cornersOf(engine)).toEqual([
    [-8, 7.5],
    [-3, -4],
  ]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});
