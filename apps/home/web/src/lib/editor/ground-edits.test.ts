/// <reference types="bun" />
// Ground surfaces, fences and car places edited (#951, ADR 35, ADR 31): Resize's handles size a
// surface's width and depth, a car place's width and length and a fence's height, each kept at
// its corner; the inspector types them and the middle's place; Edit shape moves, inserts and
// deletes a fence's points. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Derived, Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, pointer } from "./editor.harness.ts";
import { dragHandle, handleOn, micro, standing } from "./resize.harness.ts";
import { fieldsOf } from "./transform.harness.ts";

const LAWN: Operation = {
  op: "add",
  object: { kind: "groundSurface" },
  place: { ground: [-8, 8] },
};

const PLACE: Operation = { op: "add", object: { kind: "carPlace" }, place: { ground: [-8, 8] } };

/** A fence from (-2.5, -8) to (2.5, -8): 1, its points 2 and 3, its line 4. */
const FENCE: Operation = { op: "add", object: { kind: "fence" }, place: { ground: [0, -8] } };

/** What the engine reads of `id`. */
function valueOf(engine: ReturnType<typeof bench>["engine"], id: number): Derived | undefined {
  const reading = engine.read([id]);

  return "refused" in reading ? undefined : reading.derived.get(id);
}

test("in Resize a ground surface's handles size its width and depth, its corner kept", () => {
  const { editor, engine } = bench(documentOf(LAWN));

  clickAt(editor, [-8, 0.01, 8]);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["obstacleWidth", 1],
    ["obstacleDepth", 1],
  ]);

  pointer(editor, "up", dragHandle(editor, "obstacleWidth", 1, [[1, 0, 0]]));

  expect(fieldsOf(editor)).toEqual([["width", 6]]);

  pointer(editor, "up", dragHandle(editor, "obstacleDepth", 1, [[0, 0, -1]]));

  const value = valueOf(engine, 1);

  const surface = value?.kind === "groundSurface" ? value.surface : undefined;

  expect(
    [surface?.corner.map(micro), surface?.width, surface?.depth].map((n) =>
      Array.isArray(n) ? n : micro(n ?? Number.NaN),
    ),
  ).toEqual([[-10.5, 5.5], 6, 4]);
});

test("in Resize a car place's handles size its width and length, and a fence's its height", () => {
  const { editor, engine } = bench(documentOf(PLACE, FENCE));

  clickAt(editor, [-8, 0.02, 8]);
  key(editor, "s");

  expect(standing(editor)).toEqual([
    ["obstacleWidth", 1],
    ["obstacleLength", 1],
  ]);

  pointer(editor, "up", dragHandle(editor, "obstacleLength", 1, [[0, 0, 1]]));

  const place = valueOf(engine, 1);

  expect(place?.kind === "carPlace" ? micro(place.place.length) : undefined).toBe(6);

  key(editor, "escape");
  clickAt(editor, [0, 1, -8]);
  key(editor, "s");

  expect(standing(editor)).toEqual([["obstacleHeight", 2]]);
  const top = editor.view.handles.find((handle) => handle.handle === "obstacleHeight");

  expect(top !== undefined && "at" in top ? top.at : undefined).toEqual([0, 1.2, -8]);
});

test("in Select a ground item's sizes and middle are typed in the inspector, each one undo step", () => {
  const { editor, engine } = bench(documentOf(PLACE, FENCE));

  clickAt(editor, [-8, 0.02, 8]);

  expect(editor.view.measured).toEqual({ id: 1, east: -8, south: 8 });

  editor.enter({ id: 1, field: "obstacleWidth", value: 3 });
  editor.enter({ id: 1, field: "east", value: -6 });

  const place = valueOf(engine, 1);

  expect(place?.kind === "carPlace" ? place.place : undefined).toMatchObject({
    corner: [-7.5, 5.5],
    width: 3,
  });

  key(editor, "z", { ctrl: true });

  clickAt(editor, [0, 1, -8]);
  editor.enter({ id: 2, field: "obstacleHeight", value: 2 });

  const fence = valueOf(engine, 2);

  expect(fence?.kind === "fence" ? fence.fence.height : undefined).toBe(2);
});

test("in Edit shape a fence's points and line are handles; a point is dragged, a point inserted and deleted", () => {
  const { editor, engine } = bench(documentOf(FENCE));

  clickAt(editor, [0, 1, -8]);
  key(editor, "e");

  expect(standing(editor)).toEqual([
    ["line", 4],
    ["point", 2],
    ["point", 3],
  ]);

  pointer(editor, "up", dragHandle(editor, "point", 3, [[0, 0, 2]]));

  const moved = valueOf(engine, 1);

  expect(
    moved?.kind === "fence" ? moved.fence.points.map(({ x, z }) => [micro(x), micro(z)]) : [],
  ).toEqual([
    [-2.5, -8],
    [2.5, -6],
  ]);

  // A right click on the line inserts a point where it was pressed.
  const { from, to } = handleOn(editor, "line", 4);
  const middle = [(from[0] + to[0]) / 2, from[1], (from[2] + to[2]) / 2] as const;

  clickAt(editor, middle, { button: 2 });
  editor.act("insertPoint", "menu");

  const inserted = valueOf(engine, 1);

  expect(inserted?.kind === "fence" ? inserted.fence.points.length : 0).toBe(3);

  clickAt(editor, [2.5, 0, -6], { button: 2 });
  editor.act("delete", "menu");

  const deleted = valueOf(engine, 1);

  expect(deleted?.kind === "fence" ? deleted.fence.points.length : 0).toBe(2);
});
