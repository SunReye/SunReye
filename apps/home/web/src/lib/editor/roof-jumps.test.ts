/// <reference types="bun" />
// The roof view and the faces modules cover (ADR 32 *Roof view*, #966): a click on a module of
// another face jumps to that face's roof view, and Lay row's press on another face selects it
// there. A jump from one roof view to another flies (ADR 32 *Flights*). Every test names its mode
// (ADR 31).
import { expect, test } from "bun:test";
import { clickAt, doubleClickAt, key, pointer } from "./editor.harness.ts";
import { DATASHEET } from "./modules.harness.ts";
import { EAST, HIP_SOUTH, ON_EAST, ON_SOUTH, onModule } from "./roof-view.harness.ts";

test("in Select a click on a module of another face selects it and keeps the roof view, a double click jumps to that face's", () => {
  const { editor, engine } = onModule();

  engine.apply({ op: "addType", type: { kind: "module", ...DATASHEET } });
  engine.apply({ op: "fillFace", face: EAST });
  doubleClickAt(editor, ON_SOUTH);
  clickAt(editor, ON_EAST);

  const [module] = editor.view.selection;

  expect(engine.elements().find(({ id }) => id === module)?.kind).toBe("module");
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: HIP_SOUTH });

  clickAt(editor, ON_EAST);

  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
});

test("in Lay row a press on another roof face selects it and jumps to its roof view", () => {
  const { editor, engine } = onModule();

  engine.apply({ op: "addType", type: { kind: "module", ...DATASHEET } });
  clickAt(editor, ON_SOUTH);
  key(editor, "p");
  clickAt(editor, ON_EAST);

  expect(editor.view.mode).toBe("layRow");
  expect(editor.view.refused).toBeUndefined();
  expect(editor.view.selection).toEqual([EAST]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
  expect(engine.elements().filter(({ kind }) => kind === "module")).toEqual([]);

  // Then a tap on it lays there.
  clickAt(editor, ON_EAST);

  expect(engine.elements().filter(({ kind }) => kind === "module")).toHaveLength(1);
});

test("in Select a jump to another face's roof view flies there in about 600 ms on the clock", () => {
  const { editor, later } = onModule();

  doubleClickAt(editor, ON_SOUTH);

  const south = editor.view.camera;

  doubleClickAt(editor, ON_EAST);

  // The east face's, not yet flown: the host plays frames while the view says it flies.
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
  expect(editor.view.flying).toBe(true);
  expect(editor.view.camera).toEqual(south);

  later(300);

  // Halfway, eased, orthographic all the way: from facing north to facing west.
  expect(editor.view.camera.azimuth).toBeCloseTo(45, 2);
  expect(editor.view.camera.orthographic).toBe(true);

  later(300);

  // Square on the east face, as its roof view opened straight from the orbit is.
  const straight = onModule().editor;

  doubleClickAt(straight, ON_EAST);

  expect(editor.view.flying).toBe(false);
  expect(editor.view.camera).toEqual(straight.view.camera);
});

test("in Select a pan takes the camera from a roof view's flight where it got to", () => {
  const { editor, later } = onModule();

  doubleClickAt(editor, ON_SOUTH);
  doubleClickAt(editor, ON_EAST);
  later(150);
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [440, 320]);
  pointer(editor, "up", [440, 320]);

  const held = editor.view.camera;

  expect(editor.view.flying).toBe(false);

  later(600);

  expect(editor.view.camera).toBe(held);
  expect(held.azimuth).toBeGreaterThan(0);
  expect(held.azimuth).toBeLessThan(90);
});

test("in Select Back during a roof view's flight shows the camera from before the first roof view", () => {
  const { editor, later } = onModule();
  const before = editor.view.camera;

  doubleClickAt(editor, ON_SOUTH);
  doubleClickAt(editor, ON_EAST);
  later(150);
  editor.look("back");

  expect(editor.view.cameras["main"]).toEqual({ kind: "3d", camera: before });
  expect(editor.view.flying).toBe(false);

  later(600);

  expect(editor.view.camera).toEqual(before);
});
