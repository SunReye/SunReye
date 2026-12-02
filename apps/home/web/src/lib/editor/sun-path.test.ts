/// <reference types="bun" />
// The sun path (ADR 37 *Sun path*, #1002): the sun's paths on the 21st of each month with hour
// lines in the plant's local time, and what a sample of one reads of the picked module's
// silhouette and the horizon. The sun and the silhouette are the engine's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine and its typed arrays. */
import { expect, test } from "bun:test";
import type { Neighbour } from "../../../../../../packages/scene/index.d.ts";
import {
  readingAt,
  SunPaths,
  type Sample,
} from "../../../../../../packages/builder/src/editor/sun-path.ts";
import { house } from "../results/results.harness.ts";
import { BERLIN, MIDSUMMER, ZONE } from "./time.harness.ts";

/** A wall 9 m tall along z 11, 4.5 m south of the picked module 15. */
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

const paths = (engine = house()) =>
  new SunPaths(engine, { place: BERLIN, zone: ZONE, now: () => MIDSUMMER });

const PER = { azimuth: 1, elevation: 1 };

test("each month's path stands as high at noon as the astronomy says, in the plant's local minutes", () => {
  const found = paths().paths;

  expect(found?.months.map(({ day }) => day.slice(5))).toEqual([
    "01-21",
    "02-21",
    "03-21",
    "04-21",
    "05-21",
    "06-21",
    "07-21",
    "08-21",
    "09-21",
    "10-21",
    "11-21",
    "12-21",
  ]);

  const peak = (month: number) =>
    Math.max(...(found?.months[month]?.points.map(({ elevation }) => elevation) ?? []));

  // 90° − latitude ± the declination of the sun on the 21st: 60.9° in June, 14.0° in December.
  expect(Math.abs(peak(5) - 60.9)).toBeLessThan(1);
  expect(Math.abs(peak(11) - 14.0)).toBeLessThan(1);

  for (const { points } of found?.months ?? []) {
    expect(points.length).toBeGreaterThan(20);
    expect(points.every(({ elevation }) => elevation >= 0)).toBe(true);
    const minutes = points.map((point) => point.minutes);

    expect(minutes).toEqual(minutes.toSorted((a, b) => a - b));
  }
});

test("12:00 on 21 June is the summer time noon, where pv reckons the sun", () => {
  const june = paths().paths?.months[5];
  const noon = june?.points.find(({ minutes }) => minutes === 720);
  const sun = house().sun({ ...BERLIN, unix: MIDSUMMER / 1000 });

  expect(noon?.azimuth).toBeCloseTo(sun.azimuth, 9);
  expect(noon?.elevation).toBeCloseTo(90 - sun.zenith, 9);
});

test("an hour line joins the same local hour across the months, where the sun is up at it", () => {
  const found = paths().paths;
  const hours = found?.hours.map(({ hour }) => hour) ?? [];

  expect(hours).toContain(12);
  expect(hours).not.toContain(2);
  expect(found?.hours.find(({ hour }) => hour === 12)?.points).toHaveLength(12);
  // Five in the morning is up in the summer months alone.
  const five = found?.hours.find(({ hour }) => hour === 5)?.points.map(({ month }) => month);

  expect(five?.length).toBeGreaterThan(0);
  expect(five?.length).toBeLessThan(12);
  expect(five).toContain(5);
  expect(five).not.toContain(11);
});

test("a viewer has no place and so no paths", () => {
  expect(new SunPaths(house(), { zone: ZONE, now: () => MIDSUMMER }).paths).toBeUndefined();
});

test("the silhouette is the engine's, none for an id it refuses", () => {
  const engine = house();
  const sun = paths(engine);

  const found = engine.silhouette(15);

  if ("refused" in found) throw new Error(found.refused.code);

  expect(sun.silhouette(15)).toEqual(found);
  expect(sun.silhouette(15)).toMatchObject({ id: 15, columns: 180, rows: 46 });
  expect(sun.silhouette(999)).toBeUndefined();
});

/** A sample of the paths: the `minutes` of the 21st of `month`, from 0 for January. */
function sample(sun: SunPaths, month: number, minutes?: number): Sample {
  const points = sun.paths?.months[month]?.points ?? [];
  const found = minutes === undefined ? points[0] : points.find((p) => p.minutes === minutes);

  if (found === undefined) throw new Error("no such sample");

  return found;
}

test("a sample reads free, behind the scene, under the horizon or behind the module", () => {
  const engine = house();

  engine.surround([WALL]);

  const sun = paths(engine);
  const seen = { silhouette: sun.silhouette(15), horizon: undefined };

  // High in June the sun clears the wall; low in December the wall takes it.
  expect(readingAt(seen, sample(sun, 5, 780))).toMatchObject({
    month: 5,
    minutes: 780,
    state: "free",
  });
  expect(readingAt(seen, sample(sun, 11, 720))).toMatchObject({ state: "scene", share: 100 });
  // Early on a June morning it is in the north-east, behind the module's south roof.
  expect(readingAt(seen, sample(sun, 5))).toMatchObject({ state: "behind" });

  // A horizon of 30° all round takes the December noon sun before the wall does.
  const horizon = Array.from({ length: 360 }, (_, degree): [number, number] => [degree - 180, 30]);

  expect(readingAt({ ...seen, horizon }, sample(sun, 11, 720))).toMatchObject({
    state: "horizon",
  });
  // With neither a silhouette nor a horizon the sun is free.
  expect(
    readingAt({ silhouette: undefined, horizon: undefined }, sample(sun, 11, 720)),
  ).toMatchObject({ state: "free" });
});

test("the pointer reads the nearest sample, none far from every path", () => {
  const sun = paths();
  const noon = sample(sun, 5, 720);

  expect(sun.nearest(noon.azimuth + 0.3, noon.elevation - 0.3, PER, 3)).toMatchObject({
    month: 5,
    minutes: 720,
  });
  expect(sun.nearest(noon.azimuth, noon.elevation + 40, PER, 3)).toBeUndefined();
});

test("keys move along a path, to its ends and to the next higher or lower path at the same time", () => {
  const sun = paths();
  const june = sample(sun, 5, 720);
  const next = sun.along(june, "ArrowRight");
  const peak = sun.along(null, "ArrowRight");

  expect(next).toMatchObject({ month: 5, minutes: 735 });
  expect(sun.along(june, "ArrowLeft")).toMatchObject({ month: 5, minutes: 705 });
  expect(sun.along(june, "Home")).toMatchObject({ month: 5, minutes: sample(sun, 5).minutes });
  expect(sun.along(june, "End")?.month).toBe(5);
  // June is the highest path: nothing above it, and below it May or July at noon.
  expect(sun.along(june, "ArrowUp")).toBeUndefined();
  expect(sun.along(june, "ArrowDown")?.month).toBeOneOf([4, 6]);
  expect(sun.along(sample(sun, 11, 720), "ArrowDown")).toBeUndefined();
  expect(peak?.month).toBe(5);
});
