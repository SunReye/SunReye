/// <reference types="bun" />
// Move's free drag and Edit shape's point drag snap (ADR 31 *Snapping*, #938): the place that is
// grabbed, or the point's new place, goes to the points, middles and lines in reach; Alt held or
// Snap off, it stays where the pointer is. Rotate's snap is `transform.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { bench, clickAt, documentOf, key, pointer } from "./editor.harness.ts";
import { dragHandle, handleOn } from "./resize.harness.ts";
import { GABLED, ON_GABLED } from "./shapes.harness.ts";
import { dragFree } from "./transform.harness.ts";
import { lastNearby } from "./line.harness.ts";

/** A triangle drawn at places no pointer lands on exactly. */
const TRIANGLE: readonly Operation[] = [
  {
    op: "drawLine",
    points: [
      [3.123_456, -3.5],
      [4.5, -3.5],
      [4.5, -6.25],
      [3.123_456, -3.5],
    ],
  },
];

/** House A (round the origin, building 1, part 2, 4 × 3 m) and the triangle. */
const HOUSE: Operation = {
  op: "drawRectangle",
  corners: [
    [-2, 2],
    [2, -1],
  ],
  eaveHeight: 3,
};

const ON_ROOF = [0, 3, 0.5] as const;

/** The operations previewed, in order. */
const previewed = (calls: readonly Call[]): Operation[] =>
  calls.flatMap((call) => (call.name === "preview" ? [call.args[0]] : []));

/** House A selected in Move, its free handle's centre. */
function moving(): ReturnType<typeof bench> & { readonly at: readonly [number, number] } {
  const made = bench(documentOf(HOUSE, ...TRIANGLE));

  clickAt(made.editor, ON_ROOF);
  key(made.editor, "m");

  const free = made.editor.view.handles.find(({ handle }) => handle === "free");

  if (free?.handle !== "free") throw new TypeError("no free handle");

  made.calls.length = 0;

  return { ...made, at: [free.at[0], free.at[2]] };
}

test("in Move the free drag snaps the grabbed place to a point and names the snap", () => {
  const { editor, calls, at } = moving();

  // The pointer ends near the triangle's first point.
  dragFree(editor, [[3.2 - at[0], -3.45 - at[1]]]);

  expect(editor.view.snap?.name).toBe("point");

  const [moved] = previewed(calls);

  expect(moved).toMatchObject({
    op: "move",
    offset: [expect.closeTo(3.123_456 - at[0], 9), expect.closeTo(-3.5 - at[1], 9)],
  });
  // The value box shows the snapped offset.
  const [distance] = editor.view.values?.fields ?? [];

  expect(distance?.value).toBeCloseTo(Math.hypot(3.123_456 - at[0], -3.5 - at[1]), 9);
});

test("in Move Alt held, or Snap off, the grabbed place stays where the pointer is", () => {
  for (const off of ["alt", "toggle"] as const) {
    const { editor, calls, at } = moving();

    if (off === "toggle") editor.act("snap");

    dragFree(editor, [[3.2 - at[0], -3.45 - at[1]]], { held: { alt: off === "alt" } });

    expect(editor.view.snap).toBeUndefined();
    expect(previewed(calls)[0]).toMatchObject({
      offset: [expect.closeTo(3.2 - at[0], 9), expect.closeTo(-3.45 - at[1], 9)],
    });
    expect(lastNearby(calls)).toBeUndefined();
  }
});

test("in Move a drag away from every candidate is free", () => {
  const { editor, calls, at } = moving();

  dragFree(editor, [[-6 - at[0], 6 - at[1]]]);

  expect(editor.view.snap).toBeUndefined();
  expect(previewed(calls)[0]).toMatchObject({
    offset: [expect.closeTo(-6 - at[0], 9), expect.closeTo(6 - at[1], 9)],
  });
});

/** The gabled house and the triangle, its south-east corner (point 5) selected in Edit shape. */
function editPoints(): ReturnType<typeof bench> {
  const made = bench(
    documentOf(
      {
        op: "placeRoof",
        roof: "satteldach",
        corner: [-5, -4],
        width: 10,
        depth: 8,
        eaveHeight: 3,
        top: 6,
      },
      {
        op: "drawLine",
        points: [
          [7.654_321, 4.5],
          [9, 4.5],
          [9, 7],
          [7.654_321, 4.5],
        ],
      },
    ),
  );

  clickAt(made.editor, ON_GABLED);
  key(made.editor, "e");
  made.calls.length = 0;

  return made;
}

test("in Edit shape a point's drag snaps its new place to a point, handed on exactly", () => {
  const { editor, calls } = editPoints();

  // The corner (5, 4) ends 2.7 m east and 0.45 m south: near the drawn point.
  dragHandle(editor, "point", 5, [[2.7, 0, 0.45]]);

  expect(editor.view.snap?.name).toBe("point");
  expect(previewed(calls)[0]).toEqual({ op: "movePoint", point: 5, to: [7.654_321, 4.5] });
});

test("in Edit shape a point's drag never snaps to the point itself or its own edges", () => {
  const { editor, calls } = editPoints();

  // 0.2 m east and south of where the corner stands: in reach of its old place and its walls.
  dragHandle(editor, "point", 5, [[0.2, 0, 0.2]]);

  expect(editor.view.snap).toBeUndefined();
  expect(previewed(calls)[0]).toMatchObject({
    op: "movePoint",
    point: 5,
    to: [expect.closeTo(5.2, 9), expect.closeTo(4.2, 9)],
  });
});

test("in Edit shape Alt held, or Snap off, a point's drag lands where the pointer is", () => {
  for (const off of ["alt", "toggle"] as const) {
    const { editor, calls } = editPoints();

    if (off === "toggle") editor.act("snap");

    dragHandle(editor, "point", 5, [[2.7, 0, 0.45]], { held: { alt: off === "alt" } });

    expect(editor.view.snap).toBeUndefined();
    expect(previewed(calls)[0]).toMatchObject({
      to: [expect.closeTo(7.7, 9), expect.closeTo(4.45, 9)],
    });
    expect(lastNearby(calls)).toBeUndefined();
  }
});

test("in Edit shape an edge's drag stays free", () => {
  const { editor, calls } = editPoints();

  dragHandle(editor, "line", GABLED.east, [[2.7, 0, 0.45]]);

  expect(editor.view.snap).toBeUndefined();
  expect(lastNearby(calls)).toBeUndefined();
  expect(handleOn(editor, "line", GABLED.east)).toBeDefined();
  pointer(editor, "up", [0, 0]);
});
