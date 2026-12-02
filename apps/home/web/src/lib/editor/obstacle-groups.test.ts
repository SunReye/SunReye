/// <reference types="bun" />
// Obstacles edited as one group (ADR 31, ADR 35 *Obstacles*, story 168): picked together on the
// Surroundings level, moved in one drag and one undo step. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer, saved } from "./editor.harness.ts";
import { GABLE, ROOF } from "./chimneys.harness.ts";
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

/** A second box west of the house, nearer the camera than the first: 14. */
const BOX_NEAR: Operation = {
  op: "add",
  object: { kind: "obstacle", obstacle: { kind: "box" } },
  place: { ground: [-8, 5.5] },
};

/** A place on the second box's top. */
const ON_BOX_NEAR = [-8, 2, 5.5] as const;

/** Each box's corner, to the micrometre. */
function cornersOf(engine: ReturnType<typeof bench>["engine"]): number[][] {
  const reading = engine.read([ROOF.first, ROOF.first + 1]);

  if ("refused" in reading) return [];

  return [ROOF.first, ROOF.first + 1].map((id) => {
    const box = reading.derived.get(id);

    return box?.kind === "obstacle" && box.obstacle.kind === "box"
      ? box.obstacle.corner.map((value) => micro(value))
      : [];
  });
}

test("in Move two obstacles picked together move as one group in one undo step", () => {
  const { editor, engine } = bench(documentOf(GABLE, BOX, BOX_NEAR));
  const before = saved(engine);

  editor.act("level.surroundings");
  clickAt(editor, ON_BOX);
  clickAt(editor, ON_BOX_NEAR, { held: { shift: true } });

  expect(editor.view.selection).toEqual([ROOF.first, ROOF.first + 1]);

  key(editor, "m");
  pointer(editor, "up", dragArrow(editor, "x", [1, 2]));

  // Each box's corner from x = -10 to -8.
  expect(cornersOf(engine)).toEqual([
    [-8, 7.5],
    [-8, 5],
  ]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before);
});
