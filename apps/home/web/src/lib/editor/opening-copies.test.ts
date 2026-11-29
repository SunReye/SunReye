/// <reference types="bun" />
// An opening's Duplicate and its copy and paste (#946, ADR 35 *Openings*, *Editing*): one like it
// in the first free place to its right on its wall, the copy picked in Move, one undo step. Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Operation } from "@sunreye/scene";
import { bench, clickAt, documentOf, key, saved } from "./editor.harness.ts";
import { applied } from "./line.harness.ts";
import { HOUSE, ON_PANE, ON_WALL, windowed } from "./openings.harness.ts";

const RIGHT = { button: 2 } as const;

/** A balcony on the south wall, from x = -4.5 to x = -1.5, its floor 2.8 m up. */
const BALCONY: Operation = {
  op: "add",
  object: { kind: "balcony" },
  place: { part: HOUSE.part, edge: HOUSE.south, offset: 0.5 },
};

/** A place on the balcony's slab. */
const ON_SLAB = [-3, 2.7, 5.2] as const;

/** A value to the millimetre. */
const milli = (value: number): number => Math.round(value * 1e3) / 1e3;

/** Each inspected opening's offset, sill and height, to the millimetre. */
const standingOf = (editor: ReturnType<typeof bench>["editor"]): number[][] =>
  editor.view.inspected.flatMap(({ values }) =>
    values?.kind === "opening"
      ? [[values.offset, values.sill, values.height].map((value) => milli(value))]
      : [],
  );

test("in Select an opening's menu offers Duplicate", () => {
  const { editor } = bench(windowed());

  clickAt(editor, ON_PANE, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "duplicate" });
});

test("in Select Ctrl+D copies an opening to the first free place to its right, picked in Move, one undo step", () => {
  const { editor, engine, calls } = bench(windowed());
  const before = saved(engine);

  clickAt(editor, ON_PANE);
  calls.length = 0;

  expect(key(editor, "d", { ctrl: true })).toBe(true);
  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [HOUSE.first] }]);
  expect(editor.view.selection).toEqual([HOUSE.first + 1]);
  expect(editor.view.mode).toBe("move");
  // The window runs from 4.4 m to 5.6 m: its copy begins 0.2 m past it, as high on its sill.
  expect(standingOf(editor)).toEqual([[5.8, 0.9, 1.4]]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine)).toBe(before.replace('"nextId":14', '"nextId":15'));
});

test("in Select Duplicate of an opening and a balcony picks each one's copy as its kind", () => {
  const { editor } = bench(windowed(BALCONY));

  clickAt(editor, ON_PANE);
  clickAt(editor, ON_SLAB, { held: { shift: true } });
  editor.act("duplicate");

  const picked = editor.view.inspected.map(({ id, kind }) => [id, kind]);

  expect(picked.toSorted(([a], [b]) => Number(a) - Number(b))).toEqual([
    [HOUSE.first + 2, "opening"],
    [HOUSE.first + 3, "balcony"],
  ]);
});

test("in Select Ctrl+C copies the picked opening and Ctrl or Cmd+V adds a copy as Duplicate does, picked in Move", () => {
  const { editor, calls } = bench(windowed());

  clickAt(editor, ON_PANE);
  calls.length = 0;

  expect(key(editor, "c", { ctrl: true })).toBe(true);
  expect(applied(calls)).toEqual([]);

  // Another pick between: Ctrl+V adds what was copied.
  clickAt(editor, ON_WALL);

  expect(key(editor, "v", { ctrl: true })).toBe(true);
  expect(applied(calls)).toEqual([{ op: "duplicate", ids: [HOUSE.first] }]);
  expect(editor.view.selection).toEqual([HOUSE.first + 1]);
  expect(editor.view.mode).toBe("move");

  // Again, with Cmd: the next free place to the window's right, past its first copy.
  expect(key(editor, "v", { meta: true })).toBe(true);
  expect(editor.view.selection).toEqual([HOUSE.first + 2]);
  expect(standingOf(editor)).toEqual([[7.2, 0.9, 1.4]]);
});

test("in Select Ctrl+C and Ctrl+V with nothing to copy or nothing copied are the browser's", () => {
  const { editor, calls } = bench(windowed());

  expect(key(editor, "c", { ctrl: true })).toBe(false);
  expect(key(editor, "v", { ctrl: true })).toBe(false);

  // A copied opening deleted since is no longer there to add.
  clickAt(editor, ON_PANE);
  key(editor, "c", { ctrl: true });
  key(editor, "Delete");
  calls.length = 0;

  expect(key(editor, "v", { ctrl: true })).toBe(false);
  expect(applied(calls)).toEqual([]);
});

test("in Module Ctrl+C copies nothing: a roof face is no kind Duplicate takes", () => {
  const { editor } = bench(windowed());

  editor.filter("module");
  clickAt(editor, [0, 5.9, 0]);

  expect(editor.view.selection).not.toEqual([]);
  expect(key(editor, "c", { ctrl: true })).toBe(false);
});

test("in Select Ctrl+D on a house with openings picks the house's copy alone, which Move takes", () => {
  const { editor, engine } = bench(
    documentOf({ op: "placeTemplate", template: "detachedHouse", corner: [-5, -4] }),
  );

  // On its west wall, beside the window in its middle.
  clickAt(editor, [-5, 1, 2.5]);

  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["part"]);

  key(editor, "d", { ctrl: true });

  const [copy, ...more] = editor.view.inspected;

  expect([copy?.kind, more]).toEqual(["building", []]);
  expect(
    "refused" in engine.apply({ op: "move", ids: editor.view.selection, offset: [0, 5] }),
  ).toBe(false);
});
