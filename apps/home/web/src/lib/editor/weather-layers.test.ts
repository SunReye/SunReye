/// <reference types="bun" />
// The builder's trial weather as layers (ADR 23 *Builder*, amended 2026-12-02, #1022): the sky,
// what falls, fog and lying snow, each at one fixed strength; every combination is drawn, rain or
// snow under a clear sky keeps the sun's light, and the stored weather reads back as layers.
import { expect, test } from "bun:test";
import {
  FALLS,
  layersOf,
  SKIES,
  trialOf,
  withLayer,
  type Layers,
} from "../../../../../../packages/builder/src/editor/weather-layers.ts";
import { daylight } from "../../../../../../packages/builder/src/scene/light.ts";
import {
  sceneWeather,
  type Weather,
} from "../../../../../../packages/builder/src/scene/scene-weather.ts";

/** Every combination of the layers: 4 skies × 3 falls × fog × lying snow. */
const EVERY: readonly Layers[] = SKIES.flatMap((sky) =>
  FALLS.flatMap((fall) =>
    [false, true].flatMap((fog) => [false, true].map((lying) => ({ sky, fall, fog, lying }))),
  ),
);

/** The sun 40° up in the south. */
const SUN = [0, -Math.cos((40 * Math.PI) / 180), Math.sin((40 * Math.PI) / 180)] as const;

const lightOf = (weather: Weather) => daylight(SUN, weather.cloud, sceneWeather(weather).thunder);

test("all 48 combinations draw what their layers say", () => {
  expect(EVERY).toHaveLength(48);

  for (const layers of EVERY) {
    const drawn = sceneWeather(trialOf(layers));

    expect(drawn.thunder).toBe(layers.sky === "thunder");
    expect(drawn.falling?.kind ?? "none").toBe(layers.fall);
    expect(drawn.fog > 0).toBe(layers.fog);
    expect(drawn.snow).toBe(layers.lying);
    // Wet while something falls.
    expect(drawn.wet).toBe(layers.fall === "none" ? 0 : 1);
  }
});

test("rain or snow under a clear sky keeps the sun's light; only the sky changes it", () => {
  for (const layers of EVERY) {
    const dry = { ...layers, fall: "none", fog: false, lying: false } as const;

    expect(lightOf(trialOf(layers))).toEqual(lightOf(trialOf(dry)));
  }

  const clear = lightOf(trialOf({ sky: "clear", fall: "rain", fog: false, lying: false }));
  const closed = lightOf(trialOf({ sky: "overcast", fall: "none", fog: false, lying: false }));

  expect(clear.shadow).toBeGreaterThan(closed.shadow);
});

test("a trial reads back as its own layers", () => {
  for (const layers of EVERY) expect(layersOf(trialOf(layers))).toEqual(layers);
});

const STORED: Weather = {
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

test("the stored weather reads as layers: its sky by cloud or code, what falls by the amounts", () => {
  expect(layersOf(STORED)).toEqual({ sky: "clear", fall: "none", fog: false, lying: false });
  expect(layersOf({ ...STORED, cloud: 0.7, precipitation: 1.2, code: 61 })).toEqual({
    sky: "cloudy",
    fall: "rain",
    fog: false,
    lying: false,
  });
  expect(layersOf({ ...STORED, cloud: 0.95, snowfall: 0.4, snowDepth: 0.08 })).toEqual({
    sky: "overcast",
    fall: "snow",
    fog: false,
    lying: true,
  });
  expect(layersOf({ ...STORED, code: 45 }).fog).toBe(true);
  expect(layersOf({ ...STORED, code: 3 }).sky).toBe("overcast");
  expect(layersOf({ ...STORED, code: 96, precipitation: 6 })).toMatchObject({
    sky: "thunder",
    fall: "rain",
  });
});

test("Schnee turns lying snow on; any other layer leaves it as it is", () => {
  const clear: Layers = { sky: "clear", fall: "none", fog: false, lying: false };

  expect(withLayer(clear, { fall: "snow" })).toEqual({ ...clear, fall: "snow", lying: true });
  expect(withLayer(clear, { fall: "rain" })).toEqual({ ...clear, fall: "rain" });
  expect(withLayer({ ...clear, fall: "snow", lying: true }, { lying: false })).toMatchObject({
    fall: "snow",
    lying: false,
  });
});
