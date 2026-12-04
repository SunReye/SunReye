/// <reference types="bun" />
// The editor's cameras (#908 *Cameras*, #927): the 3D and the Plan camera of one controller, side
// by side or switched, and navigation in every mode. Asserted as camera state and where it shows
// the scene, never as pixels drawn. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { OPENING } from "../../../../../../packages/builder/src/editor/camera.ts";
import { bench, clickAt, key, keyUp, named, pointer, shownAt, wheel } from "./editor.harness.ts";
import { placingOf, outlineOf } from "./draw-building.harness.ts";
import { asked, writes } from "./line.harness.ts";
import { A, ON_A, twoHouses } from "./selecting.harness.ts";

/** That `pixel` is `expected` to a millionth of a pixel. */
function at(pixel: readonly [number, number], expected: readonly [number, number]): void {
  expect(pixel[0]).toBeCloseTo(expected[0], 6);
  expect(pixel[1]).toBeCloseTo(expected[1], 6);
}

test("in Select the Plan camera looks straight down, keeps the selection, and a drag pans it", () => {
  const { editor, calls } = bench(twoHouses());

  clickAt(editor, ON_A);
  editor.look("plan");

  expect(editor.view.cameras["main"]?.kind).toBe("plan");
  expect(editor.view.camera).toMatchObject({
    orthographic: true,
    elevation: 90,
    azimuth: 0,
  });
  expect(editor.view).toMatchObject({ mode: "select", selection: [A.part] });

  // North up: a place north of another shows straight above it.
  const origin = shownAt(editor, [0, 0, 0]);

  const north = shownAt(editor, [0, 0, -5]);

  expect(north[0]).toBeCloseTo(origin[0], 6);
  expect(north[1]).toBeLessThan(origin[1]);
  // A house on top of the ground shows where its foot does: no perspective.
  at(shownAt(editor, [3, 3, 1]), shownAt(editor, [3, 0, 1]));

  calls.length = 0;
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [500, 250]);
  pointer(editor, "up", [500, 250]);

  // The ground under the pointer went with it; the camera did not turn.
  at(shownAt(editor, [0, 0, 0]), [origin[0] + 100, origin[1] - 50]);
  expect(editor.view.camera).toMatchObject({
    orthographic: true,
    elevation: 90,
    azimuth: 0,
  });
  expect(named(calls)).toEqual([]);

  // A click from above picks as in 3D.
  clickAt(editor, [0, 3, 0.5]);

  expect(editor.view.selection).toEqual([A.part]);
});

test("in Select two canvases side by side share the selection, each turning its own camera", () => {
  const { editor } = bench(twoHouses(), {
    canvases: { plan: "plan", model: "3d" },
  });

  expect(editor.view.cameras["plan"]?.kind).toBe("plan");
  expect(editor.view.cameras["model"]?.kind).toBe("3d");

  clickAt(editor, [0, 3, 0.5], { canvas: "plan" });

  expect(editor.view.selection).toEqual([A.part]);

  const plan = editor.view.cameras["plan"];

  pointer(editor, "down", [400, 300], { canvas: "model" });
  pointer(editor, "move", [500, 300], { canvas: "model" });
  pointer(editor, "up", [500, 300], { canvas: "model" });

  // The 3D canvas orbited; the plan stayed where it was, and so did the selection.
  expect(editor.view.cameras["model"]?.camera.azimuth).not.toBe(OPENING.azimuth);
  expect(editor.view.cameras["plan"]).toBe(plan);
  expect(editor.view.selection).toEqual([A.part]);

  editor.act("rectangle");

  expect(editor.view.mode).toBe("rectangle");
});

test("in Select the wheel zooms to the cursor in 3D and in the Plan camera, never the engine", () => {
  const { editor, calls } = bench(twoHouses());

  for (const look of ["3d", "plan"] as const) {
    editor.look(look);

    const under = shownAt(editor, [5, 0, 3]);
    const { distance } = editor.view.camera;

    calls.length = 0;
    wheel(editor, under, -120);

    // Nearer, and the ground under the cursor is still under it.
    expect(editor.view.camera.distance).toBeLessThan(distance);
    at(shownAt(editor, [5, 0, 3]), under);

    wheel(editor, under, 240);

    expect(editor.view.camera.distance).toBeGreaterThan(distance);
    at(shownAt(editor, [5, 0, 3]), under);
    expect(named(calls)).toEqual([]);
  }
});

