/// <reference types="bun" />
// Editing by finger (#908, #929): a long press stands for the right click, the wall spot's
// included; Mehrfach stands for Shift and Snap for Alt; a handle's touch target is 44 px; a
// second finger takes a gesture back. Every test names its mode (ADR 31).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the editor under test, driven in place. */
import { expect, test } from "bun:test";
import type { Pixel, Vec3 } from "../../../../../../packages/builder/src/editor/camera.ts";
import { aimedAt, bench, clickAt, key, named, pointer, shownAt } from "./editor.harness.ts";
import type { Handle } from "../../../../../../packages/builder/src/editor/gizmo.ts";
import { A, A_WALL, B, EMPTY, ON_A, ON_B, roundA, twoHouses } from "./selecting.harness.ts";
import { dragArrow } from "./transform.harness.ts";

const FINGER = { kind: "touch" } as const;

/** Long enough for a held press to be a long press, milliseconds. */
const HELD = 600;

/** A finger put down on a place in the scene, and held there. */
const touchDown = (
  editor: Parameters<typeof aimedAt>[0],
  place: readonly [number, number, number],
) => {
  aimedAt(editor, "down", place, FINGER);
};

test("in Select a finger held on a part opens the menu as a right click does, and lifting it adds nothing", () => {
  const { editor, later } = bench(twoHouses());

  touchDown(editor, ON_A);

  expect(editor.view.holding).toBe(true);

  later(HELD);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.menu?.items.map(({ action }) => action)).toContain("move");
  expect(editor.view.holding).toBe(false);

  // Lifted where it was held: the menu stays, and the lift is no click that picks or enters a view.
  aimedAt(editor, "up", ON_A, FINGER);

  expect(editor.view.menu).toBeDefined();
  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.cameras["main"]?.kind).toBe("3d");
});

test("in Select a finger held on a wall keeps the wall spot, as a right click does", () => {
  const { editor, later } = bench(twoHouses());

  touchDown(editor, A_WALL);
  later(HELD);

  expect(editor.view.wallSpot).toMatchObject({ part: A.part, wall: 7 });
  expect(editor.view.wallSpot?.along).toBeCloseTo(2, 6);
  expect(editor.view.wallSpot?.height).toBeCloseTo(1.5, 6);
});

test("in Select a finger held on empty ground offers the ready roofs, as a right click does, and selects nothing", () => {
  const { editor, later } = bench(twoHouses());

  touchDown(editor, EMPTY);
  later(HELD);

  expect(editor.view.selection).toEqual([]);
  const offered: string[] = editor.view.menu?.items.map(({ action }) => action) ?? [];

  expect(["roof.pultdach", "add.box", "line"].every((action) => offered.includes(action))).toBe(
    true,
  );
  expect(offered).not.toContain("delete");
});

test("in Select a tap is a click, and a finger that moves first navigates, not opens a menu", () => {
  const { editor, calls, later } = bench(twoHouses());
  const [x, y] = shownAt(editor, ON_A);

  calls.length = 0;
  pointer(editor, "down", [x, y], FINGER);
  later(100);
  pointer(editor, "up", [x, y], FINGER);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.holding).toBe(false);

  const { azimuth } = editor.view.camera;

  calls.length = 0;
  pointer(editor, "down", [x, y], FINGER);
  later(100);
  pointer(editor, "move", [x + 40, y], FINGER);
  later(HELD);
  pointer(editor, "up", [x + 40, y], FINGER);

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.holding).toBe(false);
  expect(editor.view.camera.azimuth).not.toBe(azimuth);
  expect(named(calls).filter((name) => name !== "read" && name !== "pick")).toEqual([]);
});

test("in Select a second finger takes the long press back and nothing opens", () => {
  const { editor, later } = bench(twoHouses());

  touchDown(editor, ON_A);
  pointer(editor, "down", [100, 100], { ...FINGER, id: 2 });

  expect(editor.view.holding).toBe(false);

  later(HELD);

  expect(editor.view.menu).toBeUndefined();
});

