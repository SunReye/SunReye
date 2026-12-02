/// <reference types="bun" />
// What the irradiance maps' drawing and legend read off the engine's answer (ADR 37, #1001): one
// scale for the scene, a face's colours with its empty edge filled, and the sample under a ray.
import { expect, test } from "bun:test";
import { openEngine, type FaceMap, type Maps } from "@sunreye/scene";
import { readingAt } from "../../../../../../packages/builder/src/maps/reading.ts";
import { rampAt } from "../../../../../../packages/builder/src/editor/ramp.ts";
import { scaleOf, shareOf } from "../../../../../../packages/builder/src/maps/scale.ts";
import { colours } from "../../../../../../packages/builder/src/maps/colours.ts";

/** A level face of 3 × 2 samples of half a metre: across runs east, up runs north, so the face
 * faces the sky. Its first row is the southern one. */
function level(id: number, values: readonly number[], at = 0): FaceMap {
  return {
    id,
    origin: [at, 10, 0],
    across: [1, 0, 0],
    up: [0, 0, -1],
    spacing: 0.5,
    columns: 3,
    rows: 2,
    values: Float32Array.from(values),
  };
}

const NO = Number.NaN;

/** The shared ramp's colour at `share` in bytes. */
const bytes = (share: number) => rampAt(share).map((channel) => Math.round(channel * 255));

test("the scale runs from 0 to the best sample of every face, an empty sample left out", () => {
  const maps: Maps = {
    faces: [level(1, [900, NO, 1000, 800, 950, 700]), level(2, [1100, 400, NO, NO, 300, 200], 5)],
  };

  expect(scaleOf(maps)).toEqual({ max: 1100 });
});

test("a scene with no sample has a scale of nothing, and every share is 0 under it", () => {
  const empty = scaleOf({ faces: [level(1, [NO, NO, NO, NO, NO, NO])] });

  expect(empty).toEqual({ max: 0 });
  expect(shareOf(0, empty)).toBe(0);
  expect(shareOf(500, scaleOf({ faces: [level(1, [1000, 0, 0, 0, 0, 0])] }))).toBe(0.5);
});

test("a sample's colour is the ramp's at its share of the best spot", () => {
  const map = level(1, [1000, 500, 0, 250, 750, 1000]);
  const rgba = colours(map, { max: 1000 });

  expect(rgba.length).toBe(3 * 2 * 4);

  for (const [cell, share] of [
    [0, 1],
    [1, 0.5],
    [2, 0],
    [3, 0.25],
  ] as const) {
    expect(rgba.slice(cell * 4, cell * 4 + 4)).toEqual(Uint8Array.of(...bytes(share), 255));
  }
});

test("an empty sample next to a drawn one takes a neighbour's colour, so the face's rim is covered", () => {
  // The last column's middle lay off the face: empty, though the face's last sliver is in it.
  const map = level(1, [1000, 800, NO, 1000, 800, NO]);
  const rgba = colours(map, { max: 1000 });

  expect(rgba.slice(8, 12)).toEqual(Uint8Array.of(...bytes(0.8), 255));
  expect(rgba.slice(20, 24)).toEqual(Uint8Array.of(...bytes(0.8), 255));
});

test("a face with nothing drawn is clear", () => {
  const rgba = colours(level(1, [NO, NO, NO, NO, NO, NO]), { max: 0 });

  expect([...rgba].filter((_, i) => i % 4 === 3)).toEqual([0, 0, 0, 0, 0, 0]);
});

/** A ray straight down onto `x` east and `z` metres of the faces (z up the sky's north is −z). */
const down = (x: number, z: number, from = 20) =>
  ({ origin: [x, from, z], direction: [0, -1, 0] }) as const;

