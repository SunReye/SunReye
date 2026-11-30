/// <reference types="bun" />
// The rail's availability (ADR 31, #966): a mode the selection cannot take is greyed with the
// menu's reason, and its key chooses nothing. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { EDIT_POINTS } from "../../../../../../packages/builder/src/editor/filter.ts";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";
import { A, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";

test("in Select the rail greys what the selection cannot take, with the menu's reason", () => {
  const { editor } = bench(twoHouses());

  expect(editor.view.unavailable).toEqual({});

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });

  expect(editor.view.unavailable).toEqual({ resize: "one_object", [EDIT_POINTS]: "one_object" });

  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.unavailable).toEqual({});
});

test("in Select in Module a roof face greys Move, Rotate and Resize, and their keys choose nothing", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([2, 6.5])));

  editor.filter("module");
  // The south face, clear of the module.
  clickAt(editor, [7, 4.5, 6.5]);

  expect(editor.view.unavailable).toEqual({
    move: "wrong_kind",
    rotate: "wrong_kind",
    resize: "wrong_kind",
  });

  key(editor, "m");

  expect(editor.view.mode).toBe("select");

  // A module takes Move and Rotate, not Resize: a field is sized.
  clickAt(editor, [2.5, 4.5, 6.5]);

  expect(editor.view.unavailable).toEqual({ resize: "wrong_kind" });

  key(editor, "m");

  expect(editor.view.mode).toBe("move");
});
