/// <reference types="bun" />
// The context menu, Delete, the wall spot and the history's selection (#908, #923). Every test
// names its mode (ADR 31).
import { expect, test } from "bun:test";
import { itemsFor } from "../../../../../../packages/builder/src/editor/menu.ts";
import { aimedAt, bench, clickAt, clickOn, key, named, pointer, saved } from "./editor.harness.ts";
import { A, A_WALL, B, EMPTY, ON_A, ON_B, roundA, twoHouses } from "./selecting.harness.ts";

const RIGHT = { button: 2 } as const;

/** The verbs for one part in Dach. */
const VERBS = [
  { action: "move" },
  { action: "rotate" },
  { action: "resize" },
  { action: "editShape" },
  { action: "duplicate" },
  { action: "delete" },
  { action: "properties" },
] as const;

/** Every verb's mode offered. */
const TRANSFORMS = ["select", "move", "rotate", "resize"] as const;

/** What a filter that builds houses lets pick, and one that lays modules. */
const HOUSES = ["building", "part", "face"] as const;
const ROOFS = ["face"] as const;

test("in Select a right click on a part selects it and offers its verbs beside the pointer", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_B);
  clickAt(editor, ON_A, RIGHT);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.menu?.items).toEqual(VERBS);
  expect(editor.view.menu?.at[0]).toBeGreaterThan(0);

  // A press anywhere closes it.
  clickAt(editor, EMPTY);

  expect(editor.view.menu).toBeUndefined();
});

test("in Select a right click on a selected part keeps the selection it is in", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });
  clickAt(editor, ON_B, RIGHT);

  expect(editor.view.selection).toEqual([A.part, B.part]);
  // Several are not sized at once.
  expect(editor.view.menu?.items).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize", why: "one_object" },
    { action: "editShape", why: "one_object" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);
});

test("the menu offers the verbs of the modes offered, and says why one cannot be done", () => {
  const part = { id: A.part, kind: "part" } as const;
  const face = { id: A.face, kind: "face" } as const;

  expect(itemsFor([part], TRANSFORMS, HOUSES)).toEqual([
    { action: "move" },
    { action: "rotate" },
    { action: "resize" },
    { action: "duplicate" },
    { action: "delete" },
    { action: "properties" },
  ]);
  // Several cannot be resized at once.
  expect(itemsFor([part, { id: B.part, kind: "part" }], TRANSFORMS, HOUSES)).toContainEqual({
    action: "resize",
    why: "one_object",
  });
  // A roof face is not moved, turned or sized, and where only roof faces are picked not copied
  // nor deleted: that stage's own objects are modules.
  expect(itemsFor([face], TRANSFORMS, ROOFS)).toEqual([
    { action: "move", why: "wrong_kind" },
    { action: "rotate", why: "wrong_kind" },
    { action: "resize", why: "wrong_kind" },
    { action: "delete", why: "roof_not_here" },
    { action: "properties" },
  ]);
  expect(itemsFor([face], TRANSFORMS, HOUSES)).toContainEqual({
    action: "duplicate",
    why: "wrong_kind",
  });
  // A copy is left in Move: without Move, no Duplicate.
  expect(itemsFor([part], ["select"], HOUSES)).toEqual([
    { action: "delete" },
    { action: "properties" },
  ]);
  expect(itemsFor([], TRANSFORMS, HOUSES)).toEqual([]);
});

test("in Select every item the menu offers, chosen, does what it names", () => {
  const offered = bench(twoHouses()).editor;

  clickAt(offered, ON_A, RIGHT);

  for (const { action } of offered.view.menu?.items ?? []) {
    const { editor } = bench(twoHouses());

    clickAt(editor, ON_A, RIGHT);

    const before = editor.view;

    editor.act(action);

    expect(editor.view).not.toBe(before);
    expect(editor.view.menu).toBeUndefined();
    expect(editor.view.refused).toBeUndefined();
  }
});

test("in Select the menu opens only where the right button is released where pressed", () => {
  const { editor } = bench(twoHouses());

  aimedAt(editor, "down", ON_A, RIGHT);
  aimedAt(editor, "up", [3, 3, 0.5], RIGHT);

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.selection).toEqual([]);
});

test("in Select in Module a right click on a roof selects its face and offers its verbs", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, ON_A, RIGHT);

  expect(editor.view.selection).toEqual([A.face]);
  // A roof face is not moved, turned, sized or copied, and Module never deletes it; a roof
  // chimney or a roof window is added on it (#948, #949).
  expect(editor.view.menu?.items).toEqual([
    { action: "move", why: "wrong_kind" },
    { action: "rotate", why: "wrong_kind" },
    { action: "resize", why: "wrong_kind" },
    { action: "duplicate", why: "wrong_kind" },
    { action: "delete", why: "roof_not_here" },
    { action: "properties" },
    { action: "add.roofChimney" },
    { action: "add.roofWindow" },
  ]);
});

