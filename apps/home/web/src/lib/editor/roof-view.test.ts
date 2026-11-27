/// <reference types="bun" />
// The roof view (ADR 32 *Roof view*, #908, #927): a click on a roof face in the Module filter
// faces it square on, orthographic, its eave level at the bottom, framed between the canvas's
// zones. Asserted as where the camera shows the scene. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import { expect, test } from "bun:test";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Filter } from "../../../../../../packages/builder/src/editor/filter.ts";
import {
  bench,
  CANVAS,
  clickAt,
  key,
  pointer,
  saved,
  shownAt,
  type Benched,
} from "./editor.harness.ts";

/** The fixed zones along the canvas's top and bottom, in pixels. */
const ZONES = { top: 56, right: 0, bottom: 40, left: 0 } as const;

/** A hip-roofed house over 11 × 9 m round the origin, its eaves 5.5 m high, at 25°, its
 * overhang 0.5 m: roof faces west 11, south 12, east 13 and north 14. */
function hipRoofHouse(): string {
  const { engine } = bench();

  engine.apply({ op: "placeTemplate", template: "hipRoofHouse", corner: [-5.5, -4.5] });

  return saved(engine);
}

const SOUTH = 12;
const EAST = 13;

const SLOPE = Math.tan((25 * Math.PI) / 180);

/** The eave's height, its overhang 0.5 m out, and the ridge's. */
const [EAVE_Y, RIDGE_Y] = [5.5 - 0.5 * SLOPE, 5.5 + 4.5 * SLOPE];

/** A place on the south face, its eave's two ends and its ridge's. */
const ON_SOUTH = [0, EAVE_Y + 2.5 * SLOPE, 2.5] as const;

const EAVE = [
  [-6, EAVE_Y, 5],
  [6, EAVE_Y, 5],
] as const;

const RIDGE = [
  [-1, RIDGE_Y, 0],
  [1, RIDGE_Y, 0],
] as const;

/** Inside the east face, clear of the south face seen square on. */
const ON_EAST = [13 / 3, (EAVE_Y * 2 + RIDGE_Y) / 3, 0] as const;

/** The mesh crosses as 32-bit floats: a pixel is judged to a thousandth. */
const PX = 3;

/** An editor on the hip-roofed house in Module, its canvas's zones told. */
function onModule(opening: Benched = {}): ReturnType<typeof bench> {
  const benched = bench(hipRoofHouse(), opening);

  benched.editor.canvas({ ...CANVAS, zones: ZONES });
  benched.editor.filter(opening.filters?.[0].name ?? "module");

  return benched;
}

test("in Select in Module a click on a roof face shows it square on, eave level at the bottom, between the zones", () => {
  const { editor } = onModule();

  clickAt(editor, ON_SOUTH);

  expect(editor.view.selection).toEqual([SOUTH]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: SOUTH });
  expect(editor.view.camera.orthographic).toBe(true);
  // Facing the face down its normal: from the south, 90° less its pitch up.
  expect(editor.view.camera.azimuth).toBeCloseTo(0, 5);
  expect(editor.view.camera.elevation).toBeCloseTo(65, 5);

  const [west, east] = [shownAt(editor, EAVE[0]), shownAt(editor, EAVE[1])];
  const ridge = shownAt(editor, RIDGE[0]);

  // The eave lies level at the bottom and spans the canvas less 24 px each side.
  expect(west[0]).toBeCloseTo(24, PX);
  expect(east[0]).toBeCloseTo(CANVAS.width - 24, PX);
  expect(west[1]).toBeCloseTo(east[1], PX);
  expect(ridge[1]).toBeLessThan(west[1]);
  // Centred between the zones, top and bottom.
  expect((ridge[1] + west[1]) / 2).toBeCloseTo(
    ZONES.top + (CANVAS.height - ZONES.top - ZONES.bottom) / 2,
    PX,
  );
});

test("in Select the roof view's orbit is locked: a drag pans it", () => {
  const { editor } = onModule();

  clickAt(editor, ON_SOUTH);

  const { azimuth, elevation } = editor.view.camera;
  const eave = shownAt(editor, EAVE[0]);

  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [440, 320]);
  pointer(editor, "up", [440, 320]);

  expect(editor.view.camera).toMatchObject({ azimuth, elevation, orthographic: true });
  expect(shownAt(editor, EAVE[0])[0]).toBeCloseTo(eave[0] + 40, PX);
  expect(shownAt(editor, EAVE[0])[1]).toBeCloseTo(eave[1] + 20, PX);
});

test("in Select a click on the roof view's own face keeps the camera where it was panned", () => {
  const { editor } = onModule();

  clickAt(editor, ON_SOUTH);
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [440, 320]);
  pointer(editor, "up", [440, 320]);

  const panned = editor.view.camera;

  clickAt(editor, ON_SOUTH);

  expect(editor.view.selection).toEqual([SOUTH]);
  expect(editor.view.camera).toEqual(panned);
});

