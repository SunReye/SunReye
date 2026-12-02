/// <reference types="bun" />
// The loss chain as the Ertrag level draws it (ADR 17, ADR 37, #1000): from the light on the
// planes, each loss the run computed by its German name, a negative one a gain, to AC, or to DC
// where no inverter step follows.
import { expect, test } from "bun:test";
import type { Chain } from "@sunreye/scene";
import { chainOf } from "../../../../../../packages/builder/src/editor/loss-chain.ts";
import { house, RUN } from "../results/results.harness.ts";

const months = (total: number) => ({ months: [total], total });

const step = (id: string, lost: number, after: number) => ({
  id,
  en: id,
  de: id,
  lost: months(lost),
  after: months(after),
});

test("a chain runs from the planes through each loss it has, by its German name, to AC", () => {
  const ran = house().year(RUN);

  if ("refused" in ran) throw new TypeError(ran.refused.code);

  const { planes, rows, end } = chainOf(ran.chain);

  expect(planes).toBe(ran.chain.planes.total);
  expect(rows.map(({ name }) => name)).toEqual([
    "Verschattung direkt",
    "Verschattung diffus",
    "Einfallswinkel",
    "Einstrahlungsniveau",
    "Temperatur",
    "Fehlanpassung",
    "MPPT-Grenzen",
    "Wechselrichter-Wirkungsgrad",
    "Kappung am Wechselrichter",
  ]);
  // No horizon and no soiling were given: the run computed neither, and the chain leaves them out.
  expect(rows.some(({ id }) => id === "horizon" || id === "soiling")).toBe(false);
  expect(end).toEqual({ side: "ac", energy: ran.chain.steps.at(-1)?.after.total ?? 0 });
});

test("a negative loss is a gain, and a chain with no inverter step ends at DC", () => {
  const chain: Chain = {
    planes: months(1000),
    steps: [
      step("irradiance_level", -20, 1020),
      step("temperature", 70, 950),
      step("dc_cable", 10, 940),
    ],
  };

  expect(chainOf(chain)).toEqual({
    planes: 1000,
    rows: [
      { id: "irradiance_level", name: "Einstrahlungsniveau", lost: -20, after: 1020, gain: true },
      { id: "temperature", name: "Temperatur", lost: 70, after: 950, gain: false },
      { id: "dc_cable", name: "DC-Leitung", lost: 10, after: 940, gain: false },
    ],
    end: { side: "dc", energy: 940 },
  });
});

test("a loss negative only by the solver's rounding is no gain", () => {
  // #1007: a flat peak is fixed only to ~1e-9 of itself, so mismatch can come out a hair below 0.
  const chain: Chain = {
    planes: months(5_469_469),
    steps: [step("mismatch", -5.7e-8, 5_469_469), step("inverter", 184_936, 5_284_533)],
  };

  expect(chainOf(chain).rows.map(({ gain }) => gain)).toEqual([false, false]);
});
