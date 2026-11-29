/// <reference types="bun" />
// The editor's controller (#908, #922): pointer rays, keys and actions in; engine calls, the view
// state and the saved document out. Every editing test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { aimed, bench, clickOn, key, named, pointer, saved } from "./editor.harness.ts";
import { asked, writes } from "./line.harness.ts";

/** An empty scene's document once a rectangle's eleven ids were handed out and taken back. */
const UNDONE = '{"version":1,"nextId":12,"scene":{"buildings":[]}}';

test("an editor opens in Select with nothing unsaved, on the camera every editor opens on", () => {
  const { editor, calls } = bench();

  expect(editor.view).toMatchObject({ mode: "select", unsaved: false, camera: OPENING });
  // It may ask what stands there to frame it; it edits nothing.
  expect(writes(calls)).toEqual([]);
});

test("in Select a drag orbits the camera and makes no engine call", () => {
  const { editor, calls } = bench();
  const seen: number[] = [];

  calls.length = 0;

  const stop = editor.subscribe((view) => {
    seen.push(view.camera.azimuth);
  });

  pointer(editor, "down", [400, 300]);
  // A quarter of the canvas's height to the right and a twelfth down.
  pointer(editor, "move", [550, 350]);
  pointer(editor, "up", [550, 350]);

  // A drag as long as the canvas is high turns the camera once round.
  expect(editor.view.camera.azimuth).toBeCloseTo(OPENING.azimuth - 90 + 360, 9);
  expect(editor.view.camera.elevation).toBeCloseTo(OPENING.elevation + 30, 9);
  expect(editor.view.camera.target).toEqual(OPENING.target);
  expect(editor.view.camera.distance).toBe(OPENING.distance);
  expect(seen).toHaveLength(1);

  stop();
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [450, 300]);

  // A listener that stopped is told no more.
  expect(seen).toHaveLength(1);
  expect(editor.view).toMatchObject({ mode: "select", unsaved: false });
  expect(named(calls)).toEqual([]);
});

test("in Select a pointer that moves without a button down turns nothing", () => {
  const { editor } = bench();

  pointer(editor, "move", [100, 100]);
  pointer(editor, "move", [300, 200]);

  expect(editor.view.camera).toEqual(OPENING);
});

test("in Rectangle, chosen with B, two clicks draw a building as one undo step", () => {
  const { editor, engine, calls } = bench();

  expect(key(editor, "b")).toBe(true);
  expect(editor.view.mode).toBe("rectangle");

  clickOn(editor, [0, 0]);

  expect(writes(calls)).toEqual([]);
  expect(editor.view.unsaved).toBe(false);

  clickOn(editor, [4, -3]);

  expect(writes(calls)).toEqual(["apply"]);
  expect(asked(calls)).toEqual([
    [
      {
        op: "drawRectangle",
        corners: [
          [expect.closeTo(0, 9), expect.closeTo(0, 9)],
          [expect.closeTo(4, 9), expect.closeTo(-3, 9)],
        ],
        eaveHeight: 3,
      },
    ],
  ]);
  expect(saved(engine)).toStartWith('{"version":1,"nextId":12,"scene":{"buildings":[{"id":1,');
  // The mode sticks, and the next rectangle starts anew.
  expect(editor.view).toMatchObject({ mode: "rectangle", unsaved: true });
  expect(editor.view.rectangle).toBeUndefined();

  engine.undo();

  expect(saved(engine)).toBe(UNDONE);
});

test("in Rectangle the first corner shows with the pointer's place until the second click", () => {
  const { editor } = bench();

  key(editor, "b");
  clickOn(editor, [1, 2]);
  aimed(editor, "move", [5, -2]);

  expect(editor.view.rectangle?.from[0]).toBeCloseTo(1, 9);
  expect(editor.view.rectangle?.from[1]).toBeCloseTo(2, 9);
  expect(editor.view.rectangle?.to[0]).toBeCloseTo(5, 9);
  expect(editor.view.rectangle?.to[1]).toBeCloseTo(-2, 9);
});

test("in Rectangle a drag is the mode's own: the camera stays", () => {
  const { editor } = bench();

  key(editor, "b");
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [550, 350]);
  pointer(editor, "up", [550, 350]);

  expect(editor.view.camera).toEqual(OPENING);
});

test("in Rectangle a click above the horizon sets no corner", () => {
  const { editor, calls } = bench();

  // The camera down to the ground, looking level: the canvas's upper half is sky.
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [400, 100]);
  pointer(editor, "up", [400, 100]);
  key(editor, "b");
  pointer(editor, "down", [400, 100]);
  pointer(editor, "up", [400, 100]);

  expect(editor.view.rectangle).toBeUndefined();
  expect(writes(calls)).toEqual([]);
});

test("in Rectangle a second click the engine refuses draws nothing and keeps the corner", () => {
  const { editor, engine, calls } = bench();
  const empty = saved(engine);

  key(editor, "b");
  clickOn(editor, [2, 2]);
  clickOn(editor, [2, 2]);

  expect(writes(calls)).toEqual(["apply"]);
  expect(calls.find(({ name }) => name === "apply")?.result).toHaveProperty("refused");
  expect(saved(engine)).toBe(empty);
  expect(editor.view.unsaved).toBe(false);
  expect(editor.view.rectangle).toBeDefined();
});

test("Esc takes back one step at a time: Rectangle's corner, then the mode", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view.mode).toBe("rectangle");
  expect(editor.view.rectangle).toBeUndefined();

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view.mode).toBe("select");

  expect(key(editor, "Escape")).toBe(false);
  expect(writes(calls)).toEqual([]);
});

test("a mode is chosen as an action too, and leaving Rectangle drops its corner", () => {
  const { editor } = bench();

  editor.act("rectangle");
  clickOn(editor, [0, 0]);
  editor.act("select");

  expect(editor.view.mode).toBe("select");
  expect(editor.view.rectangle).toBeUndefined();

  editor.act("rectangle");

  expect(editor.view.rectangle).toBeUndefined();
});

test("a key the editor has no use for is left to the browser", () => {
  const { editor } = bench();

  expect(key(editor, "b", { ctrl: true })).toBe(false);
  expect(key(editor, "q")).toBe(false);
  expect(editor.view.mode).toBe("select");
});
