// The shading table traced in shares through the typed wrapper (ADR 37, #1009): each share by
// an engine of its own, as a Web Worker's, joined and handed to another. The engine's own cases
// are the crates' tests.
import { expect, test } from "bun:test";
import fixture from "../pv-wasm/fixtures/year.json";
import type { Engine, Neighbour, Operation, YearRun } from "./index.d.ts";
import { openEngine } from "./index.js";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(new URL("../pv-wasm/dist/pv.wasm", import.meta.url)).bytes(),
);

// SAFETY: the fixture's own steps, which the engine checks field by field as it applies them.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const STEPS = fixture.steps as readonly Operation[];

// SAFETY: the fixture's own run, which the engine checks field by field as it runs it.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const RUN = fixture.run as YearRun;

/** A slab over the house, which shades it. */
const OVER: Neighbour = {
  id: "DEHE0001",
  faces: [
    [
      [0, 0, 11],
      [10, 0, 11],
      [10, 9, 11],
      [0, 9, 11],
    ],
  ],
  shown: "hidden",
};

/** The fixture's house under the slab. */
function shaded(): Engine {
  const engine = openEngine(instance.exports);

  for (const step of STEPS) engine.apply(step);

  engine.surround([OVER]);

  return engine;
}

/** The table of the house traced in `shares`, each by an engine of its own. */
function joined(shares: number) {
  const parts = Array.from({ length: shares }, (_, share) => {
    const part = shaded().tracePart(share, shares);

    if (part === undefined || "refused" in part || !part.traced) throw new Error("no share traced");

    return part;
  });

  return {
    table: new Uint8Array(parts.flatMap(({ table }) => [...table])),
    cells: parts.reduce((sum, { cells }) => sum + cells, 0),
  };
}

test("a table traced in one, two, four or twelve shares spares another engine its trace", () => {
  const alone = shaded();
  const year = alone.year(RUN);
  const once = joined(1).cells;

  expect(once).toBeGreaterThan(0);

  for (const shares of [1, 2, 4, 12]) {
    const { table, cells } = joined(shares);
    const handed = shaded();

    handed.keep({ table, years: new Uint8Array() });

    expect(cells).toBe(once);
    expect(handed.year(RUN)).toEqual({ ...year, traced: false });
    expect(handed.kept().table).toEqual(alone.kept().table);
  }
});

test("a share off the engine's own table traces nothing, and one past its limit stops", () => {
  const holding = shaded();

  holding.year(RUN);

  expect(holding.tracePart(0, 1, 0)).toMatchObject({ traced: false, cells: 0 });
  expect(shaded().tracePart(0, 1, 0)).toBeUndefined();
  expect(shaded().tracePart(2, 2)).toEqual({ refused: { code: "invalid_number", ids: [] } });
});
