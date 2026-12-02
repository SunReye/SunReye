/// <reference types="bun" />
// The builder's weather (ADR 23 *Builder*, amended 2026-12-02, #1022): the stored weather of the
// time slider's instant, read once for each plant day, or a trial put together from layers; the
// page holds the trial, nothing saves it. Every test names its mode (ADR 31); time is the bench's.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- views carry the editor and its answers. */
import { expect, test } from "bun:test";
import type { Weather } from "../../../../../../packages/builder/src/scene/scene-weather.ts";
import { house, scene } from "../results/results.harness.ts";
import { bench } from "./editor.harness.ts";
import { BERLIN, MIDSUMMER, viewed, ZONE } from "./time.harness.ts";

const DRY: Weather = {
  cloud: 0.2,
  code: 1,
  precipitation: 0,
  snowfall: 0,
  snowDepth: 0,
  visibility: 20_000,
  wind: 2,
  windDirection: 270,
  celsius: 21,
  humidity: 50,
  ghi: 700,
  clearSkyIndex: null,
  dry: null,
};

/** 13:00 in Berlin on 21 June, summer time: from then it rains under a closed sky. */
const RAINS = Date.UTC(2026, 5, 21, 11);

/** A host whose stored weather rains from `RAINS` on, noting each span read. */
function stored() {
  const spans: (readonly [number, number])[] = [];

  const weather = (from: number, to: number) => {
    spans.push([from, to]);

    return Promise.resolve((at: number): Weather =>
      at >= RAINS ? { ...DRY, cloud: 0.95, code: 63, precipitation: 3, dry: 0 } : DRY,
    );
  };

  return { weather, spans };
}

const located = (weather = stored().weather) =>
  bench(scene(house()), { place: BERLIN, zone: ZONE, at: MIDSUMMER, weather });

test("in Select the weather shows the slider instant's stored weather, read once for its plant day", async () => {
  const { weather, spans } = stored();
  const { editor } = located(weather);

  const { weather: noon } = await viewed(editor, (view) => view.weather.read);

  expect(noon).toMatchObject({ stored: true, layers: { sky: "clear", fall: "none" } });
  // The day from an hour before its plant-local midnight, for the ground still wet then.
  expect(spans).toEqual([[Date.UTC(2026, 5, 20, 21), Date.UTC(2026, 5, 21, 22)]]);

  editor.time({ day: "2026-06-21", minutes: 14 * 60 });

  expect(editor.view.weather.layers).toEqual({
    sky: "overcast",
    fall: "rain",
    fog: false,
    lying: false,
  });
  expect(spans).toHaveLength(1);

  editor.time({ day: "2026-06-22", minutes: 600 });
  await viewed(editor, (view) => view.weather.read);

  expect(spans).toHaveLength(2);
});

test("in Select changing a layer starts from the stored ones and stands in for them; Gespeichert brings them back", async () => {
  const { editor } = located();

  await viewed(editor, (view) => view.weather.read);
  editor.weather({ fall: "snow" });

  expect(editor.view.weather).toMatchObject({
    stored: false,
    layers: { sky: "clear", fall: "snow", fog: false, lying: true },
  });
  // The page's alone: no step, nothing to save.
  expect(editor.view.unsaved).toBe(false);

  // A trial holds as the slider moves.
  editor.time({ day: "2026-06-21", minutes: 14 * 60 });

  expect(editor.view.weather.layers.fall).toBe("snow");

  editor.weather({ stored: true });

  expect(editor.view.weather).toMatchObject({ stored: true, layers: { fall: "rain" } });
});

test("in Select without the plant's place the stored weather is clear and dry, and a trial still stands in", () => {
  const { editor } = bench(scene(house()), { weather: stored().weather });

  expect(editor.view.weather).toMatchObject({
    stored: true,
    layers: { sky: "clear", fall: "none", fog: false, lying: false },
  });

  editor.weather({ sky: "thunder" });

  expect(editor.view.weather).toMatchObject({ stored: false, layers: { sky: "thunder" } });
});
