/// <reference types="bun" />
// The rounded location's typical year (ADR 37, #1000): read from the core as the year's run takes
// its weather, or why there is none.
import { expect, test } from "bun:test";
import { connect, type TypicalYear } from "./core.ts";
import { json, problem, scripted } from "./core.harness.ts";

const YEAR: TypicalYear = {
  latitude: 52.52,
  longitude: 13.41,
  sources: [2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021],
  weather: {
    start: 978_308_100,
    step: 1800,
    ghi: [0, 0],
    dni: [0, 0],
    dhi: [0, 0],
    temperature: [1.5, 1.4],
    wind: [3, null],
  },
};

test("the typical year is read from the core", async () => {
  expect(await connect(scripted(json("TypicalYear", YEAR))).typicalYear()).toEqual(YEAR);
});

test("without a location, or while the year is made, the core says why", async () => {
  expect(await connect(scripted(problem(404, "location.none"))).typicalYear()).toEqual({
    problem: "location.none",
  });
  expect(await connect(scripted(problem(409, "typical-year.pending"))).typicalYear()).toEqual({
    problem: "typical-year.pending",
  });
});
