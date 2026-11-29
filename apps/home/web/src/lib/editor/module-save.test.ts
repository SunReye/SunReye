/// <reference types="bun" />
// Save with a module that needs a new place (ADR 34, #958): the editor writes nothing, says why
// and selects the modules it names; the core refuses the same document.
import { expect, test } from "bun:test";
import { bench, documentOf } from "./editor.harness.ts";
import { ROOF, row, SOUTH, TYPED } from "./modules.harness.ts";

test("in Select Save with a module that needs a new place asks the store nothing and names it", () => {
  // Module 15 of field 14; a 3 m setback leaves it off the free roof.
  const { editor, asked } = bench(
    documentOf(ROOF, TYPED, row([5, 6.5]), {
      op: "set",
      ids: [SOUTH],
      property: "setback",
      value: 3,
    }),
  );

  editor.act("save");

  expect(asked).toHaveLength(0);
  expect(editor.view).toMatchObject({
    saving: false,
    unkept: { problem: "layout.module-place" },
    selection: [15],
  });
});
