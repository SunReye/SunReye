/// <reference types="bun" />
// What the menu leaves to the sheet (ADR 31 *The menu*, ADR 35, #1017): Eigenschaften only where
// the inspector is a bottom sheet; Ertrag opens no menu beside the canvas, and on a sheet a long
// press pulls it up. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf } from "./editor.harness.ts";
import { ON } from "./levels.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const RIGHT = { button: 2 } as const;

/** The house with a module field, the editor on `level`; its inspector a sheet where `sheeted`. */
function onLevel(level: "modules" | "ertrag", sheeted: boolean) {
  const opened = bench(documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5])), {
    sheeted: () => sheeted,
  });

  opened.editor.act(level === "modules" ? "level.modules" : "level.ertrag");

  return opened;
}

test("in Select the menu of a module offers Eigenschaften only where the inspector is a sheet", () => {
  for (const [sheeted, expected] of [
    [false, false],
    [true, true],
  ] as const) {
    const { editor } = onLevel("modules", sheeted);

    clickAt(editor, ON.module, RIGHT);

    const offered = editor.view.menu?.items.map(({ action }) => action) ?? [];

    expect([sheeted, offered.includes("properties")]).toEqual([sheeted, expected]);
    expect(offered).toContain("move");
  }
});

test("in Select a right click in Ertrag opens no menu beside the canvas", () => {
  const { editor } = onLevel("ertrag", false);

  clickAt(editor, ON.module, RIGHT);

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.properties).toBeUndefined();
});

test("in Select a long press in Ertrag on a sheet pulls the sheet up, with no menu", () => {
  const { editor } = onLevel("ertrag", true);

  clickAt(editor, ON.module, RIGHT);

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.properties).toHaveLength(1);
});

test("in Select a menu left with nothing to offer is closed, so that Esc has no menu to take back", () => {
  const { editor } = onLevel("ertrag", false);

  clickAt(editor, ON.module, RIGHT);
  clickAt(editor, ON.module);

  expect(editor.view.selection).toHaveLength(1);
  expect(editor.view.menu).toBeUndefined();
});