test("in Move a finger held on a handle drags it and opens no menu", () => {
  const { editor, later } = bench(twoHouses());

  clickAt(editor, ON_A);
  key(editor, "m");
  dragArrow(editor, "x", [1], FINGER);
  later(HELD);

  expect(editor.view.menu).toBeUndefined();
  expect(editor.view.values).toBeDefined();
});

test("in Move a finger held on a part away from its handles opens the menu", () => {
  const { editor, later } = bench(twoHouses());

  clickAt(editor, ON_B);
  key(editor, "m");
  touchDown(editor, ON_A);
  later(HELD);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.menu).toBeDefined();
});

test("in Select Mehrfach makes a tap add an object or take it out, as Shift does", () => {
  const { editor } = bench(twoHouses());

  expect(editor.view.multiple).toBe(false);

  clickAt(editor, ON_A, FINGER);
  editor.act("multiple");

  expect(editor.view.multiple).toBe(true);

  clickAt(editor, ON_B, FINGER);

  expect(editor.view.selection).toEqual([A.part, B.part]);

  clickAt(editor, ON_A, FINGER);

  expect(editor.view.selection).toEqual([B.part]);
  // Still on: it is left by Esc or a mode, not by a tap.
  expect(editor.view.multiple).toBe(true);
});

test("in Select with Mehrfach a one-finger drag draws a box and selects what is in it", () => {
  const { editor, calls } = bench(twoHouses());
  const [from, to] = roundA(editor, 20);

  editor.act("multiple");

  const camera = editor.view.camera;

  calls.length = 0;
  pointer(editor, "down", from, FINGER);
  pointer(editor, "move", [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], FINGER);

  expect(editor.view.box).toBeDefined();

  pointer(editor, "move", to, FINGER);
  pointer(editor, "up", to, FINGER);

  expect(editor.view.selection).toEqual([A.part]);
  expect(editor.view.box).toBeUndefined();
  expect(editor.view.camera).toBe(camera);
});

test("Esc turns Mehrfach off", () => {
  const { editor } = bench(twoHouses());

  editor.act("multiple");
  key(editor, "Escape");

  expect(editor.view.multiple).toBe(false);
});

test("a mode change turns Mehrfach off, and the same button turns it off too", () => {
  const { editor } = bench(twoHouses());

  editor.act("multiple");
  editor.act("move");

  expect(editor.view.multiple).toBe(false);

  editor.act("multiple");
  editor.act("multiple");

  expect(editor.view.multiple).toBe(false);
});

test("Snap is on until the toggle stands for Alt, and it stays through a mode change", () => {
  const { editor } = bench(twoHouses());

  expect(editor.view.snapping).toBe(true);

  editor.act("snap");

  expect(editor.view.snapping).toBe(false);

  editor.act("rectangle");
  key(editor, "Escape");

  expect(editor.view.snapping).toBe(false);

  editor.act("snap");

  expect(editor.view.snapping).toBe(true);
});

/** Where a handle stands: a line at its start, the ring at its east point. */
function pressedAt(handle: Handle): Vec3 {
  if ("at" in handle) return handle.at;

  if (handle.handle === "ring") {
    const { centre, radius } = handle;

    return [centre[0] + radius, centre[1], centre[2]];
  }

  return handle.from;
}

test("in Move, Rotate and Resize a finger within a handle's 44 px target, 21 px from it, drags it", () => {
  for (const mode of ["move", "rotate", "resize"] as const) {
    const { editor, calls } = bench(twoHouses());

    clickAt(editor, ON_A);
    editor.act(mode);

    expect(editor.view.handles.length).toBeGreaterThan(0);

    for (const handle of editor.view.handles) {
      const at = shownAt(editor, pressedAt(handle));
      const finger: Pixel = [at[0] + 21, at[1]];

      calls.length = 0;
      pointer(editor, "down", finger, FINGER);

      expect(named(calls)).toContain("begin");

      pointer(editor, "cancel", finger, FINGER);
    }
  }
});
