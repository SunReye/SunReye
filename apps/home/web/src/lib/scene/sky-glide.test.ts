/// <reference types="bun" />
// Smooth sky and weather transitions on the dashboard: daylight and weather intensity ease between
// updates instead of snapping, while instant / still mode steps at once.
import { expect, test } from "bun:test";
import { daylight } from "../../../../../../packages/builder/src/scene/light.ts";
import {
  SKY_MS,
  SkyGlide,
  type SkyState,
} from "../../../../../../packages/builder/src/scene/sky-glide.ts";
import { DRY } from "../../../../../../packages/builder/src/scene/weather.ts";

const SUNNY: SkyState = { day: daylight([0.5, 0.5, 0.7], 0), weather: DRY };

const FOGGY_DUSK: SkyState = {
  day: daylight([0.8, 0.4, -0.05], 0.9),
  weather: { ...DRY, fog: 0.8, wet: 1, snow: false, covered: false, thunder: false },
};

test("first sky steps immediately; identical sky draws nothing", () => {
  const glide = new SkyGlide();

  expect(glide.to(SUNNY, 0, false)).toBe("step");
  expect(glide.at(0)).toEqual(SUNNY);
  expect(glide.to(SUNNY, 500, false)).toBe("none");
});

test("a change in sun or weather eases smoothly over SKY_MS", () => {
  const glide = new SkyGlide();

  glide.to(SUNNY, 0, false);

  expect(glide.to(FOGGY_DUSK, 100, false)).toBe("glide");
  expect(glide.active).toBe(true);

  const mid = glide.at(100 + SKY_MS / 2);

  expect(mid.weather.fog).toBeCloseTo(0.4, 3);
  expect(mid.weather.wet).toBeCloseTo(0.5, 3);
  expect(mid.day.lamps).toBeGreaterThan(SUNNY.day.lamps);
  expect(mid.day.lamps).toBeLessThan(FOGGY_DUSK.day.lamps);
  expect(Math.hypot(...mid.day.toward)).toBeCloseTo(1, 5);

  const end = glide.at(100 + SKY_MS);

  expect(end.weather.fog).toBe(0.8);
  expect(end.day.lamps).toBe(FOGGY_DUSK.day.lamps);
  expect(glide.active).toBe(false);
});

test("instant mode (still tier / first load) steps without easing", () => {
  const glide = new SkyGlide();

  glide.to(SUNNY, 0, false);

  expect(glide.to(FOGGY_DUSK, 100, true)).toBe("step");
  expect(glide.active).toBe(false);
  expect(glide.at(100).weather.fog).toBe(0.8);
});
