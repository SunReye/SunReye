/// <reference types="bun" />
// Picking across levels (ADR 31 *A click picks the frontmost object*, #1018): a click picks the
// frontmost object on any level and the level follows it; bare roof is read by the level; only the
// modes whose click selects cross; Strings keeps a module and Ertrag changes level on no click.
// Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { aimedAt, clickAt, key } from "./editor.harness.ts";
import { ON, onLevel, THE } from "./levels.harness.ts";

const RIGHT = { button: 2 } as const;

test("in Select a click on an inverter from Buildings lands on Equipment with it selected", () => {
  const { editor } = onLevel("buildings");

  clickAt(editor, ON.inverter);

  expect(editor.view).toMatchObject({
    level: "equipment",
    filter: "equipment",
    selection: [THE.inverter],
  });
});

test("in Select a click on a module lands on Modules from Buildings, Surroundings and Equipment", () => {
  for (const from of ["buildings", "surroundings", "equipment"] as const) {
    const { editor } = onLevel(from);

    clickAt(editor, ON.module);

    expect(editor.view).toMatchObject({ level: "modules", selection: [THE.module] });
  }
});

test("in Select a click on a box lands on Surroundings from Modules", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.box);

  expect(editor.view).toMatchObject({ level: "surroundings", selection: [THE.box] });
});

test("in Select bare roof is the building's part on Buildings and Surroundings, the face elsewhere", () => {
  for (const [from, picked, landed] of [
    ["buildings", THE.part, "buildings"],
    ["surroundings", THE.part, "buildings"],
    ["modules", THE.face, "modules"],
    ["equipment", THE.face, "modules"],
  ] as const) {
    const { editor } = onLevel(from);

    clickAt(editor, ON.roof);

    expect(editor.view).toMatchObject({ level: landed, selection: [picked] });
  }
});

test("in Select a wall picks the building's part from Modules and Equipment, and the level follows", () => {
  for (const from of ["modules", "equipment"] as const) {
    const { editor } = onLevel(from);

    clickAt(editor, ON.wall);

    expect(editor.view).toMatchObject({ level: "buildings", selection: [THE.part] });
  }
});

test("in Select the level in force chosen again does nothing: the selection stays", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.module);
  editor.act("level.modules");

  expect(editor.view).toMatchObject({ level: "modules", selection: [THE.module] });
});

test("in Select a click keeps the camera, and a level chosen by hand clears the selection and keeps it too", () => {
  const { editor } = onLevel("buildings");
  const before = editor.view.camera;

  clickAt(editor, ON.module);

  expect(editor.view.camera).toEqual(before);
  expect(editor.view.cameras.main?.kind).toBe("3d");

  editor.act("level.equipment");

  expect(editor.view).toMatchObject({ level: "equipment", selection: [] });
  expect(editor.view.camera).toEqual(before);
});

test("in Select a click on the empty ground selects nothing and keeps the level", () => {
  const { editor } = onLevel("equipment");

  clickAt(editor, ON.inverter);
  clickAt(editor, [-8, 0, -8]);

  expect(editor.view).toMatchObject({ level: "equipment", selection: [] });
});

test("in Select Strings keeps a module clicked on it, and any other object moves the level", () => {
  const { editor } = onLevel("strings");

  key(editor, "Escape");
  clickAt(editor, ON.module);

  expect(editor.view).toMatchObject({ level: "strings", selection: [THE.module] });

  clickAt(editor, ON.box);

  expect(editor.view).toMatchObject({ level: "surroundings", selection: [THE.box] });
});

test("in Select Ertrag keeps a module or a roof face, and a click on anything else selects nothing", () => {
  const { editor } = onLevel("ertrag");

  clickAt(editor, ON.module);

  expect(editor.view).toMatchObject({ level: "ertrag", selection: [THE.module] });

  clickAt(editor, ON.roof);

  expect(editor.view).toMatchObject({ level: "ertrag", selection: [THE.face] });

  for (const place of [ON.box, ON.inverter, ON.wall]) {
    clickAt(editor, place);

    expect(editor.view).toMatchObject({ level: "ertrag", selection: [] });
  }
});

test("in Move the mode stays where the new level offers it, in Edit shape it falls back to Select", () => {
  const { editor } = onLevel("buildings");

  key(editor, "m");
  clickAt(editor, ON.inverter);

  expect(editor.view).toMatchObject({
    level: "equipment",
    mode: "move",
    selection: [THE.inverter],
  });

  editor.act("level.buildings");
  editor.act("editShape");
  clickAt(editor, ON.module);

  expect(editor.view).toMatchObject({ level: "modules", mode: "select", selection: [THE.module] });
});

test("in Lay row a click keeps the modules level's pick, and crosses to no level", () => {
  const { editor } = onLevel("modules");

  editor.act("layRow");
  clickAt(editor, ON.inverter);

  expect(editor.view).toMatchObject({ level: "modules", mode: "layRow", selection: [] });
});

test("in Select Shift-click adds only the current level's objects", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof);
  clickAt(editor, ON.module, { held: { shift: true } });
  clickAt(editor, ON.box, { held: { shift: true } });
  clickAt(editor, ON.inverter, { held: { shift: true } });
  clickAt(editor, ON.wall, { held: { shift: true } });

  expect(editor.view).toMatchObject({ level: "modules", selection: [THE.face, THE.module] });
});

test("in Select a right click picks by the same rule, and the rail shows the landed level's modes", () => {
  const { editor } = onLevel("buildings");

  clickAt(editor, ON.inverter, RIGHT);

  expect(editor.view).toMatchObject({
    level: "equipment",
    selection: [THE.inverter],
    modes: ["select", "move", "rotate"],
  });
  expect(editor.view.menu).toBeDefined();
});

test("in Select a held touch picks by the same rule", () => {
  const { editor, later } = onLevel("buildings");

  aimedAt(editor, "down", ON.inverter, { kind: "touch" });
  later(600);

  expect(editor.view).toMatchObject({ level: "equipment", selection: [THE.inverter] });
});

test("in Select a mouse outlines what a click would pick on any level, naming it where it is another level's", () => {
  const { editor } = onLevel("buildings");

  aimedAt(editor, "move", ON.roof);

  expect(editor.view.outline.hovered.length).toBeGreaterThan(0);
  expect(editor.view.hover).toBeUndefined();

  aimedAt(editor, "move", ON.inverter);

  expect(editor.view.outline.hovered.length).toBeGreaterThan(0);
  expect(editor.view.hover).toMatchObject({ kind: "inverter" });

  aimedAt(editor, "move", [-8, 0, -8]);

  expect(editor.view.outline.hovered).toEqual([]);
  expect(editor.view.hover).toBeUndefined();
});

test("in Select selecting a roof face opens no roof view, a double click on it does", () => {
  const { editor } = onLevel("modules");

  clickAt(editor, ON.roof);

  expect(editor.view.selection).toEqual([THE.face]);
  expect(editor.view.cameras.main?.kind).toBe("3d");

  clickAt(editor, ON.roof);

  expect(editor.view.cameras.main).toMatchObject({ kind: "roof", face: THE.face });
});
