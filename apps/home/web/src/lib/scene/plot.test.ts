/// <reference types="bun" />
import { expect, test } from "bun:test";
import { Box3 } from "three";
import type { Weather } from "../weather/weather.ts";
import { Plot } from "../../../../../../packages/builder/src/scene/plot.ts";
import { sceneWeather } from "../../../../../../packages/builder/src/scene/scene-weather.ts";

const NONE: Weather = {
  cloud: null,
  code: null,
  precipitation: null,
  snowfall: null,
  snowDepth: null,
  visibility: null,
  wind: null,
  windDirection: null,
  celsius: null,
  humidity: null,
  ghi: null,
  clearSkyIndex: null,
  dry: null,
};

test("the fog starts four radii past the plot", () => {
  const plot = new Plot();

  plot.fit(0, 0, 10);

  expect([plot.fog.near, plot.fog.far]).toEqual([80, 320]);
});

test("a camera that frames the plot leaves the fog where clear air has it", () => {
  const plot = new Plot();

  plot.fit(0, 0, 10);
  // 3.5 radii from the plot's middle.
  plot.stand(35);

  expect([plot.fog.near, plot.fog.far]).toEqual([80, 320]);
});

test("a camera farther off, zoomed out or a parallel one's far eye, has the fog start past the plot's far side", () => {
  const plot = new Plot();

  plot.fit(0, 0, 10);
  plot.stand(1000);

  expect([plot.fog.near, plot.fog.far]).toEqual([1010, 1250]);

  plot.stand(0);

  expect([plot.fog.near, plot.fog.far]).toEqual([80, 320]);
});

test.each([5, 7, 40])(
  "no distance a camera reaches fogs a plot of %d m radius: the fog starts past its far side",
  (radius) => {
    const plot = new Plot();

    plot.fit(0, 0, radius);

    // The zoom reaches 500 m from its target, which a pan may have moved off the plot.
    for (const metres of [1, 25, 100, 272, 500, 900]) {
      plot.stand(metres);

      expect(plot.fog.near).toBeGreaterThanOrEqual(metres + radius);
      expect(plot.fog.far).toBeGreaterThan(plot.fog.near);
    }
  },
);

/** How much of a thing `metres` from the camera the fog takes, 0 to 1. */
function veiled({ near, far }: Readonly<{ near: number; far: number }>, metres: number): number {
  return Math.min(1, Math.max(0, (metres - near) / (far - near)));
}

test("weather fog is in metres: 300 m of visibility veils the plot's near side a little, deepens to its far side and takes the far ground", () => {
  const plot = new Plot();

  // The camera stands 2.5 radii from the plot's middle: its near side 15 m off, its far side 35.
  plot.fit(0, 0, 10);
  plot.mist(sceneWeather({ ...NONE, visibility: 300 }).fog);

  expect(veiled(plot.fog, 15)).toBeGreaterThan(0.08);
  expect(veiled(plot.fog, 15)).toBeLessThan(0.2);
  expect(veiled(plot.fog, 35)).toBeGreaterThan(veiled(plot.fog, 15) + 0.2);
  expect(veiled(plot.fog, 35)).toBeLessThan(0.5);
  expect(veiled(plot.fog, 100)).toBe(1);
});

test("the thickest fog starts near the camera and never hides the plot, however large", () => {
  const plot = new Plot();
  const reach = () => [plot.fog.near, plot.fog.far].map((metres) => Math.round(metres * 10) / 10);

  plot.fit(0, 0, 10);
  plot.mist(sceneWeather({ ...NONE, visibility: 200 }).fog);
  // 200 m of visibility over ln 50.
  expect(reach()).toEqual([2, 51.1]);
  expect(veiled(plot.fog, 35)).toBeLessThan(0.75);

  // Denser fog (50 m) closes in closer than 200 m while never hiding the plot's far side (3.5 radii).
  plot.mist(1);
  expect(plot.fog.far).toBeLessThan(51.1);
  expect(veiled(plot.fog, 35)).toBeLessThan(0.9);

  plot.fit(0, 0, 20);
  expect(veiled(plot.fog, 70)).toBeLessThan(0.95);
});

test("mist a kilometre deep and more leaves the plot's own distances as in clear air", () => {
  const plot = new Plot();

  plot.fit(0, 0, 20);
  plot.mist(sceneWeather({ ...NONE, visibility: 2000 }).fog);
  expect([plot.fog.near, plot.fog.far]).toEqual([120, 480]);
  plot.mist(0);
  expect([plot.fog.near, plot.fog.far]).toEqual([120, 480]);
});

test("an empty plot's floor is a house's: it fades from four fifths of 7 m", () => {
  const { start, end } = new Plot().faded;

  expect(start).toBeCloseTo(5.6, 9);
  expect(end).toBe(14);
});

test("the floor fades from four fifths of the plot's radius to twice it (ADR 35)", () => {
  const plot = new Plot();

  plot.fit(3, 4, 10);

  expect(plot.faded).toEqual({ start: 8, end: 20 });
});

test("the builder floor surrounds an offset plant and reaches beyond the end of its fade", () => {
  const plot = new Plot(true);

  plot.fit(1200, -900, 10);

  const { start, end } = plot.faded;
  const bounds = new Box3().setFromObject(plot.floor);

  expect(start).toBeGreaterThanOrEqual(250);
  expect(end).toBeGreaterThanOrEqual(1000);
  expect(bounds.min.x).toBeLessThanOrEqual(1200 - end);
  expect(bounds.max.x).toBeGreaterThanOrEqual(1200 + end);
  expect(bounds.min.z).toBeLessThanOrEqual(-900 - end);
  expect(bounds.max.z).toBeGreaterThanOrEqual(-900 + end);
});

test("the floor is named, so the weather finds it", () => {
  expect(new Plot().floor.name).toBe("floor");
});
