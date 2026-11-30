/// <reference types="bun" />
// Optimizers in the editor (ADR 34, #969): their types on the Modules level, from the library or
// entered by hand, attached from the menu, seen and changed on a module's page, a marker on their
// modules, and picked in Verdrahtung. Each step is one undo step. Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { bench, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { optimizer, optimizerTyped, ROOF, TYPED } from "./modules.harness.ts";

test("in Select the Modules level lists the document's optimizer types and offers the library's others, one added by value as one undo step", () => {
  const P1 = optimizer("P1");
  const P2 = optimizer("P2", 2);

  const { editor, calls } = bench(documentOf(ROOF, TYPED, optimizerTyped("P1")), {
    optimizers: [P1, P2],
  });

  editor.act("level.modules");

  expect(editor.view.optimizing.types).toEqual([{ id: 14, name: "Maker P1", served: 1 }]);
  expect(editor.view.optimizing.library).toEqual([P2]);

  calls.length = 0;
  editor.enter({ optimizerType: P2 });

  expect(applied(calls)).toEqual([{ op: "addType", type: { kind: "optimizer", ...P2 } }]);
  expect(editor.view.optimizing.types.map(({ name }) => name)).toEqual(["Maker P1", "Maker P2"]);
  expect(editor.view.optimizing.library).toEqual([]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.optimizing.library).toEqual([P2]);

  editor.enter({ deleteType: 14 });

  expect(editor.view.optimizing.types).toEqual([]);
});
