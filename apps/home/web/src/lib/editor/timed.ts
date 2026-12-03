// What Home's time slider is lent (ADR 35 *Time slider*, #1003): the plant's place, the admin's
// (ADR 9), so a viewer, refused it, has no slider and reads no production; the plant's zone, the
// slider's wall clock; the stored weather the builder shows at its instant (ADR 23); and each MPPT
// input's correction as the core stores it (ADR 17).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the core's own answers, read in place. */
import type { Core, Layout, Problem } from "../api/core.ts";
import { productionOf } from "./string-production.ts";
import { storedWeatherOf } from "./stored-weather.ts";

export type Asked = Pick<Core, "location" | "timezone" | "corrections" | "history" | "forecasts">;

/** The place, the zone and the corrections, read beside the rest of what the editor opens on. */
export async function timeOf(from: Asked) {
  const [location, zone, corrections] = await Promise.all([
    from.location(),
    from.timezone(),
    from.corrections(),
  ]);

  return {
    place: "problem" in location ? undefined : location,
    zone: "problem" in zone ? "UTC" : zone.name,
    corrections: "problem" in corrections ? undefined : corrections.inputs,
  };
}

/** What the editor is lent of `time`: with a place, the production per string of `layout`. */
export function lentOf(
  from: Asked,
  time: Awaited<ReturnType<typeof timeOf>>,
  layout: Layout | Problem,
  supports: Readonly<Record<string, { readonly estimated: readonly string[] } | undefined>>,
) {
  const { place, zone, corrections } = time;

  // Each device's series computed from others, by its id (ADR 17).
  const estimated = Object.fromEntries(
    Object.entries(supports).map(([id, support]) => [id, support?.estimated]),
  );

  const strings = "problem" in layout ? { strings: [] } : layout;

  return {
    zone,
    ...(corrections !== undefined && { corrections }),
    ...(place !== undefined && {
      place: { latitude: place.latitude, longitude: place.longitude },
      production: productionOf(from, strings, estimated, zone),
      weather: storedWeatherOf(from),
    }),
  };
}
