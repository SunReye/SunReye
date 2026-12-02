/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects, read in place. */
// What a live dashboard lights its modules with (ADR 35 *Live dashboard*): each string's modules
// by its share of its own peak, the faintest glow while it makes anything, none where it makes
// nothing or nothing is known.
import { expect, test } from "bun:test";
import { openEngine, type Answer, type Refused } from "@sunreye/scene";
import { Color } from "three";
import { Model } from "../../../../../../packages/builder/src/editor/model.ts";
import {
  FAINT,
  litModules,
  lighting,
} from "../../../../../../packages/builder/src/editor/module-lit.ts";
import { ROOF, row, TYPED } from "./modules.harness.ts";

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

function done(answer: Answer | Refused): Answer {
  if ("refused" in answer) throw new TypeError(answer.refused.code);

  return answer;
}

test("a string lights by the square of its share, never under the faint glow while it makes anything", () => {
  expect(lighting(1)).toBe(1);
  expect(lighting(0.8)).toBeCloseTo(0.64);
  expect(lighting(0.3)).toBe(FAINT);
  expect(lighting(0.01)).toBe(FAINT);
});

test("a string that makes nothing, or whose share is unknown, is dark", () => {
  expect(lighting(0)).toBe(0);
  expect(lighting(-5)).toBe(0);
  expect(lighting(null)).toBe(0);
  expect(lighting()).toBe(0);
});

test("each module takes its string's light, a string of no share leaving its modules dark", () => {
  const strings = new Map([
    [3, [15, 16]],
    [4, [17]],
  ]);

  expect(litModules(strings, new Map([[3, 1]]))).toEqual(
    new Map([
      [15, 1],
      [16, 1],
      [17, 0],
    ]),
  );
});

test("lit modules are drawn between their body's colour and the solar colour, the rest in the body's", () => {
  const engine = openEngine(instance.exports);
  const model = new Model();

  for (const operation of [ROOF, TYPED, row([2, 6.5], [3.5, 6.5])])
    model.show(done(engine.apply(operation)));

  const colour = (index: number): string => {
    const seen = new Color();

    model.modules.mesh.getColorAt(index, seen);

    return seen.getHexString();
  };

  const body = colour(0);
  const solar = new Color(0xf59e0b);

  model.modules.light(new Map([[15, 1]]), solar);

  expect(colour(0)).toBe(solar.getHexString());
  expect(colour(1)).toBe(body);

  model.modules.light(new Map([[15, 0.5]]), solar);

  expect(colour(0)).not.toBe(solar.getHexString());
  expect(colour(0)).not.toBe(body);
});
