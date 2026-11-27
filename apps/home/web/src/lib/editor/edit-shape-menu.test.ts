/// <reference types="bun" />
// Edit shape's menu and Delete (#908, #925): a right click on an edge offers to insert a point at
// the pressed spot or to delete the edge, on a point to delete it; Delete takes out the point or
// edge picked, and without one the selection. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import type { Call } from "../../../../../../packages/builder/src/editor/observed.ts";
import { bench, clickAt, key, pointer, saved } from "./editor.harness.ts";
import { dragHandle, handleOn, micro, placeOf, standing } from "./resize.harness.ts";
import { gabled, GABLED, ON_GABLED } from "./shapes.harness.ts";

const RIGHT = { button: 2 } as const;

/** The operations `calls` applied as steps of their own. */
const applied = (calls: readonly Call[]): unknown[] =>
  calls.flatMap((call) => (call.name === "apply" ? [call.args[0]] : []));

/** The gabled house in Edit shape. */
function editing(): ReturnType<typeof bench> {
  const made = bench(gabled());

  clickAt(made.editor, ON_GABLED);
  key(made.editor, "e");
  made.calls.length = 0;

  return made;
}

test("in Edit shape the menu on an edge inserts a point at the pressed spot, one undo step", () => {
  const { editor, engine, calls } = editing();
  const before = saved(engine);

  // On the east wall's edge, which runs north from (5, 4): 3 m along it.
  clickAt(editor, [5, 3, 1], RIGHT);

  expect(editor.view.menu?.items).toEqual([{ action: "insertPoint" }, { action: "delete" }]);
  expect(editor.view.picked).toBe(GABLED.east);
  // The part stays what is edited.
  expect(editor.view.selection).toEqual([GABLED.part]);

  editor.act("insertPoint");

  const [inserted] = applied(calls);

  expect(inserted).toMatchObject({ op: "insertPoint", edge: GABLED.east });
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.picked).toBeUndefined();
  // The new point, 13, is a handle where the press was.
  expect(placeOf(engine, 13)).toEqual([5, 1]);
  expect(handleOn(editor, "point", 13).at.map(micro)).toEqual([5, 3, 1]);

  key(editor, "z", { ctrl: true });

  expect(saved(engine).replace(/"nextId":\d+/v, "")).toBe(before.replace(/"nextId":\d+/v, ""));
});

test("in Edit shape the menu on a point deletes it and joins its two edges", () => {
  const { editor, calls } = editing();

  clickAt(editor, handleOn(editor, "point", 5).at, RIGHT);

  expect(editor.view.menu?.items).toEqual([{ action: "delete" }]);
  expect(editor.view.picked).toBe(5);

  editor.act("delete");

  expect(applied(calls)).toEqual([{ op: "deletePoint", point: 5 }]);
  // The part stays selected, a triangle now: the south edge runs on to the north-east corner.
  expect(editor.view.selection).toEqual([GABLED.part]);
  expect(standing(editor)).toEqual([
    ["line", GABLED.west],
    ["line", GABLED.south],
    ["line", GABLED.north],
    ["point", 3],
    ["point", 4],
    ["point", 6],
  ]);
});

test("in Edit shape Delete takes out the point a click picked, not the part", () => {
  const { editor, calls } = editing();

  // A press on a handle that never moves picks it.
  pointer(editor, "up", dragHandle(editor, "point", 6));

  expect(editor.view.picked).toBe(6);
  expect(key(editor, "Delete")).toBe(true);
  expect(applied(calls)).toEqual([{ op: "deletePoint", point: 6 }]);
  expect(editor.view.selection).toEqual([GABLED.part]);
  expect(editor.view.picked).toBeUndefined();
});

test("in Edit shape Delete takes out the edge a click picked, and with it the part it leaves open", () => {
  const { editor, calls } = editing();

  pointer(editor, "up", dragHandle(editor, "line", GABLED.east));

  expect(editor.view.picked).toBe(GABLED.east);

  key(editor, "Delete");

  expect(applied(calls)).toEqual([{ op: "delete", ids: [GABLED.east] }]);
  // Its part went with it: the mode asks for an object again.
  expect(editor.view.selection).toEqual([]);
  expect(editor.view.asks).toBe("object");
});

test("in Edit shape Delete with no point or edge picked takes out the selection, as in Select", () => {
  const { editor, calls } = editing();

  expect(editor.view.picked).toBeUndefined();

  key(editor, "Delete");

  expect(applied(calls)).toEqual([{ op: "delete", ids: [GABLED.part] }]);
  expect(editor.view.selection).toEqual([]);
});

test("in Edit shape Esc drops the value box, then the picked point, then the mode", () => {
  const { editor } = editing();

  pointer(editor, "up", dragHandle(editor, "point", 6));

  expect(editor.view.values).toBeDefined();

  key(editor, "Escape");

  expect([editor.view.values, editor.view.picked]).toEqual([undefined, 6]);

  key(editor, "Escape");

  expect([editor.view.picked, editor.view.mode]).toEqual([undefined, "editShape"]);

  key(editor, "Escape");

  expect(editor.view.mode).toBe("select");
});

test("in Edit shape a press off every handle picks none", () => {
  const { editor } = editing();

  pointer(editor, "up", dragHandle(editor, "point", 6));

  expect(editor.view.picked).toBe(6);

  // On the ground, far from the house.
  clickAt(editor, [-9, 0, 9]);

  expect(editor.view.picked).toBeUndefined();
});
