/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
// What the Ertrag level tints its modules with (ADR 31, ADR 37, #1000): each module's whole loss
// as a share of the light on its plane, from the best module's colour at the ramp's bright end to
// the worst's at its dark end; a module that makes nothing grey, as an unwired one is in Wire.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused, type YearRun } from "@sunreye/scene";
import { Color } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import { lossShares, tintedBy } from "../../../../../../packages/builder/src/editor/module-loss.ts";
import { rampAt } from "../../../../../../packages/builder/src/editor/ramp.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** One sunny noon at Berlin. */
const NOON: YearRun = {
  latitude: 52.52,
  longitude: 13.38,
  weather: {
    start: 1_781_960_400,
    step: 3600,
    ghi: [800],
    dni: [700],
    dhi: [120],
    temperature: [25],
  },
};

/** The ramp's colour at `t` as three.js stores it. */
const hex = (t: number) => new Color().setRGB(...rampAt(t)).getHexString();

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

test("a module's share is its losses over the light on its plane, its energy and losses together", () => {
  expect(
    lossShares([
      { id: 1, energy: 80, losses: { horizon: 10, temperature: 10 } },
      { id: 2, energy: 90, losses: { beam_shading: 5, diffuse_shading: 5 } },
    ]),
  ).toEqual(
    new Map([
      [1, 0.2],
      [2, 0.1],
    ]),
  );
});

test("a module that makes nothing has no share, and a gain or a bypassed module stays within 0 to 1", () => {
  expect(
    lossShares([
      { id: 3, energy: 0, losses: {} },
      { id: 4, energy: 102, losses: { mismatch: -2 } },
      { id: 5, energy: -1, losses: { beam_shading: 50 } },
    ]),
  ).toEqual(
    new Map([
      [3, null],
      [4, 0],
      [5, 1],
    ]),
  );
});

test("modules are tinted from the ramp's bright end at the least loss to its dark end at the most, nothing grey", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [5, 6.5])])
    model.show(done(engine.apply(operation)));

  const colour = (index: number): string => {
    const seen = new Color();

    model.modules.mesh.getColorAt(index, seen);

    return seen.getHexString();
  };

  const body = colour(0);

  model.modules.losses(
    new Map([
      [15, 0.1],
      [16, 0.3],
      [17, null],
    ]),
  );

  expect([colour(0), colour(1)]).toEqual([hex(1), hex(0)]);
  expect(colour(2)).toBe(new Color(0x6b7280).getHexString());

  model.modules.losses();

  expect(colour(0)).toBe(body);
});

test("only the Ertrag level tints, by its last answer, stale or not, the same answer giving the same shares", () => {
  const engine = openEngine(instance.exports);

  for (const operation of [ROOF, TYPED, row([2, 6.5], [5, 6.5])]) done(engine.apply(operation));

  const answer = engine.year(NOON);

  const year = { answer, stale: true };

  if ("refused" in answer) throw new TypeError(answer.refused.code);

  const shares = tintedBy({ level: "ertrag", results: { year } });

  expect(shares).toEqual(lossShares(answer.modules));
  expect(tintedBy({ level: "ertrag", results: { year } })).toBe(shares);
  expect(tintedBy({ level: "modules", results: { year } })).toBeUndefined();
  expect(tintedBy({ level: "ertrag", results: {} })).toBeUndefined();
  expect(
    tintedBy({
      level: "ertrag",
      results: { year: { answer: { refused: { code: "invalid_number", ids: [] } }, stale: false } },
    }),
  ).toBeUndefined();
});

test("a loss tint Wire's tints cleared is drawn again when the Ertrag level shows it", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [5, 6.5])])
    model.show(done(engine.apply(operation)));

  const ran = engine.year(NOON);

  if ("refused" in ran) throw new TypeError(ran.refused.code);

  const answer = {
    ...ran,
    modules: [
      { id: 15, energy: 90, losses: { horizon: 10 } },
      { id: 16, energy: 70, losses: { horizon: 30 } },
    ],
  };

  const look = { level: "ertrag", results: { year: { answer, stale: false } } } as const;

  const first = () => {
    const seen = new Color();

    model.modules.mesh.getColorAt(0, seen);

    return seen.getHexString();
  };

  model.modules.tintedBy(look);

  expect(first()).toBe(hex(1));

  model.modules.tint();
  model.modules.tintedBy(look);

  expect(first()).toBe(hex(1));
});
