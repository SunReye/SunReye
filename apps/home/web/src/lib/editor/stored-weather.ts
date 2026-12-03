// What Home lends the builder of the stored weather (ADR 23 *Builder*, #1022): the weather
// device's history and forecasts over a span, read once, and the weather at an instant in it as
// the dashboard reads it (`weather/weather.ts`).
import type { StoredWeather } from "@sunreye/builder/editor";
import { readWeather, weatherAt, type WeatherReader } from "../weather/weather.ts";

/** The stored weather of `core`'s weather device; `now` dates each read. */
export function storedWeatherOf(core: WeatherReader, now = Date.now): StoredWeather {
  return async (from, to) => {
    const read = await readWeather(core, new Date(from), new Date(to));
    const asOf = now();

    return (at) => weatherAt(read, at, Math.max(at, asOf));
  };
}
