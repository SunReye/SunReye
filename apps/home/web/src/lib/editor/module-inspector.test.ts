/// <reference types="bun" />
// Modules in the inspector (ADR 31 *Lists*, ADR 35, #957): the Modules level lists each face's
// module field under its building; a module picked is titled so. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { titlesOf } from "../../../../../../packages/builder/src/editor/row-words.ts";
import { bench, clickAt, documentOf } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

/** A typed roof with a row of two modules, 15 and 16, in field 14 on the south face. */
const laid = (): string => documentOf(ROOF, TYPED, row([2, 6.5], [3.5, 6.5]));

test("in Select the Modules level lists a face's module field under its building", () => {
  const { editor } = bench(laid());

  editor.act("level.modules");

  expect(editor.view.listed.filter(({ kind }) => kind === "moduleField")).toEqual([
    { id: 14, kind: "moduleField", name: "moduleField", number: 1, depth: 1, pickable: true },
  ]);
});

test("in Select a module picked in Module is titled a module", () => {
  const { editor } = bench(laid());

  editor.filter("module");
  clickAt(editor, [2.5, 4.5, 6.5]);

  expect(editor.view.selection).toEqual([15]);
  expect(titlesOf(editor.view).title).toBe("Modul");
});
