/// <reference types="bun" />
// Home's year's run for the Ertrag level (ADR 37, #1000): the core's typical year as its weather
// at the rounded location; without one, the core's reason in the person's words.
import { expect, test } from "bun:test";
import { asking, ertragOf, type Ertrag } from "./typical-year.ts";

const WEATHER = {
  start: 978_307_650,
  step: 900,
  ghi: [0, 120],
  dni: [0, 300],
  dhi: [0, 40],
  temperature: [1.5, 1.4],
  wind: [3, null],
};

test("the typical year is the run's weather at its rounded location", () => {
  expect(ertragOf({ latitude: 52.52, longitude: 13.41, weather: WEATHER })).toEqual({
    run: { latitude: 52.52, longitude: 13.41, weather: WEATHER },
  });
});

test("without a location, or while the year is made, the level is told why", () => {
  expect(ertragOf({ problem: "location.none" })).toEqual({
    note: "Der Standort der Anlage ist noch nicht gesetzt.",
  });
  expect(ertragOf({ problem: "typical-year.pending" })).toEqual({
    note: "Das typische Jahr für den Standort wird berechnet.",
    pending: true,
  });
});

test("while the year is made it is asked again after a wait, until one comes", async () => {
  const answers: readonly Parameters<typeof ertragOf>[0][] = [
    { problem: "typical-year.pending" },
    { latitude: 52.52, longitude: 13.41, weather: WEATHER },
  ];

  const waits: (() => void)[] = [];
  const told: Ertrag[] = [];
  const { promise: done, resolve } = Promise.withResolvers<void>();

  asking(
    () => Promise.resolve(answers[told.length] ?? { problem: "internal" }),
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

  await Promise.resolve();
  await Promise.resolve();

  expect(told).toEqual([
    { note: "Das typische Jahr für den Standort wird berechnet.", pending: true },
  ]);

  waits.shift()?.();
  await done;

  expect(told.map((ertrag) => "run" in ertrag)).toEqual([false, true]);
  expect(waits).toEqual([]);
});
