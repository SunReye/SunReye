/// <reference types="bun" />
// Save with a module that needs a new place (ADR 34, #958): the editor writes nothing, says why
// and selects the modules it names; the core refuses the same document.
import { expect, test } from "bun:test";
import { answered, bench, documentOf, KEPT } from "./editor.harness.ts";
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
    unkept: { problem: "layout.module-place", modules: [15] },
    misplaced: [{ face: SOUTH, number: 1, modules: 1 }],
    selection: [15],
  });
});

test("in Select a Save the core refuses for its modules' place names and selects them", async () => {
  const { editor, asked } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.enter({ ids: [SOUTH], property: "setback", value: 0.4 });
  editor.act("save");
  asked[0]?.answer({ problem: "layout.module-place", modules: [15] });
  await answered(editor);

  expect(editor.view).toMatchObject({
    unkept: { problem: "layout.module-place", modules: [15] },
    misplaced: [{ face: SOUTH, number: 1, modules: 1 }],
    selection: [15],
  });
});

test("in Select a Save refused for a module's place replaces what the last Save kept", async () => {
  const { editor, asked } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.enter({ ids: [SOUTH], property: "setback", value: 0.4 });
  editor.act("save");
  asked[0]?.answer(KEPT);
  await answered(editor);
  editor.enter({ ids: [SOUTH], property: "setback", value: 3 });
  editor.act("save");

  expect(editor.view.kept).toBeUndefined();
  expect(editor.view.unkept).toEqual({ problem: "layout.module-place", modules: [15] });
});
