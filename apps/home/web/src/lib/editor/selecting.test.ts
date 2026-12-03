/// <reference types="bun" />
// Selecting (#908, #923): a click selects what the engine's pick strikes as the filter lets pick
// it, Shift or Ctrl adds and takes out, a Shift-drag draws a box, a mouse outlines what it hovers.
// Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { aimedAt, bench, clickAt, clickOn, key, named, pointer } from "./editor.harness.ts";
import { A, A_WALL, B, EMPTY, ON_A, ON_B, roundA, twoHouses } from "./selecting.harness.ts";

test("in Select a click on a house selects its part in Dach and outlines its meshes", () => {
  const { editor, calls } = bench(twoHouses());

  calls.length = 0;
  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.outline.selected).toEqual(A.meshes);
  // Picked on the release, not the press; nothing edited. The inspector reads the part's lengths.
  expect(named(calls).filter((name) => name !== "read" && name !== "elements")).toEqual(["pick"]);
  expect(editor.view.unsaved).toBe(false);

  clickAt(editor, A_WALL);

  expect(editor.view.selection).toEqual([A.part]);
});

test("in Select a click on empty ground clears the selection", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  clickAt(editor, EMPTY);

  expect(editor.view.selection).toEqual([]);
  expect(editor.view.outline.selected).toEqual([]);
});

test("in Select Shift-click adds a house and Ctrl-click on a selected one takes it out", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  clickAt(editor, ON_B, { held: { shift: true } });

  expect(editor.view.selection).toEqual([A.part, B.part]);
  expect(editor.view.outline.selected).toEqual([...A.meshes, ...B.meshes]);

  clickAt(editor, ON_A, { held: { ctrl: true } });

  expect(editor.view.selection).toEqual([B.part]);

  // A plain click selects only what it is on.
  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.part]);
});

test("in Select in Module a click on a roof selects its face, one on a wall its part on Buildings", () => {
  const { editor } = bench(twoHouses());

  editor.filter("module");
  clickAt(editor, ON_A);

  expect(editor.view.selection).toEqual([A.face]);
  expect(editor.view.outline.selected).toEqual([A.face]);
  // The click moved no camera (ADR 31).
  expect(editor.view.cameras["main"]?.kind).toBe("3d");

  clickAt(editor, A_WALL);

  expect(editor.view).toMatchObject({ level: "buildings", selection: [A.part] });
});

test("in Select in Verdrahtung a click on a house picks its roof face, and the level follows", () => {
  const { editor } = bench(twoHouses());

  editor.filter("verdrahtung");
  clickAt(editor, ON_A);

  expect(editor.view).toMatchObject({ level: "modules", selection: [A.face] });
});

test("in Select a plain drag over a house orbits and makes no engine call", () => {
  const { editor, calls } = bench(twoHouses());
  const before = editor.view.camera;

  calls.length = 0;
  aimedAt(editor, "down", ON_A);
  pointer(editor, "move", [500, 300]);
  pointer(editor, "up", [500, 300]);

  expect(editor.view.camera).not.toEqual(before);
  expect(editor.view.selection).toEqual([]);
  expect(named(calls)).toEqual([]);
});

test("in Select a Shift-drag draws a box and selects the parts wholly inside it", () => {
  const { editor } = bench(twoHouses());
  const before = editor.view.camera;
  const [from, to] = roundA(editor, 10);

  clickAt(editor, ON_B);
  pointer(editor, "down", from, { held: { shift: true } });
  pointer(editor, "move", to, { held: { shift: true } });

  // bun's toMatchObject writes its matchers into what it is given: the box is read by hand.
  const box = [...(editor.view.box?.from ?? []), ...(editor.view.box?.to ?? [])];

  [...from, ...to].forEach((value, i) => {
    expect(box[i]).toBeCloseTo(value, 6);
  });

  pointer(editor, "up", to, { held: { shift: true } });

  // Shift adds: B stays.
  expect(editor.view.selection).toEqual([B.part, A.part]);
  expect(editor.view.box).toBeUndefined();
  expect(editor.view.camera).toEqual(before);
});

