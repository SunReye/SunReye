/// <reference types="bun" />
// What Home's time slider is lent (ADR 35 *Time slider*, #1003): the admin's place, the plant's
// zone and its production per string; a viewer, refused the place, gets neither place nor
// production, so it has no slider; each MPPT input's correction as the core stores it.
import { expect, test } from "bun:test";
import type { Core } from "../api/core.ts";
import { lentOf, timeOf } from "./timed.ts";

const CORRECTION = { device: 2, input: 1, factors: [], recent: null };

function core(viewer: boolean) {
  const asked: Pick<Core, "location" | "timezone" | "corrections" | "history" | "forecasts"> = {
    location: () =>
      Promise.resolve(
        viewer ? { problem: "auth.forbidden" } : { latitude: 52.52, longitude: 13.4 },
      ),
    timezone: () => Promise.resolve({ name: "Europe/Berlin" }),
    corrections: () => Promise.resolve({ inputs: [CORRECTION] }),
    history: () => Promise.resolve([]),
    forecasts: () => Promise.resolve([]),
  };

  return asked;
}

test("the admin is lent the place, the zone, a production reader, the stored weather and the corrections", async () => {
  const from = core(false);
  const lent = lentOf(from, await timeOf(from), { problem: "layout.none" }, {});

  expect(lent).toMatchObject({
    place: { latitude: 52.52, longitude: 13.4 },
    zone: "Europe/Berlin",
    corrections: [CORRECTION],
  });
  // No layout yet: the reader answers no string, which runs the clear sky.
  expect(await lent.production?.("2026-06-20", "measured")).toEqual([]);
  // The builder's stored weather (ADR 23): nothing stored is clear and dry.
  expect((await lent.weather?.(0, 1))?.(0)).toMatchObject({ code: null, cloud: null });
});

test("a viewer, refused the place, is lent no place, no production and no weather", async () => {
  const from = core(true);
  const lent = lentOf(from, await timeOf(from), { problem: "layout.none" }, {});

  expect(lent).toEqual({ zone: "Europe/Berlin", corrections: [CORRECTION] });
});
