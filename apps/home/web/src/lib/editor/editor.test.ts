/// <reference types="bun" />
// The editor's controller (#908, #922): pointer rays, keys and actions in; engine calls, the view
// state and the saved document out. Every editing test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- calls carry answers, whose meshes are typed arrays. */
import { expect, test } from "bun:test";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { cornersOf, eavesOf, outlineOf, placingOf, rounded } from "./draw-building.harness.ts";
import { aimed, bench, clickOn, key, named, pointer, saved } from "./editor.harness.ts";
import { applied, writes } from "./line.harness.ts";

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

test("Gebäude zeichnen, chosen with B: two clicks set a wall, a third its depth, one undo step", () => {
  const { editor, engine, calls } = bench();

  expect(key(editor, "b")).toBe(true);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "corner" });

  clickOn(editor, [0, 0]);

  expect(editor.view.waits).toBe("wall");

  clickOn(editor, [3, 4]);

  expect(editor.view.waits).toBe("depth");
  expect(writes(calls)).toEqual([]);

  // Five metres square to the wall, to its left seen from its start.
  clickOn(editor, [-4, 3]);

  expect(writes(calls)).toEqual(["apply"]);
  expect(placingOf(applied(calls)[0])).toEqual({
    op: "placeRoof",
    roof: "satteldach",
    corner: [0, 0],
    width: 5,
    depth: 5,
    eaveHeight: 3,
    pitch: 35,
    turn: rounded((Math.atan2(4, 3) * 180) / Math.PI),
  });
  expect(cornersOf(engine)).toEqual(["-1,7", "-4,3", "0,0", "3,4"]);
  // The first wall is an eave, its face at 35°.
  expect(eavesOf(engine)).toContainEqual({ eave: "0,0 3,4", pitch: 35 });
  // It stands selected; the mode stays for the next one.
  expect(editor.view.selection).toEqual([1]);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "corner", unsaved: true });
  expect(editor.view.rectangle).toBeUndefined();

  engine.undo();

  // The ids handed out stay taken.
  expect(saved(engine)).toEndWith('"scene":{"buildings":[]}}');
});

test("Gebäude zeichnen: a depth on the wall's other side keeps the first wall the eave", () => {
  const { editor, engine } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [3, 4]);
  clickOn(editor, [4, -3]);

  expect(cornersOf(engine)).toEqual(["0,0", "3,4", "4,-3", "7,1"]);
  expect(eavesOf(engine)).toContainEqual({ eave: "0,0 3,4", pitch: 35 });
});

test("Gebäude zeichnen: a wall drawn west keeps its first wall the eave too", () => {
  const { editor, engine } = bench();

  key(editor, "b");
  clickOn(editor, [6, 0]);
  clickOn(editor, [0, 0]);
  clickOn(editor, [3, 4]);

  expect(cornersOf(engine)).toEqual(["0,0", "0,4", "6,0", "6,4"]);
  expect(eavesOf(engine)).toContainEqual({ eave: "0,0 6,0", pitch: 35 });
});

test("Gebäude zeichnen shows the wall, then the rectangle, following the pointer", () => {
  const { editor } = bench();

  key(editor, "b");
  aimed(editor, "move", [1, 2]);

  expect(editor.view.rectangle).toBeUndefined();

  clickOn(editor, [1, 2]);
  aimed(editor, "move", [5, 2]);

  expect(outlineOf(editor)).toEqual([
    [1, 2],
    [5, 2],
  ]);

  clickOn(editor, [5, 2]);
  aimed(editor, "move", [4, -1]);

  expect(outlineOf(editor)).toEqual([
    [1, 2],
    [5, 2],
    [5, -1],
    [1, -1],
  ]);
});

test("Gebäude zeichnen: a second click on the first corner sets no wall", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [2, 2]);
  clickOn(editor, [2, 2]);

  expect(editor.view.waits).toBe("wall");
  expect(writes(calls)).toEqual([]);
});

test("Gebäude zeichnen: a third click the engine refuses draws nothing and keeps the wall", () => {
  const { editor, engine, calls } = bench();
  const empty = saved(engine);

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);
  // On the wall's line: no depth.
  clickOn(editor, [6, 0]);

  expect(calls.find(({ name }) => name === "apply")?.result).toHaveProperty("refused");
  expect(saved(engine)).toBe(empty);
  expect(editor.view).toMatchObject({ waits: "depth", unsaved: false });
});

test("Gebäude zeichnen: a drag is the mode's own, the camera stays", () => {
  const { editor } = bench();

  key(editor, "b");
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [550, 350]);
  pointer(editor, "up", [550, 350]);

  expect(editor.view.camera).toEqual(OPENING);
});

test("Gebäude zeichnen: a click above the horizon sets no corner", () => {
  const { editor, calls } = bench();

  // The camera down to the ground, looking level: the canvas's upper half is sky.
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [400, 100]);
  pointer(editor, "up", [400, 100]);
  key(editor, "b");
  pointer(editor, "down", [400, 100]);
  pointer(editor, "up", [400, 100]);

  expect(editor.view.waits).toBe("corner");
  expect(writes(calls)).toEqual([]);
});

test("Esc takes back one click at a time in Gebäude zeichnen, then leaves the mode", () => {
  const { editor, calls } = bench();

  key(editor, "b");
  clickOn(editor, [0, 0]);
  clickOn(editor, [4, 0]);

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "wall" });
  expect(outlineOf(editor)[0]).toEqual([0, 0]);

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view).toMatchObject({ mode: "rectangle", waits: "corner" });
  expect(editor.view.rectangle).toBeUndefined();

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view.mode).toBe("select");
  expect(editor.view.waits).toBeUndefined();

  expect(key(editor, "Escape")).toBe(false);
  expect(writes(calls)).toEqual([]);
});

test("a mode is chosen as an action too, and leaving Gebäude zeichnen drops its clicks", () => {
  const { editor } = bench();

  editor.act("rectangle");
  clickOn(editor, [0, 0]);
  editor.act("select");

  expect(editor.view.mode).toBe("select");
  expect(editor.view.rectangle).toBeUndefined();

  editor.act("rectangle");

  expect(editor.view).toMatchObject({ waits: "corner" });
  expect(editor.view.rectangle).toBeUndefined();
});

test("a key the editor has no use for is left to the browser", () => {
  const { editor } = bench();

  expect(key(editor, "b", { ctrl: true })).toBe(false);
  expect(key(editor, "q")).toBe(false);
  expect(editor.view.mode).toBe("select");
});
