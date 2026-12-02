/// <reference types="bun" />
// "My house is here" (ADR 33): a click on the aerial image is the place it lands on the ground,
// in scene metres, +x east and -z north.
import { expect, test } from "bun:test";
import { OPENING, PLAN } from "../../../../../../packages/builder/src/editor/camera.ts";
import { groundAt } from "../../../../../../packages/builder/src/editor/here.ts";

const SIZE = { width: 800, height: 600 };

test("the centre of a Plan canvas is what its camera looks at", () => {
  const at = groundAt({ ...PLAN, target: [10, 0, -20] }, SIZE, [400, 300]);

  expect(at?.map((metres) => Math.round(metres))).toEqual([10, -20]);
});

test("a click right of the centre of a north-up Plan is east of it, one above it is north", () => {
  const camera = { ...PLAN, target: [0, 0, 0] as const };
  const east = groundAt(camera, SIZE, [600, 300]);
  const north = groundAt(camera, SIZE, [400, 100]);

  expect(east?.[0]).toBeGreaterThan(1);
  expect(Math.abs(east?.[1] ?? NaN)).toBeLessThan(1e-6);
  expect(north?.[1]).toBeLessThan(-1);
});

test("a click above the horizon of the 3D camera lands on no ground", () => {
  expect(groundAt({ ...OPENING, elevation: 5 }, SIZE, [400, 0])).toBeUndefined();
});
