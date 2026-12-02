/// <reference types="bun" />
// The sun path's chart geometry (ADR 37 *Sun path*, #1002): the frame the year's paths fit, and
// where a silhouette's runs and the horizon fall in it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and its typed arrays. */
import { expect, test } from "bun:test";
import type { Neighbour } from "../../../../../../packages/scene/index.d.ts";
import {
  frameOf,
  hillOf,
  PLOT,
  shadedRuns,
  xOf,
  yOf,
} from "../../../../../../packages/builder/src/editor/sun-chart.ts";
import { SunPaths } from "../../../../../../packages/builder/src/editor/sun-path.ts";
import { house } from "../results/results.harness.ts";
import { BERLIN, MIDSUMMER, ZONE } from "./time.harness.ts";

const WALL: Neighbour = {
  id: "DEHE0001",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
  shown: "shown",
};

function walled() {
  const engine = house();

  engine.surround([WALL]);

  const sun = new SunPaths(engine, { place: BERLIN, zone: ZONE, now: () => MIDSUMMER });

  return { paths: sun.paths, silhouette: sun.silhouette(15) };
}

test("the frame holds every path, its azimuths in steps of 30° and its elevations in tens", () => {
  const { paths } = walled();
  const frame = frameOf(paths);
  const all = paths?.months.flatMap(({ points }) => points) ?? [];

  expect(Math.abs(frame.west % 30)).toBe(0);
  expect(Math.abs(frame.east % 30)).toBe(0);
  expect(frame.top % 10).toBe(0);
  expect(Math.min(...all.map(({ azimuth }) => azimuth))).toBeGreaterThanOrEqual(frame.west);
  expect(Math.max(...all.map(({ azimuth }) => azimuth))).toBeLessThanOrEqual(frame.east);
  expect(Math.max(...all.map(({ elevation }) => elevation))).toBeLessThanOrEqual(frame.top);
  // Berlin's June sun peaks at 61°: the frame is not taller than the next ten.
  expect(frame.top).toBe(70);
  // South stands where the plot's azimuths put it, the horizon at its foot.
  expect(xOf(frame, frame.west)).toBeCloseTo(PLOT.left, 9);
  expect(xOf(frame, frame.east)).toBeCloseTo(PLOT.left + PLOT.width, 9);
  expect(yOf(frame, 0)).toBeCloseTo(PLOT.top + PLOT.height, 9);
  expect(yOf(frame, frame.top)).toBeCloseTo(PLOT.top, 9);
});

test("the silhouette's runs cover the low south sky the wall closes and not the high one", () => {
  const { paths, silhouette } = walled();
  const frame = frameOf(paths);
  const runs = shadedRuns(frame, silhouette);

  const at = (azimuth: number, elevation: number) =>
    runs.find(
      ({ x, y, width, height }) =>
        xOf(frame, azimuth) >= x &&
        xOf(frame, azimuth) <= x + width &&
        yOf(frame, elevation) >= y &&
        yOf(frame, elevation) <= y + height,
    );

  expect(at(0, 20)?.share).toBe(100);
  expect(at(0, 60)).toBeUndefined();
  // Runs, not a rectangle per node: a few hundred at most.
  expect(runs.length).toBeLessThan(400);
  expect(runs.every(({ x, y }) => x >= PLOT.left - 1e-9 && y >= PLOT.top - 1e-9)).toBe(true);
});

test("a horizon is a closed outline from the plot's foot, as tall as the profile", () => {
  const frame = frameOf(walled().paths);
  const flat = Array.from({ length: 360 }, (_, degree): [number, number] => [degree - 180, 30]);
  const path = hillOf(frame, flat);

  expect(path.startsWith("M")).toBe(true);
  expect(path.endsWith("Z")).toBe(true);
  expect(path).toContain(yOf(frame, 30).toFixed(1));
  expect(hillOf(frame, [])).toBe("");
});
