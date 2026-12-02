/// <reference types="bun" />
// The results' one sequential ramp, which the irradiance map is drawn in (ADR 37 *Colour scale*,
// #1001): perceptually even, brighter as the sample is, and read the same by the three kinds of
// colour-blind eye.
import { expect, test } from "bun:test";
import { RAMP_CSS, rampAt as unit } from "../../../../../../packages/builder/src/editor/ramp.ts";

type Rgb = readonly [number, number, number];

/** The ramp's colour at `share` in sRGB bytes. */
const rampAt = (share: number): Rgb => {
  const [r, g, b] = unit(share);

  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
};

const linear = (channel: number): number => {
  const c = channel / 255;

  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 3;
};

/** OKLab, from sRGB bytes (Ottosson's matrices). */
function oklab([r, g, b]: Rgb): Rgb {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const distance = (a: Rgb, b: Rgb): number => {
  const [p, q] = [oklab(a), oklab(b)];

  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) * 100;
};

/** Machado, Oliveira and Fernandes 2009, severity 1, on linear light. */
const BLIND = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const;

const back = (value: number): number => {
  const c = Math.min(1, Math.max(0, value));

  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
};

function seenBy(matrix: (typeof BLIND)[keyof typeof BLIND], colour: Rgb): Rgb {
  const light = colour.map((channel) => linear(channel));

  const [r = 0, g = 0, b = 0] = matrix.map((row) =>
    back(row.reduce((sum, weight, i) => sum + weight * (light[i] ?? 0), 0)),
  );

  return [r, g, b];
}

const STEPS = 32;
const QUARTER = STEPS / 4;
const ALONG = Array.from({ length: STEPS + 1 }, (_, i) => rampAt(i / STEPS));

test("the ramp runs from a dark purple to a pale yellow", () => {
  expect(rampAt(0)).toEqual([50, 10, 94]);
  expect(rampAt(1)).toEqual([252, 255, 164]);
});

test("a value outside 0 to 1 takes the nearer end", () => {
  expect(rampAt(-3)).toEqual(rampAt(0));
  expect(rampAt(7)).toEqual(rampAt(1));
});

test("the lighter the sample's value, the lighter its colour, by every step", () => {
  const lightness = ALONG.map((colour) => oklab(colour)[0]);

  for (let i = 1; i < lightness.length; i += 1)
    expect(lightness[i] ?? 0).toBeGreaterThan(lightness[i - 1] ?? 1);
});

test("equal steps of the value are near equal steps of the eye's distance", () => {
  const steps = ALONG.slice(1).map((colour, i) => distance(colour, ALONG[i] ?? colour));
  const mean = steps.reduce((sum, step) => sum + step, 0) / steps.length;

  for (const step of steps) {
    expect(step).toBeGreaterThan(mean * 0.5);
    expect(step).toBeLessThan(mean * 1.5);
  }
});

for (const [kind, matrix] of Object.entries(BLIND)) {
  test(`under ${kind} the ramp still runs from dark to light, a quarter of it told apart`, () => {
    const seen = ALONG.map((colour) => seenBy(matrix, colour));
    const lightness = seen.map((colour) => oklab(colour)[0]);

    for (let i = 1; i < seen.length; i += 1)
      expect(lightness[i] ?? 0).toBeGreaterThan(lightness[i - 1] ?? 1);

    // Dataviz's floor for two colours told apart under colour-blindness is 6 (OKLab × 100), legal
    // with a second encoding: the legend reads every sample's number.
    for (let i = QUARTER; i < seen.length; i += QUARTER)
      expect(distance(seen[i] ?? [0, 0, 0], seen[i - QUARTER] ?? [0, 0, 0])).toBeGreaterThan(6);
  });
}

test("the legend's gradient names the ramp's own stops, dark at the left", () => {
  expect(RAMP_CSS.startsWith("rgb(50 10 94) 0%")).toBe(true);
  expect(RAMP_CSS.endsWith("rgb(252 255 164) 100%")).toBe(true);
});