test("zooming beside the horizon in a side view keeps the plant in sight", () => {
  const { editor, later } = bench(twoHouses());

  editor.look("south");
  later(600);

  const before = shownAt(editor, ON_A);

  wheel(editor, [400, 301], -120);

  const after = shownAt(editor, ON_A);

  expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(150);
});

test("in Rectangle the middle button and a drag with Space held pan the 3D camera, drawing nothing", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("rectangle");

  const { azimuth, elevation, target: aimed } = editor.view.camera;
  const target = shownAt(editor, aimed);

  calls.length = 0;
  pointer(editor, "down", [400, 300], { button: 1 });
  pointer(editor, "move", [450, 280], { button: 1 });
  pointer(editor, "up", [450, 280], { button: 1 });

  // What the camera looked at went with the pointer; the camera did not turn.
  at(shownAt(editor, aimed), [target[0] + 50, target[1] - 20]);
  expect(editor.view.camera).toMatchObject({ azimuth, elevation });

  expect(key(editor, " ")).toBe(true);
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [380, 300]);
  pointer(editor, "up", [380, 300]);

  keyUp(editor, " ");

  at(shownAt(editor, aimed), [target[0] + 30, target[1] - 20]);
  expect(editor.view).toMatchObject({ mode: "rectangle" });
  expect(editor.view.rectangle).toBeUndefined();
  expect(named(calls)).toEqual([]);

  // Space let go, a click is the mode's again.
  pointer(editor, "down", [380, 300]);
  pointer(editor, "up", [380, 300]);

  expect(editor.view.rectangle).toBeDefined();
});

test("in Rectangle a second finger takes the gesture back, and two fingers pan and zoom", () => {
  const { editor, calls } = bench(twoHouses());

  editor.act("rectangle");
  editor.look("plan");

  const { distance } = editor.view.camera;

  calls.length = 0;
  pointer(editor, "down", [300, 300], { kind: "touch", id: 1 });
  pointer(editor, "down", [500, 300], { kind: "touch", id: 2 });
  // Apart about their middle: nearer, the ground at the middle stays under it.
  pointer(editor, "move", [200, 300], { kind: "touch", id: 1 });
  pointer(editor, "move", [600, 300], { kind: "touch", id: 2 });

  expect(editor.view.camera.distance).toBeCloseTo(distance / 2, 9);

  // Both 30 pixels down: what was under them follows.
  const under = shownAt(editor, [2, 0, 1]);

  pointer(editor, "move", [200, 330], { kind: "touch", id: 1 });
  pointer(editor, "move", [600, 330], { kind: "touch", id: 2 });

  at(shownAt(editor, [2, 0, 1]), [under[0], under[1] + 30]);

  pointer(editor, "up", [200, 330], { kind: "touch", id: 1 });
  pointer(editor, "move", [650, 400], { kind: "touch", id: 2 });
  pointer(editor, "up", [650, 400], { kind: "touch", id: 2 });

  // No corner was set by either finger, and nothing reached the engine.
  expect(editor.view.rectangle).toBeUndefined();
  expect(writes(calls)).toEqual([]);
});

test("in Gebäude zeichnen in the Plan camera, turned, three clicks draw a building at the places clicked", () => {
  const { editor, calls, later } = bench();

  editor.look("plan");
  editor.look("northUp");
  later(600);
  key(editor, "b");

  for (const corner of [
    [-3, 0, 2],
    [1, 0, 2],
  ] as const) {
    pointer(editor, "down", shownAt(editor, corner));
    pointer(editor, "up", shownAt(editor, corner));
  }

  pointer(editor, "move", shownAt(editor, [1, 0, -2]));

  expect(outlineOf(editor)[0]?.[0]).toBe(-3);
  expect(outlineOf(editor)[2]?.[1]).toBe(-2);

  pointer(editor, "down", shownAt(editor, [1, 0, -2]));
  pointer(editor, "up", shownAt(editor, [1, 0, -2]));

  // The wall west to east, the depth north of it: the roof stands from the wall's end, turned
  // round, so its depth runs north.
  expect(asked(calls)).toHaveLength(1);
  expect(placingOf(asked(calls)[0]?.[0])).toEqual({
    op: "placeRoof",
    roof: "satteldach",
    corner: [1, 2],
    width: 4,
    depth: 4,
    eaveHeight: 3,
    turn: 180,
  });
});
