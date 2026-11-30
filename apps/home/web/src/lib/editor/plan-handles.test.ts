/// <reference types="bun" />
// The modes' handles in the Plan camera (ADR 31 *Handles per mode*, ADR 32): orthographic, its eye
// 1000 m back, it shows each handle on the canvas at about the size the orbit does. Asserted as
// where the camera shows them. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import { expect, test } from "bun:test";
import type { Vec3 } from "../../../../../../packages/builder/src/editor/camera.ts";
import type { Editor } from "../../../../../../packages/builder/src/editor/editor.ts";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { bench, CANVAS, clickAt, documentOf, key, shownAt } from "./editor.harness.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";
import { ON_A, twoHouses } from "./selecting.harness.ts";
import { shownHandles } from "./transform.harness.ts";

/** Where a fixed handle stands: a dot's place, or a line's ends. */
const placesOf = (handle: Handle): readonly Vec3[] =>
  "from" in handle && "to" in handle ? [handle.from, handle.to] : "at" in handle ? [handle.at] : [];

/** Each of `places` shown on the canvas. */
function expectOnCanvas(editor: Editor, places: readonly Vec3[]): void {
  expect(places.length).toBeGreaterThan(0);

  for (const place of places) {
    const [x, y] = shownAt(editor, place);

    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(CANVAS.width);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(CANVAS.height);
  }
}

/** Move's free square's middle, or Rotate's ring's. */
function middleOf(handles: readonly Handle[]): Vec3 {
  for (const handle of handles) {
    if (handle.handle === "free") return handle.at;

    if (handle.handle === "ring") return handle.centre;
  }

  throw new TypeError("no gizmo");
}

/** Move's first arrow from foot to head, or Rotate's ring's radius out from `middle`. */
function reachOf([handle]: readonly Handle[], middle: Vec3): readonly [Vec3, Vec3] {
  if (handle?.handle === "arrow") return [handle.from, handle.to];

  const radius = handle?.handle === "ring" ? handle.radius : 0;

  return [middle, [middle[0] + radius, middle[1], middle[2]]];
}

/** Move's or Rotate's gizmo: its middle shown on the canvas, and its reach about a sixth of the
 * canvas as in the orbit: not a sliver, and not kilometres long as when sized by the eye's
 * distance. */
function expectGizmo(editor: Editor): void {
  const { handles } = editor.view;
  const middle = middleOf(handles);

  expectOnCanvas(editor, [middle]);

  const [from = [0, 0], to = [0, 0]] = reachOf(handles, middle).map((place) =>
    shownAt(editor, place),
  );

  const pixels = Math.hypot(to[0] - from[0], to[1] - from[1]);

  expect(pixels).toBeGreaterThan(40);
  expect(pixels).toBeLessThan(CANVAS.height / 2);
}

test("in Move, Rotate, Resize and Edit shape the Plan camera shows a house's handles on the canvas", () => {
  const { editor } = bench(twoHouses());

  clickAt(editor, ON_A);
  editor.look("plan");

  expect(editor.view.cameras["main"]?.kind).toBe("plan");

  for (const [name, shown] of [
    ["m", ["x", "z", "free"]],
    ["r", ["ring"]],
  ] as const) {
    key(editor, name);

    expect(shownHandles(editor)).toEqual([...shown]);
    expectGizmo(editor);
  }

  // Resize's and Edit shape's stand on the house.
  for (const name of ["s", "e"]) {
    key(editor, name);
    expectOnCanvas(editor, editor.view.handles.flatMap(placesOf));
  }
});

test("in Move and Rotate a module picked shows its gizmo on the canvas in the Plan camera", () => {
  const { editor } = bench(documentOf(ROOF, TYPED, row([5, 6.5])));

  editor.filter("module");
  editor.look("plan");
  // The module's click opens its face's roof view over the Plan camera; Back shows Plan again.
  clickAt(editor, [5, 11 - 6.5, 6.5]);
  editor.look("back");

  expect(editor.view.cameras["main"]?.kind).toBe("plan");
  expect(editor.view.selection).toEqual([15]);

  for (const name of ["m", "r"]) {
    key(editor, name);
    expectGizmo(editor);
  }
});
