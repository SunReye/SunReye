/// <reference types="bun" />
// Framing (ADR 32 *Framing the scene*, #908): a canvas with no kept view opens on the stored
// house filling it between its zones; a template placed, a draft restored and a preset view frame
// it again. Asserted as where the published camera shows the model's corners.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor and engine under test, read in place. */
import { expect, test } from "bun:test";
import type { Engine } from "@sunreye/scene";
import {
  OPENING,
  pixelOf,
  type Canvas,
  type Pixel,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import { bench, CANVAS, clickAt, key, pointer, saved, storage } from "./editor.harness.ts";
import { EMPTY, ON_A, twoHouses } from "./selecting.harness.ts";

const RIGHT = { button: 2 } as const;

const NO_ZONES = { top: 0, right: 0, bottom: 0, left: 0 } as const;

/** Every corner of every mesh the engine holds, x, y and z: its buildings' and what stands on
 * the ground. */
function places(engine: Engine): (readonly [number, number, number])[] {
  const wholes = engine.elements().filter(({ id, building }) => id === building);
  const reading = engine.read(wholes.map(({ id }) => id));

  if ("refused" in reading) throw new Error(reading.refused.code);

  return [...reading.meshes.values()].flatMap(({ positions }) =>
    Array.from({ length: positions.length / 3 }, (_, i) => {
      const [x = 0, y = 0, z = 0] = positions.slice(i * 3, i * 3 + 3);

      return [x, y, z] as const;
    }),
  );
}

/** Where canvas `name`'s camera shows every corner of every mesh the engine holds. */
function corners(editor: Editor, engine: Engine, canvas: Canvas, name = "main"): Pixel[] {
  const camera = editor.view.cameras[name]?.camera ?? editor.view.camera;

  return places(engine).map((place) => {
    const pixel = pixelOf(camera, canvas, place);

    if (pixel === undefined) throw new RangeError("a corner is behind the camera");

    return pixel;
  });
}

/** That the model fills `canvas` between its zones: every corner at least 24 px inside, and the
 * model reaching to within 60 px of that margin across or upward. */
function framed(editor: Editor, engine: Engine, canvas: Canvas = CANVAS, name = "main"): void {
  const { top, right, bottom, left } = canvas.zones ?? NO_ZONES;
  const seen = corners(editor, engine, canvas, name);
  const xs = seen.map(([x]) => x);
  const ys = seen.map(([, y]) => y);

  const gaps = [
    Math.min(...xs) - left,
    canvas.width - right - Math.max(...xs),
    Math.min(...ys) - top,
    canvas.height - bottom - Math.max(...ys),
  ] as const;

  expect(seen.length).toBeGreaterThan(0);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24 - 1e-6);
  expect(Math.min(gaps[0] + gaps[1], gaps[2] + gaps[3])).toBeLessThan(2 * 24 + 120);
}

test("in Select an empty scene opens on the opening camera", () => {
  expect(bench().editor.view.camera).toEqual(OPENING);
});

test("in Select a stored house fills the canvas it opens on, in 3D and in the Plan camera", () => {
  const { editor, engine } = bench(twoHouses());

  framed(editor, engine);
  // The turn it opens with is the opening camera's.
  expect(editor.view.camera).toMatchObject({
    azimuth: OPENING.azimuth,
    elevation: OPENING.elevation,
  });

  editor.look("plan");

  framed(editor, engine);
});

test("the editor opens on the plant while Plan shows the surrounding ground objects", () => {
  const { engine: building } = bench(twoHouses());

  building.apply({
    op: "add",
    object: { kind: "obstacle", obstacle: { kind: "tree", crown: "broadleaf" } },
    place: { ground: [-160, 140] },
  });

  const { editor, engine } = bench(saved(building));

  expect(editor.view.camera.distance).toBeLessThan(75);

  editor.look("plan");

  framed(editor, engine);
});

test("reopening the editor brings the plant back when a kept view has panned away", () => {
  const views = storage();
  const first = bench(twoHouses(), { views });

  pointer(first.editor, "down", [400, 300], { button: 1 });
  pointer(first.editor, "move", [2400, 330], { button: 1 });
  pointer(first.editor, "up", [2400, 330], { button: 1 });

  const { editor, engine } = bench(twoHouses(), { views });

  framed(editor, engine);
});

test("in Select a camera not moved since it was framed frames the scene again when shown", () => {
  const { editor, engine } = bench(twoHouses());

  // A tree beside the houses: the Plan camera was framed before it stood.
  clickAt(editor, EMPTY, RIGHT);
  editor.act("add.broadleaf", "menu");
  editor.look("plan");

  framed(editor, engine);
});

