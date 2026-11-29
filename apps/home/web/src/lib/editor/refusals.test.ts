/// <reference types="bun" />
// The collision refusals (#908, #925): Move, Rotate and Resize that would make a building touch
// another, and Move that would lay a dormer onto another, keep the last valid shape and show the
// reason with the offending objects red. Every test names its mode (ADR 31).
import { expect, test } from "bun:test";
import { bench, clickAt, key, named, pointer } from "./editor.harness.ts";
import { ON_A } from "./selecting.harness.ts";
import { DORMERS, neighbours, NEIGHBOUR, ON_WEST_DORMER, twoDormers } from "./shapes.harness.ts";
import { dragArrow, dragRing, fieldsOf } from "./transform.harness.ts";

/** House A's corner at (2, -1). */
const NORTH_EAST = 5;

test("in Move a dormer dragged onto another is refused with both red, and ends where it last fitted", () => {
  const { editor, engine } = bench(twoDormers());

  clickAt(editor, ON_WEST_DORMER);

  expect(editor.view.selection).toEqual([DORMERS.west.part]);

  key(editor, "m");

  // 1 m east it still stands clear of the east dormer; 3.5 m east it lies on it.
  const last = dragArrow(editor, "x", [1, 3.5]);

  expect(editor.view.refused).toEqual({
    code: "overlapping_part",
    ids: [DORMERS.west.part, DORMERS.east.part],
  });
  expect(editor.view.red).toEqual([...DORMERS.west.meshes, ...DORMERS.east.meshes]);
  expect(fieldsOf(editor)).toEqual([["distance", 1]]);

  pointer(editor, "up", last);

  // The reason stays until the next step.
  expect(editor.view.refused?.code).toBe("overlapping_part");
  expect(editor.view.red).toEqual([...DORMERS.west.meshes, ...DORMERS.east.meshes]);

  const moved = engine.read([14]);
  const corner = "refused" in moved ? undefined : moved.derived.get(14);

  // Its north-west corner went from (-3, 1.25) to (-2, 1.25).
  expect(corner?.kind === "point" ? corner.x : NaN).toBeCloseTo(-2, 9);
  expect(corner?.kind === "point" ? corner.z : NaN).toBe(1.25);
});

test("in Rotate a house turned into its neighbour is refused with the neighbour red", () => {
  const { editor, engine } = bench(neighbours());

  clickAt(editor, ON_A);
  key(editor, "r");

  // Turned 10° its corner stays clear of the neighbour 0.4 m east; turned 40° it reaches in.
  const last = dragRing(editor, [10, 40]);

  expect(editor.view.refused).toEqual({ code: "touching_building", ids: [NEIGHBOUR.building] });
  expect(editor.view.red).toEqual(NEIGHBOUR.meshes);
  expect(fieldsOf(editor)).toEqual([["angle", 10]]);

  pointer(editor, "up", last);

  expect(editor.view.refused?.code).toBe("touching_building");

  const turned = engine.read([NORTH_EAST]);
  const corner = "refused" in turned ? undefined : turned.derived.get(NORTH_EAST);

  // (2, -1) turned 10° clockwise seen from above about the house's middle, (0, 0.5).
  expect(corner?.kind === "point" ? corner.x : NaN).toBeCloseTo(2.23, 3);
  expect(corner?.kind === "point" ? corner.z : NaN).toBeCloseTo(-0.63, 3);
});

test("in Move a drag reads nothing before it begins: what it draws red comes from the engine's list", () => {
  const { editor, calls } = bench(twoDormers());

  clickAt(editor, ON_WEST_DORMER);
  key(editor, "m");
  calls.length = 0;
  dragArrow(editor, "x", [1, 3.5]);

  const names = named(calls);

  expect(names.slice(0, names.indexOf("begin"))).not.toContain("read");
  expect(editor.view.red).toEqual([...DORMERS.west.meshes, ...DORMERS.east.meshes]);
});
