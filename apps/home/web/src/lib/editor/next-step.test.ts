/// <reference types="bun" />
// The next step offered (ADR 31 *The next step is offered*, #1027): the one roof face selected on
// the Modules level offers Fill face while it holds no module, and auto-stringing while it holds
// modules in no string, which takes the Strings level as its menu item does. Every test names its
// mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, documentOf } from "./editor.harness.ts";
import { ROOF, SOUTH, TYPED } from "./modules.harness.ts";

/** A place on the south face, x and z: it rises 1 m for each metre north of its eave at z 8. */
const onSouth = ([x, z]: readonly [number, number]): readonly [number, number, number] => [
  x,
  11 - z,
  z,
];

/** The Modules level with the south face, empty, selected. */
function picked(): ReturnType<typeof bench> {
  const benched = bench(documentOf(ROOF, TYPED));

  benched.editor.act("level.modules");
  clickAt(benched.editor, onSouth([5, 6]));

  return benched;
}

test("in Select an empty roof face offers Fill face, and filled, auto-stringing", () => {
  const { editor, engine } = picked();

  expect(editor.view.next).toEqual({ action: "fillFace" });

  editor.act("fillFace");

  const modules = engine.elements().filter(({ kind }) => kind === "module").length;

  expect(editor.view.next).toEqual({ action: `wire.auto.${SOUTH}`, modules });
});

test("in Select the offered auto-stringing takes the Strings level and strings the face, one step", () => {
  const { editor, engine } = picked();

  editor.act("fillFace");
  editor.act(`wire.auto.${SOUTH}`, "next");

  expect(editor.view.level).toBe("strings");
  expect(engine.elements().filter(({ kind }) => kind === "string").length).toBeGreaterThan(0);
  expect(editor.view.wiring?.unwired).toEqual([]);
});

test("in Select nothing is offered for a face on another level, or for none", () => {
  const { editor } = picked();

  editor.act("back");

  expect(editor.view.next).toBeUndefined();

  // Ertrag picks the face too, and edits nothing.
  editor.act("level.ertrag");
  clickAt(editor, onSouth([5, 6]));

  expect(editor.view.inspected.map(({ kind }) => kind)).toEqual(["face"]);
  expect(editor.view.next).toBeUndefined();
});
