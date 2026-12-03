/// <reference types="bun" />
// What Home lends the builder of the stored weather (ADR 23 *Builder*, #1022): a span's history
// and forecasts read once from the weather device, and the weather at each instant in it as the
// dashboard reads it.
import { expect, test } from "bun:test";
import { at, fake, intervals, targets } from "../weather/weather.harness.ts";
import { storedWeatherOf } from "./stored-weather.ts";

test("a span is read once, and each instant in it has the weather stored for it", async () => {
  const { core, requests } = fake({
    history: {
      "weather.code": intervals(["10:00", "10:15", 61]),
      "weather.precipitation": intervals(["10:00", "10:15", 2.5]),
    },
    forecasts: { "weather.snow_depth": targets(["10:00", 0.2]) },
  });

  const weatherAt = await storedWeatherOf(core)(at("00:00"), at("23:59"));
  const read = requests.count;

  expect(weatherAt(at("10:05"))).toMatchObject({ code: 61, precipitation: 2.5, dry: 0 });
  expect(weatherAt(at("09:00"))).toMatchObject({ code: null, precipitation: null });
  // Each instant from what was read: no request more.
  expect(requests.count).toBe(read);
});
