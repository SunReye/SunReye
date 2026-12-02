/// <reference types="bun" />
// Home's filters (ADR 31, ADR 37, #1001): the irradiance map is drawn where modules are laid, and
// where the results are read.
import { expect, test } from "bun:test";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const showing = (): string[] =>
  HOME_FILTERS.filter((filter) => "map" in filter && filter.map).map(({ name }) => name);

test("the Module and Ertrag filters show the irradiance map, no other does", () => {
  expect(showing()).toEqual(["module", "ertrag"]);
});

test("the Modules and Ertrag levels put those filters in force", () => {
  expect([HOME_LEVELS.modules, HOME_LEVELS.ertrag]).toEqual(["module", "ertrag"]);
});
