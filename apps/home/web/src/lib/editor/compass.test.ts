/// <reference types="bun" />
// The compass's needle (ADR 32 *A compass*, #1020): it points where north lies on the screen, in
// degrees clockwise from up, as the camera is turned. Checked against where the camera draws a
// point 1 m north of what it looks at.
import { expect, test } from "bun:test";
import {
  OPENING,
  PLAN,
  pixelOf,
  type Camera,
} from "../../../../../../packages/builder/src/editor/camera.ts";
import { needleOf } from "../../../../../../packages/builder/src/editor/compass.ts";

const CANVAS = { width: 800, height: 600 };

/** Where north lies on the screen from `camera`'s target, in degrees clockwise from up. */
function drawnNorth(camera: Camera): number {
  const [x, z] = [camera.target[0], camera.target[2]];
  const from = pixelOf(camera, CANVAS, [x, camera.target[1], z]);
  const to = pixelOf(camera, CANVAS, [x, camera.target[1], z - 1]);

  if (from === undefined || to === undefined) throw new RangeError("behind the camera");

  const degrees = (Math.atan2(to[0] - from[0], from[1] - to[1]) * 180) / Math.PI;

  return (degrees + 360) % 360;
}

test("the Plan camera turned 30° shows north 30° clockwise from up", () => {
  expect(needleOf({ ...PLAN, azimuth: 30 })).toBeCloseTo(30, 9);
});

test("north up, the needle points straight up", () => {
  expect(needleOf({ ...OPENING, azimuth: 0 })).toBeCloseTo(0, 9);
});

test("on a 3D camera, turned and looking down, the needle points where north is drawn", () => {
  for (const [azimuth, elevation] of [
    [45, 35],
    [120, 20],
    [200, 60],
    [300, 10],
  ] as const) {
    const camera = { ...OPENING, azimuth, elevation, orthographic: true };

    expect(needleOf(camera)).toBeCloseTo(drawnNorth(camera), 6);
  }
});
