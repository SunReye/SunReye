/// <reference types="bun" />
// The free drawing tools say what each step waits for (ADR 31, amended 2026-12-02): Line and
// Fence, a point; Roof from lines, a line to pick and then lines to mark. Gebäude zeichnen's are
// in `editor.test.ts`.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the view's rows hold components. */
import { expect, test } from "bun:test";
import { railOf } from "../../../../../../packages/builder/src/editor/rail-groups.ts";
import { aimed, bench, clickAt, clickOn, documentOf, key } from "./editor.harness.ts";

const TRACED = documentOf({
  op: "drawLine",
  points: [
    [-5, -4],
    [5, -4],
    [5, 4],
    [-5, 4],
    [-5, -4],
  ],
});

test("in Line the status waits for the first point, then for the next, through moves and Esc", () => {
  const { editor } = bench();

  editor.act("line");

  expect(editor.view.waits).toBe("point");

  aimed(editor, "move", [3, 3]);

  expect(editor.view.waits).toBe("point");

  clickOn(editor, [0, 0]);

  expect(editor.view.waits).toBe("onward");

  aimed(editor, "move", [3, 3]);

  expect(editor.view.waits).toBe("onward");

  clickOn(editor, [4, 0]);

  expect(editor.view.waits).toBe("onward");

  key(editor, "Escape");

  expect(editor.view.waits).toBe("point");

  key(editor, "Escape");

  expect(editor.view.waits).toBeUndefined();
});

test("in Fence the status waits for a point as Line's does", () => {
  const { editor } = bench();

  editor.act("fence");

  expect(editor.view.waits).toBe("point");

  clickOn(editor, [0, 0]);

  expect(editor.view.waits).toBe("onward");

  clickOn(editor, [4, 0]);

  expect(editor.view.waits).toBe("onward");

  key(editor, "Escape");

  expect(editor.view.waits).toBe("point");
});

test("in Roof from lines the status waits for an outline, then for lines to mark", () => {
  const { editor } = bench(TRACED);

  key(editor, "f");

  expect(editor.view.waits).toBe("outline");

  clickOn(editor, [0, 4]);

  expect(editor.view.waits).toBe("marking");

  key(editor, "Escape");

  expect(editor.view.waits).toBe("outline");
});

test("the free tools are on no rail, and their keys still choose them", () => {
  const { editor } = bench();

  const railed = railOf(editor.view)
    .flat()
    .map(({ mode }) => mode);

  expect(railed).toContain("rectangle");
  expect(railed).not.toContain("line");
  expect(railed).not.toContain("roofFromLines");
  expect(editor.view.modes).toContain("line");
  expect(editor.view.modes).toContain("roofFromLines");
  expect(key(editor, "l")).toBe(true);
  expect(editor.view.mode).toBe("line");
  expect(key(editor, "f")).toBe(true);
  expect(editor.view.mode).toBe("roofFromLines");
});

test("in Line a right click offers Dach aus Linien, which chooses Roof from lines", () => {
  const { editor } = bench(TRACED);

  editor.act("line");
  clickAt(editor, [0, 0, 0], { button: 2 });

  expect(editor.view.menu?.items.map(({ action }) => action)).toEqual(["roofFromLines"]);

  editor.act("roofFromLines", "menu");

  expect(editor.view.mode).toBe("roofFromLines");
});