test("in Select in Verdrahtung a right click on a wall offers nothing and keeps the wall spot", () => {
  const { editor } = bench(twoHouses());

  editor.filter("verdrahtung");
  clickAt(editor, A_WALL, RIGHT);

  expect(editor.view.selection).toEqual([]);
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.wallSpot).toMatchObject({ part: A.part, wall: 7 });
});

test("in Select a right click on a wall keeps its spot until an edit or another pick", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, A_WALL, RIGHT);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.wallSpot?.along).toBeCloseTo(2, 6);
  expect(editor.view.wallSpot?.height).toBeCloseTo(1.5, 6);

  clickAt(editor, ON_B);

  expect(editor.view.wallSpot).toBeUndefined();

  clickAt(editor, A_WALL, RIGHT);
  editor.act("rectangle");
  clickOn(editor, [-8, 8]);
  clickOn(editor, [-6, 6]);

  expect(editor.view.wallSpot).toBeUndefined();

  editor.act("select");
  clickAt(editor, A_WALL, RIGHT);
  editor.act("undo");

  expect(editor.view.wallSpot).toBeUndefined();
});

test("in Select a box or a filter change forgets the wall spot", () => {
  const { editor } = bench(twoHouses());
  const [from, to] = roundA(editor, 10);

  clickAt(editor, A_WALL, RIGHT);
  pointer(editor, "down", from, { held: { shift: true } });
  pointer(editor, "move", to, { held: { shift: true } });
  pointer(editor, "up", to, { held: { shift: true } });

  expect(editor.view.wallSpot).toBeUndefined();

  clickAt(editor, A_WALL, RIGHT);
  editor.filter("module");

  expect(editor.view.wallSpot).toBeUndefined();
});

test("in Select Delete from the menu removes the selection as one undo step", () => {
  const { editor, engine, calls } = bench(twoHouses());
  const before = saved(engine);

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });
  clickAt(editor, ON_B, RIGHT);
  calls.length = 0;
  editor.act("delete");

  // One step: what follows it only reads.
  expect(named(calls).filter((name) => name !== "elements")).toEqual(["apply"]);
  expect(calls[0]?.args).toEqual([{ op: "delete", ids: [A.part, B.part] }]);
  expect(editor.view).toMatchObject({ selection: [], unsaved: true });
  expect(editor.view.menu).toBeUndefined();
  expect(saved(engine)).toBe('{"version":1,"nextId":23,"scene":{"buildings":[]}}');

  editor.act("undo");

  expect(saved(engine)).toBe(before);
  // Undo keeps only ids that still exist: nothing was selected after the delete.
  expect(editor.view.selection).toEqual([]);
});

test("in Select the Delete key removes the selection; with none it does nothing", () => {
  const { editor, engine, calls } = bench(twoHouses());

  calls.length = 0;
  expect(key(editor, "Delete")).toBe(false);
  expect(named(calls)).toEqual([]);

  clickAt(editor, ON_B);

  expect(key(editor, "Delete")).toBe(true);
  expect(saved(engine)).not.toContain('"id":12');
});

test("undo and redo keep only the selected ids that still exist", () => {
  const { editor } = bench(twoHouses());

  editor.act("rectangle");
  clickOn(editor, [-8, 8]);
  clickOn(editor, [-6, 6]);
  editor.act("select");
  // The new house's part is 24: building 23, then its part.
  clickAt(editor, ON_A);
  clickAt(editor, [-7, 3, 7], { held: { shift: true } });

  expect(editor.view.selection).toEqual([A.part, 24]);

  key(editor, "z", { ctrl: true });

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.outline.selected).toEqual(A.meshes);

  key(editor, "z", { ctrl: true, shift: true });

  expect(editor.view.selection).toEqual([A.part]);
});

test("a refused step is named and its warnings are kept until the next", () => {
  const { editor } = bench(twoHouses());

  editor.act("redo");

  expect(editor.view.refused).toEqual({ code: "nothing_to_redo", ids: [] });

  clickAt(editor, ON_A);
  editor.act("delete");

  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.warnings).toEqual([]);
});

test("Properties names the selection for the inspector; Esc closes the menu, then the mode", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A, RIGHT);
  editor.act("properties");

  expect(editor.view.properties).toEqual([A.part]);
  expect(editor.view.menu).toBeUndefined();

  editor.act("rectangle");
  editor.act("select");
  clickAt(editor, ON_A, RIGHT);

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.selection).toEqual([A.part]);
  expect(key(editor, "Escape")).toBe(false);
});
