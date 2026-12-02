/// <reference types="bun" />
// Home's filters (ADR 31, ADR 37, #1001): the irradiance map is drawn where modules are laid, and
// where the results are read.
import { expect, test } from "bun:test";
import { ownerOf } from "../../../../../../packages/builder/src/editor/landing.ts";
import type { Level } from "../../../../../../packages/builder/src/editor/levels.ts";
import { HOME_FILTERS, HOME_LEVELS } from "./filters.ts";

const LEVELS = [
  "buildings",
  "surroundings",
  "equipment",
  "modules",
  "strings",
  "ertrag",
] as const satisfies readonly Level[];

const showing = (): string[] =>
  HOME_FILTERS.filter((filter) => "map" in filter && filter.map).map(({ name }) => name);

test("the Module and Ertrag filters show the irradiance map, no other does", () => {
  expect(showing()).toEqual(["module", "ertrag"]);
});

test("the Modules and Ertrag levels put those filters in force", () => {
  expect([HOME_LEVELS.modules, HOME_LEVELS.ertrag]).toEqual(["module", "ertrag"]);
});

test("each level's filter picks every kind the level owns, so a click that lands there keeps its selection", () => {
  const picked = new Set(HOME_FILTERS.flatMap((filter) => filter.pickable));

  for (const kind of picked) {
    for (const level of LEVELS) {
      const owner = ownerOf(kind, level);
      const filter = HOME_FILTERS.find(({ name }) => name === HOME_LEVELS[owner]);

      expect(filter?.pickable.some((each) => each === kind)).toBe(true);
    }
  }
});
