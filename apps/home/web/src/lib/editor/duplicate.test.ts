/// <reference types="bun" />
// Duplicate (#908, #925): Ctrl+D or the menu copies the selection beside it, selects the copy and
// switches to Move, one undo step. Only a filter that lets pick what is copied offers it. Every
// test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { bench, clickAt, key, made, saved } from "./editor.harness.ts";
import { A, EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";
import { dormered, GABLED, ON_GABLED } from "./shapes.harness.ts";
import { reference, shownHandles } from "./transform.harness.ts";

const RIGHT = { button: 2 } as const;

/** A document without its id counter, which only rises: an undone copy leaves it higher. */
const sceneOf = (document: string): string => document.replace(/"nextId":\d+/v, "");

/** House A's copy: its part's ids come after house B's last, 22. */
const A_COPY = 23;

test("in Select Ctrl+D copies the selected part beside it, selects the copy and switches to Move", () => {
  const { editor, engine, calls } = bench(twoHouses());

  clickAt(editor, ON_A);

  const before = saved(engine);

  calls.length = 0;

  expect(key(editor, "d", { ctrl: true })).toBe(true);
  expect(made(calls.filter(({ name }) => name === "apply"))).toEqual([
    [{ op: "duplicate", ids: [A.part] }],
  ]);
  expect(saved(engine)).toBe(reference({ op: "duplicate", ids: [A.part] }));
  // The copy is what Move's gizmo now stands on.
  expect(editor.view.selection).toEqual([A_COPY]);
  expect(editor.view.mode).toBe("move");
  expect(shownHandles(editor)).toEqual(["x", "z", "free"]);
  expect(editor.view.unsaved).toBe(true);

  // One undo step takes the copy out again.
  key(editor, "z", { ctrl: true });

  expect(sceneOf(saved(engine))).toBe(sceneOf(before));
  expect(editor.view.selection).toEqual([]);
});

test("in Select Duplicate selects only the copy of what was selected, not the dormer riding on it", () => {
  const { editor, engine } = bench(dormered());

  clickAt(editor, ON_GABLED);

  expect(editor.view.selection).toEqual([GABLED.part]);

  editor.act("duplicate");

  // The house's copy is part 23; its dormer's copy, part 34, goes with it unnamed.
  expect(editor.view.selection).toEqual([23]);

  const reading = engine.read([34]);

  expect("refused" in reading).toBe(false);
});

test("in Select the menu offers Duplicate in Dach, and no other filter does", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, ON_A, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "duplicate" });

  editor.act("duplicate");

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.selection).toEqual([A_COPY]);

  // Module picks roof faces, which are not copied: no item, and the key is the browser's.
  editor.filter("module");
  clickAt(editor, ON_A, RIGHT);

  expect(editor.view.menu?.items.map(({ action }) => action)).not.toContain("duplicate");

  calls.length = 0;

  expect(key(editor, "d", { ctrl: true })).toBe(false);
  expect(made(calls.filter(({ name }) => name === "apply"))).toEqual([]);
});

test("in Select Ctrl+D with nothing selected is the browser's and copies nothing", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, EMPTY);
  calls.length = 0;

  expect(key(editor, "d", { ctrl: true })).toBe(false);
  expect(made(calls.filter(({ name }) => name === "apply"))).toEqual([]);
});

test("in Select Duplicate of a building selects the building's copy", () => {
  // A host whose filter picks the building before its part.
  const { editor } = bench(twoHouses(), {
    filters: [{ name: "houses", pickable: ["building"], modes: ["select", "move"] }],
  });

  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.building]);

  editor.act("duplicate");

  // A building's copy is numbered first of its elements.
  expect(editor.view.selection).toEqual([A_COPY]);
  expect(editor.view.mode).toBe("move");
});