test("in Select a click on a neighbouring face jumps to it; Back restores the camera", () => {
  const { editor } = onModule();
  const before = editor.view.camera;

  clickAt(editor, ON_SOUTH);
  clickAt(editor, ON_EAST);

  expect(editor.view.selection).toEqual([EAST]);
  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: EAST });
  expect(editor.view.camera.azimuth).toBeCloseTo(90, 5);

  editor.look("back");

  // As it was before the first roof view, not the face jumped from.
  expect(editor.view.cameras["main"]).toEqual({ kind: "3d", camera: before });
  expect(editor.view.selection).toEqual([EAST]);
});

test("in Select a small face's roof view comes no closer than 4 m across", () => {
  const { editor, engine } = onModule();

  engine.apply({
    op: "placeDormer",
    dormer: "schleppgaube",
    face: SOUTH,
    middle: [0, 2.5],
    width: 1.5,
    depth: 1,
  });
  editor.filter("dach");
  editor.filter("module");
  clickAt(editor, ON_SOUTH);

  // The dormer's roof, not the face it stands on.
  expect(editor.view.selection).not.toEqual([SOUTH]);
  expect(editor.view.cameras["main"]?.kind).toBe("roof");

  // The view's right runs east: 1 m across is a quarter of the canvas.
  const [y, z] = [6, 3];

  expect(shownAt(editor, [1, y, z])[0] - shownAt(editor, [0, y, z])[0]).toBeCloseTo(
    CANVAS.width / 4,
    PX,
  );
});

test("in Select Esc closes the menu, then leaves the mode, then the roof view", () => {
  const roofs: Filter = { name: "roofs", pickable: ["face"], modes: ["select", "rectangle"] };
  const { editor } = onModule({ filters: [roofs] });
  const before = editor.view.camera;

  clickAt(editor, ON_SOUTH);
  clickAt(editor, ON_SOUTH, { button: 2 });
  editor.act("rectangle");
  clickAt(editor, ON_SOUTH, { button: 2 });

  expect(editor.view.menu).toBeDefined();

  key(editor, "Escape");

  expect(editor.view).toMatchObject({ mode: "rectangle" });
  expect(editor.view.cameras["main"]?.kind).toBe("roof");

  key(editor, "Escape");

  expect(editor.view).toMatchObject({ mode: "select" });
  expect(editor.view.cameras["main"]?.kind).toBe("roof");

  expect(key(editor, "Escape")).toBe(true);
  expect(editor.view.camera).toEqual(before);
  expect(key(editor, "Escape")).toBe(false);
});

test("in Select Dach, Verdrahtung and Equipment open no roof view", () => {
  const choosing = [
    (editor: Editor) => {
      editor.filter("dach");
    },
    (editor: Editor) => {
      editor.filter("verdrahtung");
    },
    (editor: Editor) => {
      editor.filter("equipment");
    },
  ];

  for (const choose of choosing) {
    const { editor } = onModule();

    choose(editor);
    clickAt(editor, ON_SOUTH);

    expect(editor.view.cameras["main"]?.kind).toBe("3d");
  }
});

test("in Select leaving the Module filter, or the face going, leaves the roof view", () => {
  const { editor } = onModule();
  const before = editor.view.camera;

  clickAt(editor, ON_SOUTH);
  editor.filter("verdrahtung");

  expect(editor.view.cameras["main"]).toEqual({ kind: "3d", camera: before });

  // Module never deletes a face: Dach takes it out, and Module's redo does it again.
  editor.filter("module");
  clickAt(editor, ON_SOUTH);
  editor.filter("dach");
  key(editor, "Delete");
  key(editor, "z", { ctrl: true });
  editor.filter("module");
  clickAt(editor, ON_SOUTH);

  expect(editor.view.cameras["main"]).toMatchObject({ kind: "roof", face: SOUTH });

  key(editor, "z", { ctrl: true, shift: true });

  expect(editor.view.cameras["main"]?.kind).toBe("3d");
});

test("in Select the roof view is never the view a browser keeps", () => {
  let text: string | null = null;
  const views = { read: () => text, write: (written: string) => void (text = written) };
  const { editor } = onModule({ views });
  const before = editor.view.camera;

  clickAt(editor, ON_SOUTH);
  pointer(editor, "down", [400, 300]);
  pointer(editor, "move", [440, 320]);
  pointer(editor, "up", [440, 320]);

  expect(bench(hipRoofHouse(), { views }).editor.view.cameras["main"]).toEqual({
    kind: "3d",
    camera: before,
  });
});