test("in Select a camera the user moved is shown as it was left, not framed", () => {
  const { editor } = bench(twoHouses());

  editor.look("plan");
  pointer(editor, "down", [400, 300], { button: 1 });
  pointer(editor, "move", [460, 330], { button: 1 });
  pointer(editor, "up", [460, 330], { button: 1 });

  const panned = editor.view.camera;

  editor.look("3d");
  clickAt(editor, EMPTY, RIGHT);
  editor.act("add.broadleaf", "menu");
  editor.look("plan");

  expect(editor.view.camera).toEqual(panned);
});

test("in Select a view the browser kept is opened as it was kept, not framed", () => {
  const views = storage();
  const first = bench(twoHouses(), { views });

  pointer(first.editor, "down", [400, 300], { button: 1 });
  pointer(first.editor, "move", [460, 330], { button: 1 });
  pointer(first.editor, "up", [460, 330], { button: 1 });

  const left = first.editor.view.camera;
  const { editor } = bench(twoHouses(), { views });

  expect(editor.view.camera).toEqual(left);
});

test("in Select a canvas told its size again keeps its camera: only the first size frames", () => {
  const { editor } = bench(twoHouses());

  pointer(editor, "down", [400, 300], { button: 1 });
  pointer(editor, "move", [460, 330], { button: 1 });
  pointer(editor, "up", [460, 330], { button: 1 });

  const panned = editor.view.camera;

  editor.canvas({ width: 900, height: 500 });

  expect(editor.view.camera).toBe(panned);
});

test("in Select a template placed is framed between the canvas's zones", () => {
  const { editor, engine } = bench();
  const canvas = { width: 414, height: 800, zones: { top: 64, right: 0, bottom: 76, left: 64 } };

  editor.canvas(canvas);
  editor.act("template.detachedHouse");

  framed(editor, engine, canvas);
  expect(editor.view.flying).toBe(false);
});

test("in Select a template placed is framed on both canvases side by side", () => {
  const { editor, engine } = bench(undefined, { canvases: { plan: "plan", model: "3d" } });

  editor.act("template.lHouse");

  framed(editor, engine, CANVAS, "plan");
  framed(editor, engine, CANVAS, "model");
});

test("in Select a draft restored is framed", () => {
  const drafts = storage();
  const crashing = bench(undefined, { drafts });

  crashing.editor.act("template.bungalow");
  crashing.idle();

  const { editor, engine } = bench(undefined, { drafts });

  expect(editor.view.camera).toEqual(OPENING);

  editor.act("restore");

  framed(editor, engine);
});

test("in Select a preset view lands framing the house from its side", () => {
  const { editor, engine, later } = bench(twoHouses());

  // Zoomed out and panned off: the preset brings the house back.
  editor.wheel({ ray: { origin: [0, 50, 0], direction: [0, -1, 0] }, delta: 600 });
  pointer(editor, "down", [400, 300], { button: 1 });
  pointer(editor, "move", [700, 500], { button: 1 });
  pointer(editor, "up", [700, 500], { button: 1 });

  for (const preset of ["west", "top", "isometric", "south"] as const) {
    editor.look(preset);
    later(600);

    framed(editor, engine);
  }

  expect(editor.view.camera).toMatchObject({ azimuth: 0, elevation: 0 });
});

test("in Select a preset view of an empty scene turns the camera where it stands", () => {
  const { editor, later } = bench();

  editor.look("west");
  later(600);

  expect(editor.view.camera).toEqual({ ...OPENING, azimuth: 270, elevation: 0 });
});

test("in Select deleting the last house leaves the camera where it was", () => {
  const { editor } = bench(twoHouses());
  const before = editor.view.camera;

  clickAt(editor, ON_A);
  key(editor, "Delete");

  expect(editor.view.camera).toBe(before);
});

test("in Select a framed view is not the browser's to keep: the next open frames what stands then", () => {
  const views = storage();
  const { editor } = bench(twoHouses(), { views });

  // Any pointer makes the views look at what to keep.
  pointer(editor, "move", [400, 300]);

  expect(views.text).toBeNull();

  const empty = storage();
  const started = bench(undefined, { views: empty });

  started.editor.act("template.detachedHouse");
  pointer(started.editor, "move", [400, 300]);

  expect(empty.text).toBeNull();
});

test("in Select a canvas with no room frames nothing and keeps its camera", () => {
  const { editor } = bench();

  editor.canvas({ width: 0, height: 0 });
  editor.act("template.detachedHouse");

  expect(editor.view.camera).toEqual(OPENING);
});
