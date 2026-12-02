/// <reference types="bun" />
// Home's year's run for the Ertrag level and the roof map (ADR 37, #1000, #1001): the core's
// typical year as its weather at the rounded location; without one, the core's reason in the
// person's words and as the map's note; a viewer, whom the core refuses it, runs no results.
import { expect, test } from "bun:test";
import { asking, ertragOf, type Ertrag } from "./typical-year.ts";

const WEATHER = {
  start: 978_308_100,
  step: 1800,
  ghi: [0, 120],
  dni: [0, 300],
  dhi: [0, 40],
  temperature: [1.5, 1.4],
  wind: [3, null],
};

const YEAR = { latitude: 52.52, longitude: 13.41, weather: WEATHER };

test("the typical year is the run's weather at its rounded location", () => {
  expect(ertragOf(YEAR)).toEqual({
    run: { latitude: 52.52, longitude: 13.41, weather: WEATHER },
  });
});

test("without a location, while the year is made, or without the archive's years, the level and the map are told why", () => {
  expect(ertragOf({ problem: "location.none" })).toEqual({
    note: "Der Standort der Anlage ist noch nicht gesetzt.",
    map: { kind: "location", href: "#/settings?group=plant" },
  });
  expect(ertragOf({ problem: "typical-year.pending" })).toEqual({
    note: "Das typische Jahr für den Standort wird berechnet.",
    map: { kind: "pending" },
    pending: true,
  });
  expect(ertragOf({ problem: "typical-year.archive" })).toEqual({
    note: "Das Wetterarchiv hat für den Standort keine zwanzig vollständigen Jahre.",
    map: { kind: "archive" },
  });
});

test("a viewer, whom the core refuses the year, runs no results and is told why, with no map's note", () => {
  expect(ertragOf({ problem: "auth.forbidden" })).toEqual({
    viewer: true,
    note: "Den Ertrag berechnet nur der Admin.",
  });
  // Any other refusal is the admin's to read, and draws no map's note.
  expect(ertragOf({ problem: "internal" })).not.toHaveProperty("map");
});

test("while the year is made it is asked again after a wait, until one comes", async () => {
  const waits: (() => void)[] = [];
  const told: Ertrag[] = [];
  const { promise: done, resolve } = Promise.withResolvers<void>();

  asking(
    ertragOf({ problem: "typical-year.pending" }),
    () => Promise.resolve(YEAR),
    (ertrag) => {
      told.push(ertrag);

      if ("run" in ertrag) resolve();
    },
    (ms, then) => {
      expect(ms).toBe(60_000);
      waits.push(then);

      return () => {};
    },
  );

  expect(told).toEqual([]);
  expect(waits).toHaveLength(1);

  waits.shift()?.();
  await done;

  expect(told).toEqual([{ run: { latitude: 52.52, longitude: 13.41, weather: WEATHER } }]);
  expect(waits).toEqual([]);
});
