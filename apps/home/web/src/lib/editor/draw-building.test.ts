/// <reference types="bun" />
// Gebäude zeichnen's value box (ADR 31, amended 2026-12-02): each step's length shows beside the
// pointer, and a typed one is exact; a value typed back as shown keeps the exact one. Its clicks
// are in `editor.test.ts`, its snapping in `rectangle-snap.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { cornersOf, fieldsOf, placingOf, rounded } from "./draw-building.harness.ts";
import { aimed, bench, clickOn, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";

test("Gebäude zeichnen's value box shows each step's length and takes typed ones exactly", () => {
  const { editor, engine } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  aimed(editor, "move", [0, -4]);

  // North: no degrees from north.
  expect(fieldsOf(editor)).toEqual([
    ["length", 4],
    ["direction", 0],
  ]);

  // Six metres east.
  editor.type([6, 90]);

  expect(editor.view.waits).toBe("depth");

  aimed(editor, "move", [3, 2]);

  expect(fieldsOf(editor)).toEqual([["depth", 2]]);

  editor.type([4.5]);

  // South of the wall, where the pointer is.
  expect(cornersOf(engine)).toEqual(["0,0", "0,4.5", "6,0", "6,4.5"]);
});

test("Gebäude zeichnen keeps a direction shown rounded and typed back untouched exact", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  aimed(editor, "move", [3, 4]);

  const direction = editor.view.values?.fields[1]?.value ?? NaN;

  // As the box sends it: the length typed, the direction as shown, to a tenth.
  editor.type([10, Math.round(direction * 10) / 10]);
  aimed(editor, "move", [-1, 1]);
  editor.type([2]);

  expect(placingOf(applied(calls)[0])).toMatchObject({
    width: 10,
    turn: rounded((Math.atan2(4, 3) * 180) / Math.PI),
  });
});
