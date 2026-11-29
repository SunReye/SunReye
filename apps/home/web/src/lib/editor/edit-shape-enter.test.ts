/// <reference types="bun" />
// Entering Edit shape (#908, #925): a double click on an object, judged on the editor's clock,
// and the menu's item for one object. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, key, pointer } from "./editor.harness.ts";
import { dragHandle, standing } from "./resize.harness.ts";
import { A, B, EMPTY, ON_A, ON_B, twoHouses } from "./selecting.harness.ts";
import { gabled, GABLED, ON_GABLED } from "./shapes.harness.ts";

const RIGHT = { button: 2 } as const;

/** A place on the gabled house's south roof face, near its west end. */
const WEST_END = [-4.5, 3.75, 3] as const;

test("in Select a double click on an object selects it and enters Edit shape", () => {
  const { editor, later } = bench(gabled());

  clickAt(editor, ON_GABLED);
  later(250);
  clickAt(editor, ON_GABLED);

  expect(editor.view.mode).toBe("editShape");
  expect(editor.view.selection).toEqual([GABLED.part]);
  expect(standing(editor)).toContainEqual(["point", 5]);
});

test("in Select two clicks more than a double click apart, or on two objects, stay in Select", () => {
  const { editor, later } = bench(twoHouses());

  clickAt(editor, ON_A);
  later(600);
  clickAt(editor, ON_A);

  expect(editor.view.mode).toBe("select");

  // Quickly on one house and then the other: two clicks.
  later(100);
  clickAt(editor, ON_B);

  expect(editor.view).toMatchObject({ mode: "select", selection: [B.part] });
});

test("in Select a double click on nothing, or with Shift held, enters no mode", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, EMPTY);
  clickAt(editor, EMPTY);

  expect(editor.view.mode).toBe("select");

  // Shift-clicks add and take out: no double click.
  clickAt(editor, ON_A, { held: { shift: true } });
  clickAt(editor, ON_A, { held: { shift: true } });
  clickAt(editor, ON_A, { held: { shift: true } });

  expect(editor.view).toMatchObject({ mode: "select", selection: [A.part] });
});

test("in Move a double click on an object enters Edit shape, and in Edit shape keeps the mode", () => {
  const { editor } = bench(gabled());

  key(editor, "m");
  // On the south face's west end, clear of the gizmo over the house's middle.
  clickAt(editor, WEST_END);
  clickAt(editor, WEST_END);

  expect(editor.view.mode).toBe("editShape");

  // A double click on a handle there picks it: the mode is not chosen anew.
  pointer(editor, "up", dragHandle(editor, "point", 5));
  pointer(editor, "up", dragHandle(editor, "point", 5));

  expect(editor.view).toMatchObject({ mode: "editShape", picked: 5 });
});

test("in Resize two presses on a handle keep the mode and its value box", () => {
  const { editor, later } = bench(gabled());

  clickAt(editor, ON_GABLED);
  later(600);
  key(editor, "s");
  // A press on a handle begins its drag: it is no click on the object.
  pointer(editor, "up", dragHandle(editor, "edge", GABLED.east));
  pointer(editor, "up", dragHandle(editor, "edge", GABLED.east));

  expect(editor.view.mode).toBe("resize");
  expect(editor.view.values?.fields).toEqual([{ name: "length", value: 10 }]);
});

test("in Rectangle a double click is the tool's two clicks and enters no mode", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "b");
  clickAt(editor, EMPTY);
  clickAt(editor, EMPTY);

  expect(editor.view).toMatchObject({ mode: "rectangle", selection: [A.part] });
});

test("in Select in Module, which offers no Edit shape, a double click enters no mode", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, ON_A);
  clickAt(editor, ON_A);

  expect(editor.view.mode).toBe("select");
});

test("in Select the menu offers Edit shape for one object, and says why for several", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "editShape" });

  clickAt(editor, ON_B, { held: { shift: true } });
  clickAt(editor, ON_B, RIGHT);

  expect(editor.view.menu?.items).toContainEqual({ action: "editShape", why: "one_object" });

  clickAt(editor, ON_A);
  clickAt(editor, ON_A, RIGHT);
  editor.act("editShape");

  expect(editor.view).toMatchObject({ mode: "editShape", selection: [A.part] });
  expect(editor.view.menu).toBeUndefined();
});
