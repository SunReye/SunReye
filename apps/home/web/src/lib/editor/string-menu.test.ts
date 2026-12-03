/// <reference types="bun" />
// A module's String submenu (ADR 31 *The menu*, ADR 21, #1017): it ticks the string the module is
// in, and wires the module, or every module selected, into the string chosen or a new one, or
// takes it out of its string. The menu does it itself, not Wire mode's own selection. Every test
// names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the bench's editor and engine change in place. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const onSouth = (x: number): readonly [number, number, number] => [x, 4.5, 6.5];

const RIGHT = { button: 2 } as const;

/** A row of three modules, 15 to 17; 15 and 16 wired into string 18. */
const LAID: readonly Operation[] = [
  ROOF,
  TYPED,
  row([2, 6.5], [4.4, 6.5]),
  { op: "wire", ids: [15, 16], into: "new" },
];

type Bench = ReturnType<typeof bench>;

const tickedOf = ({ editor }: Pick<Bench, "editor">): string[] =>
  editor.view.menu?.items.flatMap(({ action, ticked }) => (ticked === true ? [action] : [])) ?? [];

/** The string module `id` is wired into, none where in none. */
function stringOf({ engine }: Pick<Bench, "engine">, id: number): number | undefined {
  const reading = engine.read([id]);
  const value = "refused" in reading ? undefined : reading.derived.get(id);

  return value?.kind === "module" ? value.string : undefined;
}

test("in Select the menu on a module offers its string, each string and a new one, ticking where it is", () => {
  const opened = bench(documentOf(...LAID));
  const { editor } = opened;

  editor.filter("module");
  clickAt(editor, onSouth(2), RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "string.none" });
  expect(editor.view.menu?.items).toContainEqual({
    action: "string.into.18",
    name: "String 1",
    ticked: true,
  });
  expect(editor.view.menu?.items).toContainEqual({ action: "string.new" });
  expect(tickedOf(opened)).toEqual(["string.into.18"]);

  clickAt(editor, onSouth(4.3), RIGHT);

  expect(tickedOf(opened)).toEqual(["string.none"]);
});

test("in Select several modules in different strings tick none", () => {
  const opened = bench(documentOf(...LAID));
  const { editor } = opened;

  editor.filter("module");
  clickAt(editor, onSouth(2));
  clickAt(editor, onSouth(4.3), { held: { shift: true } });
  clickAt(editor, onSouth(4.3), RIGHT);

  expect(tickedOf(opened)).toEqual([]);
});

test("in Select a string chosen from a module's menu wires it in, as one undo step", () => {
  const opened = bench(documentOf(...LAID));
  const { editor, calls, engine } = opened;

  editor.filter("module");
  clickAt(editor, onSouth(4.3), RIGHT);
  calls.length = 0;
  editor.act("string.into.18", "menu");

  expect(applied(calls)).toEqual([{ op: "wire", ids: [17], into: 18 }]);
  expect(stringOf(opened, 17)).toBe(18);
  expect(editor.view.menu).toBeUndefined();

  key(editor, "z", { ctrl: true });

  expect(stringOf({ engine }, 17)).toBeUndefined();
});

test("in Select a new string, or none, chosen from a module's menu wires the module apart, or takes it out", () => {
  const opened = bench(documentOf(...LAID));
  const { editor } = opened;

  editor.filter("module");
  clickAt(editor, onSouth(4.3), RIGHT);
  editor.act("string.new", "menu");

  expect(stringOf(opened, 17)).toBeGreaterThan(18);

  clickAt(editor, onSouth(2), RIGHT);
  editor.act("string.none", "menu");

  expect(stringOf(opened, 15)).toBeUndefined();
  expect(stringOf(opened, 16)).toBe(18);
});

test("in Select every module selected goes into the string chosen", () => {
  const opened = bench(documentOf(...LAID));
  const { editor } = opened;

  editor.filter("module");
  clickAt(editor, onSouth(2));
  clickAt(editor, onSouth(4.3), { held: { shift: true } });
  clickAt(editor, onSouth(4.3), RIGHT);
  editor.act("string.new", "menu");

  expect([15, 17].map((id) => stringOf(opened, id))).toEqual([19, 19]);
});

test("in Wire with nothing to wire the menu on a module offers its string too", () => {
  const { editor } = bench(documentOf(...LAID));

  editor.act("level.strings");
  clickAt(editor, onSouth(4.3), RIGHT);

  expect(editor.view.menu?.items.map(({ action }) => action)).toContain("string.none");
});