test("a ray down onto a sample reads its value and its share of the best spot", () => {
  const maps: Maps = { faces: [level(1, [900, 700, 500, 300, 100, 1000])] };
  // Samples are 0.5 m: column 1 is 0.5 to 1 east, row 1 is 0.5 to 1 north (−z).
  const read = readingAt(maps, scaleOf(maps), down(0.75, -0.75));

  expect(read).toEqual({ id: 1, value: 100, share: 0.1 });
});

test("a ray off a face, or on its empty sample, or at its back, reads nothing", () => {
  const maps: Maps = { faces: [level(1, [900, 700, NO, 300, 100, NO])] };
  const scale = scaleOf(maps);

  expect(readingAt(maps, scale, down(5, -0.25))).toBeUndefined();
  expect(readingAt(maps, scale, down(1.25, -0.25))).toBeUndefined();
  // From under the face, going up: the face's back.
  expect(
    readingAt(maps, scale, { origin: [0.25, 0, -0.25], direction: [0, 1, 0] }),
  ).toBeUndefined();
  // A ray that runs level with it.
  expect(readingAt(maps, scale, { origin: [-5, 10, -0.25], direction: [1, 0, 0] })).toBeUndefined();
});

test("of faces a ray crosses the nearer is read", () => {
  const upper = level(1, [900, 900, 900, 900, 900, 900]);
  const lower = { ...level(2, [100, 100, 100, 100, 100, 100]), origin: [0, 4, 0] } as const;
  const maps: Maps = { faces: [lower, upper] };

  expect(readingAt(maps, scaleOf(maps), down(0.25, -0.25))?.id).toBe(1);
});

const { instance } = await WebAssembly.instantiate(
  await Bun.file(
    new URL("../../../../../../packages/pv-wasm/dist/pv.wasm", import.meta.url),
  ).bytes(),
);

/** The engine's own maps of a Satteldach 10 m wide and 8 m deep, ridge at 7 m: faces 11, south, and 12, north. */
function houseMaps(): Maps {
  const engine = openEngine(instance.exports);

  engine.apply({
    op: "placeRoof",
    roof: "satteldach",
    corner: [0, 0],
    width: 10,
    depth: 8,
    eaveHeight: 3,
    top: 7,
  });

  const maps = engine.maps({
    latitude: 52.52,
    longitude: 13.38,
    weather: {
      start: Date.UTC(2026, 0, 15, 11) / 1000,
      step: 30 * 86_400,
      ghi: [180, 300, 450, 600, 700, 750, 720, 640, 500, 350, 220, 160],
      dni: [500, 550, 600, 650, 700, 720, 700, 660, 600, 540, 480, 450],
      dhi: [50, 70, 90, 110, 120, 130, 125, 115, 100, 80, 60, 45],
      temperature: [2, 4, 8, 12, 17, 20, 22, 21, 16, 11, 6, 3],
    },
  });

  if ("refused" in maps) throw new Error(maps.refused.code);

  return maps;
}

test("on the engine's own maps a ray reads the roof it strikes first, not one behind it", () => {
  const maps = houseMaps();
  const scale = scaleOf(maps);

  expect(scale.max).toBeGreaterThan(0);
  // From above the south slope (z 4 to 8) and above the north one.
  expect(readingAt(maps, scale, down(5, 6))?.id).toBe(11);
  expect(readingAt(maps, scale, down(5, 2))?.id).toBe(12);
  // The south slope lies in more sun than the north.
  expect(readingAt(maps, scale, down(5, 6))?.share).toBeGreaterThan(
    readingAt(maps, scale, down(5, 2))?.share ?? 1,
  );

  // From the south and high, over the south slope onto the point of the north slope behind the
  // ridge: the south roof is met first, and the north's back is no reading.
  const aimed = [0, -2, -1] as const;

  expect(readingAt(maps, scale, { origin: [5, 20, 14], direction: aimed })?.id).toBe(11);
  // From the north and high, the far end of the ray is the south roof's back, never read.
  expect(readingAt(maps, scale, { origin: [5, 20, -6], direction: [0, -2, 1] })?.id).toBe(12);
});
