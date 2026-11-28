/// <reference types="bun" />
// Rectangle's corners snap (ADR 31 *Snapping*, #938): to the points, middles and edges of what is
// drawn, named beside the pointer; Alt held or Snap off, they stay where the pointer is.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimed, bench, clickOn, documentOf, key } from "./editor.harness.ts";
import { applied, lastNearby } from "./line.harness.ts";

/** A triangle drawn, open to no chain: three points at places no pointer lands on exactly. */
const TRIANGLE = documentOf({
  op: "drawLine",
  points: [
    [1.234_567, -2.345_678],
    [5.111_111, -2.345_678],
    [5.111_111, -6.222_222],
    [1.234_567, -2.345_678],
  ],
});

test("in Rectangle both corners near a point drawn are exactly its place, and name the snap", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [1.3, -2.3]);

  expect(editor.view.snap?.name).toBe("point");

  clickOn(editor, [1.3, -2.3]);
  aimed(editor, "move", [5.15, -6.2]);

  expect(editor.view.snap?.name).toBe("point");
  // The rectangle drawn on shows the snapped corner.
  expect(editor.view.rectangle).toEqual({
    from: [1.234_567, -2.345_678],
    to: [5.111_111, -6.222_222],
  });

  clickOn(editor, [5.15, -6.2]);

  expect(applied(calls)).toEqual([
    {
      op: "drawRectangle",
      corners: [
        [1.234_567, -2.345_678],
        [5.111_111, -6.222_222],
      ],
      eaveHeight: 3,
    },
  ]);
  expect(editor.view.snap).toBeUndefined();
});

test("in Rectangle a corner near the middle of a line drawn snaps to it", () => {
  const { editor } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [3.2, -2.4]);

  expect(editor.view.snap?.name).toBe("midpoint");
  expect(editor.view.rectangle).toBeUndefined();

  clickOn(editor, [3.2, -2.4]);
  aimed(editor, "move", [9, -9]);

  expect(editor.view.rectangle?.from[0]).toBeCloseTo((1.234_567 + 5.111_111) / 2, 9);
  expect(editor.view.rectangle?.from[1]).toBe(-2.345_678);
});

test("in Rectangle Alt held places the corners where the pointer is and asks for no candidates", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [1.3, -2.3], { held: { alt: true } });

  expect(editor.view.snap).toBeUndefined();

  clickOn(editor, [1.3, -2.3], { held: { alt: true } });
  clickOn(editor, [5.15, -6.2], { held: { alt: true } });

  expect(applied(calls)).toEqual([
    {
      op: "drawRectangle",
      corners: [
        [expect.closeTo(1.3, 9), expect.closeTo(-2.3, 9)],
        [expect.closeTo(5.15, 9), expect.closeTo(-6.2, 9)],
      ],
      eaveHeight: 3,
    },
  ]);
  expect(lastNearby(calls)).toBeUndefined();
});

test("in Rectangle, with Snap off, the corners are where the pointer is", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  editor.act("snap");
  clickOn(editor, [1.3, -2.3]);
  clickOn(editor, [5.15, -6.2]);

  expect(applied(calls)[0]).toMatchObject({
    corners: [[expect.closeTo(1.3, 9), expect.closeTo(-2.3, 9)], expect.anything()],
  });
  expect(lastNearby(calls)).toBeUndefined();
});

test("in Rectangle a thin rectangle is not collapsed by an angle snap", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  // 1.2° off the first corner's east axis: a thin rectangle, as drawn.
  clickOn(editor, [20, -0.4]);

  expect(applied(calls)).toEqual([
    {
      op: "drawRectangle",
      corners: [
        [expect.closeTo(0, 9), expect.closeTo(0, 9)],
        [expect.closeTo(20, 9), expect.closeTo(-0.4, 9)],
      ],
      eaveHeight: 3,
    },
  ]);
});
