/// <reference types="bun" />
// Home's production per string for the time slider (ADR 35 *Time slider*, #1003): a past day's
// stored history of each scene string's `pv.string.power`, its estimates marked ("≈"), and the
// latest forecast for today and two more days, never marked, each over the plant-local day; a
// string the scene lacks, one with no value and a refused series show none, so a day with nothing
// runs the clear sky.
import { expect, test } from "bun:test";
import type { Core } from "../api/core.ts";
import { productionOf } from "./string-production.ts";

/** Core strings 4 and 5 on device 2 are scene strings 18 and 19; string 6 is in no scene. */
const LAYOUT = {
  strings: [
    { id: 4, device: 2 },
    { id: 5, device: 2 },
    { id: 6, device: 2 },
  ],
  sceneStrings: { "18": 4, "19": 5 },
};

/** String 5 shares its input: its power is split from the input's. */
const ESTIMATED = { "2": ["pv.string.power[5]"] };

/** 2026-06-20 in Berlin, summer time: 22:00 UTC the day before to 22:00 UTC. */
const FROM = "2026-06-19T22:00:00.000Z";
const TO = "2026-06-20T22:00:00.000Z";

function core() {
  const asked: unknown[] = [];

  const reading: Pick<Core, "history" | "forecasts"> = {
    history: (device, series, from, to) => {
      asked.push(["history", device, series, from.toISOString(), to.toISOString()]);

      return Promise.resolve([
        {
          series: "pv.string.power[4]",
          tier: "raw",
          points: [
            { start: "2026-06-20T08:00:00Z", end: "2026-06-20T08:15:00Z", mean: 900 },
            { start: "2026-06-20T08:15:00Z", end: "2026-06-20T09:00:00Z", mean: 950 },
          ],
        },
        { problem: "series.unknown" },
      ]);
    },
    forecasts: (device, series, from, to) => {
      asked.push(["forecasts", device, series, from.toISOString(), to.toISOString()]);

      return Promise.resolve([
        {
          series: "pv.string.power[4]",
          points: [
            { issued: "2026-06-20T06:00:00Z", target: "2026-06-20T08:00:00Z", value: 700 },
            { issued: "2026-06-20T06:00:00Z", target: "2026-06-20T08:15:00Z", value: 720 },
          ],
        },
        {
          series: "pv.string.power[5]",
          points: [
            { issued: "2026-06-20T06:00:00Z", target: "2026-06-20T08:00:00Z", value: 300 },
            { issued: "2026-06-20T06:00:00Z", target: "2026-06-20T08:15:00Z", value: 310 },
          ],
        },
      ]);
    },
  };

  return { reading, asked };
}

const ms = (iso: string) => Date.parse(iso);

test("a past day reads each scene string's history over the plant-local day, estimates marked", async () => {
  const { reading, asked } = core();
  const production = productionOf(reading, LAYOUT, ESTIMATED, "Europe/Berlin");

  expect(await production("2026-06-20", "measured")).toEqual([
    {
      id: 18,
      estimated: false,
      points: [
        { from: ms("2026-06-20T08:00:00Z"), to: ms("2026-06-20T08:15:00Z"), watts: 900 },
        { from: ms("2026-06-20T08:15:00Z"), to: ms("2026-06-20T09:00:00Z"), watts: 950 },
      ],
    },
  ]);
  expect(asked).toEqual([["history", 2, ["pv.string.power[4]", "pv.string.power[5]"], FROM, TO]]);
});

test("today and two more days read the latest forecast, each target held to the next, no forecast marked an estimate", async () => {
  const { reading } = core();
  const production = productionOf(reading, LAYOUT, ESTIMATED, "Europe/Berlin");

  expect(await production("2026-06-20", "forecast")).toEqual([
    {
      id: 18,
      estimated: false,
      points: [
        { from: ms("2026-06-20T08:00:00Z"), to: ms("2026-06-20T08:15:00Z"), watts: 700 },
        { from: ms("2026-06-20T08:15:00Z"), to: ms("2026-06-20T08:30:00Z"), watts: 720 },
      ],
    },
    {
      id: 19,
      estimated: false,
      points: [
        { from: ms("2026-06-20T08:00:00Z"), to: ms("2026-06-20T08:15:00Z"), watts: 300 },
        { from: ms("2026-06-20T08:15:00Z"), to: ms("2026-06-20T08:30:00Z"), watts: 310 },
      ],
    },
  ]);
});

test("a layout with no scene string reads nothing and answers none", async () => {
  const { reading, asked } = core();
  const production = productionOf(reading, { strings: LAYOUT.strings }, {}, "Europe/Berlin");

  expect(await production("2026-06-20", "measured")).toEqual([]);
  expect(asked).toEqual([]);
});
