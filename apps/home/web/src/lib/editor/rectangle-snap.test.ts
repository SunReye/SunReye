/// <reference types="bun" />
// Gebäude zeichnen's clicks snap (ADR 31 *Snapping*, #938): to the points, middles and edges of
// what is drawn, named beside the pointer, the wall's end to the ground angles from its start, the
// depth square to the wall; Alt held or Snap off, they stay where the pointer is.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { aimed, bench, clickOn, documentOf, key } from "./editor.harness.ts";
import { outlineOf, placingOf } from "./draw-building.harness.ts";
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

test("in Gebäude zeichnen a wall's ends near points drawn are exactly their places, and name the snap", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [1.3, -2.3]);

  expect(editor.view.snap?.name).toBe("point");

  clickOn(editor, [1.3, -2.3]);
  aimed(editor, "move", [5.15, -2.3]);

  expect(editor.view.snap?.name).toBe("point");
  // The wall drawn on shows the snapped end.
  expect(editor.view.rectangle).toEqual({
    corners: [
      [1.234_567, -2.345_678],
      [5.111_111, -2.345_678],
    ],
  });

  clickOn(editor, [5.15, -2.3]);
  // The depth to the third point: square to the wall, so only how far north it is counts.
  clickOn(editor, [5.15, -6.2]);

  expect(placingOf(applied(calls)[0])).toEqual({
    op: "placeRoof",
    roof: "satteldach",
    corner: [5.111_111, -2.345_678],
    width: 3.876_544,
    depth: 3.876_544,
    eaveHeight: 3,
    pitch: 35,
    turn: 180,
  });
  expect(editor.view.snap).toBeUndefined();
});

test("in Gebäude zeichnen a first corner near the middle of a line drawn snaps to it", () => {
  const { editor } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [3.2, -2.4]);

  expect(editor.view.snap?.name).toBe("midpoint");
  expect(editor.view.rectangle).toBeUndefined();

  clickOn(editor, [3.2, -2.4]);
  aimed(editor, "move", [9, -9]);

  expect(outlineOf(editor)[0]).toEqual([3.172_839, -2.345_678]);
});

test("in Gebäude zeichnen Alt held places each click where the pointer is and asks for no candidates", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  aimed(editor, "move", [1.3, -2.3], { held: { alt: true } });

  expect(editor.view.snap).toBeUndefined();

  clickOn(editor, [1.3, -2.3], { held: { alt: true } });
  clickOn(editor, [5.15, -2.31], { held: { alt: true } });

  expect(outlineOf(editor)[1]).toEqual([5.15, -2.31]);
  expect(lastNearby(calls)).toBeUndefined();
});

test("in Gebäude zeichnen, with Snap off, the clicks are where the pointer is", () => {
  const { editor, calls } = bench(TRIANGLE);

  key(editor, "b");
  editor.act("snap");
  clickOn(editor, [1.3, -2.3]);
  clickOn(editor, [5.15, -2.31]);
  clickOn(editor, [5.15, -6.2]);

  expect(placingOf(applied(calls)[0]).corner).toEqual([5.15, -2.31]);
  expect(lastNearby(calls)).toBeUndefined();
});

test("in Gebäude zeichnen a wall a little off east snaps to east, its length kept along it", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  // 1.2° off east.
  aimed(editor, "move", [20, -0.4]);

  expect(editor.view.snap?.name).toBe("angle");

  clickOn(editor, [20, -0.4]);
  clickOn(editor, [10, 6]);

  expect(placingOf(applied(calls)[0])).toMatchObject({ corner: [0, 0], depth: 6, turn: 0 });
});
