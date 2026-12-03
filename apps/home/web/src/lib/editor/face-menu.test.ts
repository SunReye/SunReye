/// <reference types="bun" />
// A roof face's menu (ADR 31 *The menu*, #1017): its roof view, Fläche füllen, Reihe legen,
// Automatisch verdrahten, what is added on the roof, and Alle Module löschen last while it holds
// any. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { clickAt, key } from "./editor.harness.ts";
import { ON, onLevel, THE } from "./levels.harness.ts";

const RIGHT = { button: 2 } as const;

test("in Select a right click on a roof face offers its roof view, fill, a row, wiring, what is added on the roof, and clearing its modules", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof, RIGHT);

  const offered: string[] = editor.view.menu?.items.map(({ action }) => action) ?? [];

  for (const action of [
    "roofView",
    "fillFace",
    "layRow",
    `wire.auto.${THE.face}`,
    "add.roofChimney",
    "add.roofWindow",
    "clearFace",
  ])
    expect(offered).toContain(action);

  // Clearing its modules is the face's Delete: the menu says it once.
  expect(offered).not.toContain("delete");
});

test("in Select Dachansicht opens the face's roof view", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof, RIGHT);
  editor.act("roofView", "menu");

  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: THE.face });
  expect(editor.view.menu).toBeUndefined();
});

test("in Select Reihe legen chosen from a roof face's menu enters Lay row in the face's roof view", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof, RIGHT);
  editor.act("layRow", "menu");

  expect(editor.view).toMatchObject({ mode: "layRow", level: "modules" });
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: THE.face });
});

test("in Select Lay row's key on a selected roof face opens its roof view", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof);

  expect(editor.view.cameras["main"]?.kind).toBe("3d");

  key(editor, "p");

  expect(editor.view).toMatchObject({ mode: "layRow" });
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: THE.face });
});

test("in Select Automatisch verdrahten chosen from a roof face's menu on Modules goes to Strings and wires it", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof, RIGHT);
  editor.act(`wire.auto.${THE.face}`, "menu");

  expect(editor.view).toMatchObject({ level: "strings", mode: "wire" });
});

test("in Lay row chosen with nothing selected, a click on a roof face selects it in its roof view", () => {
  const { editor } = onLevel("modules");

  key(editor, "p");

  expect(editor.view.cameras["main"]?.kind).toBe("3d");

  clickAt(editor, ON.roof);

  expect(editor.view).toMatchObject({ mode: "layRow", selection: [THE.face] });
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: THE.face });
});
