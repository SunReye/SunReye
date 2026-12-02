/// <reference types="bun" />
// A module's Optimierer submenu ticks the type it carries (ADR 31 *The menu*, ADR 21, #1017): the
// choice made now, not a verb. Several modules that differ tick none. Every test names its mode
// (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the bench's editor changes in place. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf } from "./editor.harness.ts";
import { optimizerTyped, ROOF, row, TYPED } from "./modules.harness.ts";

const onSouth = (x: number): readonly [number, number, number] => [x, 4.5, 6.5];

/** A row of three modules, 15 to 17, optimizer types 18 serving one and 19 two; 15 and 16 under
 * optimizer 20 of type 19. */
const LAID: readonly Operation[] = [
  ROOF,
  TYPED,
  row([2, 6.5], [4.4, 6.5]),
  optimizerTyped("P1"),
  optimizerTyped("P2", 2),
  { op: "attach", ids: [15, 16], type: 19 },
];

const tickedOf = (editor: ReturnType<typeof bench>["editor"]): string[] =>
  editor.view.menu?.items.flatMap(({ action, ticked }) =>
    ticked === true && action.startsWith("optimizer.") ? [action] : [],
  ) ?? [];

test("in Select the menu on a module under an optimizer ticks its type", () => {
  const { editor } = bench(documentOf(...LAID));

  editor.filter("module");
  clickAt(editor, onSouth(3.1), { button: 2 });

  expect(tickedOf(editor)).toEqual(["optimizer.attach.19"]);
});

test("in Select the menu on modules under no optimizer, or under different ones, ticks none", () => {
  const { editor } = bench(documentOf(...LAID));

  editor.filter("module");
  clickAt(editor, onSouth(4.3), { button: 2 });

  expect(tickedOf(editor)).toEqual([]);

  clickAt(editor, onSouth(2));
  clickAt(editor, onSouth(4.3), { held: { shift: true } });
  clickAt(editor, onSouth(4.3), { button: 2 });

  expect(tickedOf(editor)).toEqual([]);
});