test("in Select a Shift-drag box finds a house drawn here and one brought back by undo", () => {
  const { editor } = bench();
  const [from, to] = roundA(editor, 10);

  /** A Shift-drag round A, `adding` beside nothing. */
  const boxRound = (): void => {
    pointer(editor, "down", from, { held: { shift: true } });
    pointer(editor, "move", to, { held: { shift: true } });
    pointer(editor, "up", to, { held: { shift: true } });
  };

  editor.act("rectangle");
  clickOn(editor, [-2, 2]);
  clickOn(editor, [2, 2]);
  clickOn(editor, [2, -1]);
  editor.act("select");
  // The house drawn stands selected: a click on empty ground lets it go.
  clickOn(editor, [-8, -8]);
  boxRound();

  expect(editor.view.selection).toEqual([A.part]);

  key(editor, "Delete");
  boxRound();

  expect(editor.view.selection).toEqual([]);

  key(editor, "z", { ctrl: true });
  boxRound();

  expect(editor.view.selection).toEqual([A.part]);
});

test("in Select a Shift-drag box that cuts a house leaves it out", () => {
  const { editor } = bench(twoHouses());
  const [from, to] = roundA(editor, 10);
  const half: typeof to = [(from[0] + to[0]) / 2, to[1]];

  pointer(editor, "down", from, { held: { shift: true } });
  pointer(editor, "move", half, { held: { shift: true } });
  pointer(editor, "up", half, { held: { shift: true } });

  expect(editor.view.selection).toEqual([]);
});

test("in Select in Module a Shift-drag box selects the roof face and never a wall", () => {
  const { editor } = bench(twoHouses());
  const [from, to] = roundA(editor, 10);

  editor.filter("module");
  pointer(editor, "down", from, { held: { shift: true } });
  pointer(editor, "move", to, { held: { shift: true } });
  pointer(editor, "up", to, { held: { shift: true } });

  expect(editor.view.selection).toEqual([A.face]);
});

test("in Select a mouse outlines faintly what it hovers, a finger nothing", () => {
  const { editor } = bench(twoHouses());

  aimedAt(editor, "move", ON_A);

  expect(editor.view.outline.hovered).toEqual(A.meshes);
  expect(editor.view.selection).toEqual([]);

  const shown = editor.view;

  // Still over A: nothing new is published.
  aimedAt(editor, "move", [0.2, 3, 0.4]);

  expect(editor.view).toBe(shown);

  aimedAt(editor, "move", EMPTY);

  expect(editor.view.outline.hovered).toEqual([]);

  aimedAt(editor, "move", ON_A, { kind: "touch" });

  expect(editor.view.outline.hovered).toEqual([]);
});

test("in Select the hover outline goes when the mouse leaves and with what is deleted", () => {
  const { editor } = bench(twoHouses());

  aimedAt(editor, "move", ON_A);
  aimedAt(editor, "cancel", ON_A);

  expect(editor.view.outline.hovered).toEqual([]);

  aimedAt(editor, "move", ON_A);
  clickAt(editor, ON_A);
  editor.act("properties");
  key(editor, "Delete");

  expect(editor.view.outline.hovered).toEqual([]);
  expect(editor.view.properties).toEqual([]);
});

test("a filter change drops what it cannot pick and leaves a mode it does not offer", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "b");
  editor.filter("module");

  expect(editor.view).toMatchObject({ filter: "module", mode: "select", selection: [] });
  expect(editor.view.modes).toEqual(["select", "move", "rotate", "resize", "layRow"]);

  // A key works only in a filter that offers its mode.
  expect(key(editor, "b")).toBe(false);
  editor.act("rectangle");

  expect(editor.view.mode).toBe("select");

  editor.filter("dach");

  expect(editor.view.modes).toEqual([
    "select",
    "move",
    "rotate",
    "resize",
    "editShape",
    "line",
    "rectangle",
    "roofFromLines",
    "fence",
  ]);
  expect(() => {
    editor.filter("garten");
  }).toThrow("garten");
});
