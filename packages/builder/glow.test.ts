// The light a lit pane spills (ADR 35 *Night*), over the studio floor it lies on.
import { expect, test } from "bun:test";
import type { Mesh as Answered } from "@sunreye/scene";
import { ClampToEdgeWrapping, Color, DataTexture, SRGBColorSpace, Vector2 } from "three";
import { Glow } from "./src/editor/glow.ts";
import { ground } from "./src/scene/backdrop.ts";

// Kept as a property: the outcome is three.js's draw order over a GL context, which `bun test` has
// none of, and the scene browser tests draw no night spill over the floor, so no outcome test can
// cover it. The property is what three.js sorts see-through meshes by.
test("the spill draws after the studio floor: both are see-through, and three.js draws such by render order before distance, so a floor drawn later covered the spill on it", () => {
  const floor = ground({
    centre: { value: new Vector2() },
    start: { value: 10 },
    end: { value: 20 },
  });

  expect(floor.material).toHaveProperty("transparent", true);
  expect(new Glow().spill.renderOrder).toBeGreaterThan(floor.renderOrder);
});

// A pane a metre wide, 1 m to 2 m up a wall at z = 0, its sill standing 0.1 m out of the wall.
const WINDOW: Answered = {
  positions: new Float32Array([0, 1, 0, 1, 1, 0, 0, 2, 0, 1, 2, 0, 0, 1, 0.1, 1, 1, 0.1]),
  indices: new Uint32Array([0, 1, 3, 0, 3, 2, 0, 1, 5, 0, 5, 4]),
  finishes: [
    { finish: "lit", count: 6 },
    { finish: "frame", count: 6 },
  ],
};

/** The spill's light as the GPU reads its map, linear, as a share of its brightest pixel: rows
 * from the edge nearest the wall out, columns across. */
function seen(): readonly (readonly number[])[] {
  const map = new Glow().spill.material.map;

  if (!(map instanceof DataTexture)) throw new TypeError("no spill map");

  const { data, width, height } = map.image;

  if (data === null) throw new TypeError("no spill pixels");

  const linear = (byte: number): number =>
    map.colorSpace === SRGBColorSpace
      ? new Color().setRGB(byte / 255, 0, 0, SRGBColorSpace).r
      : byte / 255;

  const rows = Array.from({ length: height }, (_row, y) =>
    Array.from({ length: width }, (_column, x) => linear(data[(y * width + x) * 4] ?? 0)),
  );

  const peak = Math.max(...rows.flat());

  return rows.map((row: readonly number[]) => row.map((value) => value / peak));
}

/** How much of the spill's width, as a share, holds at least half its row's brightest light. */
function across(row: readonly number[]): number {
  const top = Math.max(...row);

  return row.filter((value) => value >= top / 2).length / row.length;
}

/** Where the window lies across the spill: its share of the spill's width. */
function windowShare(): number {
  const glow = new Glow();

  glow.learn(1, WINDOW);
  glow.lay([]);

  const position = glow.spill.geometry.getAttribute("position");
  const xs = Array.from({ length: position.count }, (_, corner) => position.getX(corner));

  return 1 / (Math.max(...xs) - Math.min(...xs));
}

const brightest = (rows: readonly (readonly number[])[]): number =>
  rows.findIndex((row) => row.includes(1));

test("the spill starts at the wall under its window, brightest there", () => {
  const glow = new Glow();

  glow.learn(1, WINDOW);
  glow.lay([]);

  const position = glow.spill.geometry.getAttribute("position");
  const out = Array.from({ length: position.count }, (_, corner) => position.getZ(corner));

  // The glass lies 1.2 cm out of its wall: the near edge is on the wall, where the light meets it.
  expect(Math.min(...out)).toBeLessThan(0.02);
  expect(brightest(seen())).toBe(0);
});

test("where it is brightest, the spill is about as wide as its window", () => {
  const rows = seen();

  expect(Math.abs(across(rows[brightest(rows)] ?? []) - windowShare())).toBeLessThan(0.05);
});

test("the spill widens as it reaches out", () => {
  const rows = seen();
  const near = rows[brightest(rows)] ?? [];
  const far = rows[Math.round(rows.length * 0.6)] ?? [];

  expect(across(far)).toBeGreaterThan(across(near));
});

/** The rim of `rows`: each row's two ends, and all of the last, the far end. */
const rimOf = (rows: readonly (readonly number[])[]): number[] =>
  rows.flatMap((row: readonly number[], y) =>
    y === rows.length - 1 ? [...row] : [row[0] ?? 0, row.at(-1) ?? 0],
  );

/** Every step between neighbouring pixels of `rows`, across and out. */
const stepsOf = (rows: readonly (readonly number[])[]): number[] =>
  rows.flatMap((row: readonly number[], y) =>
    row.flatMap((value, x) => [
      Math.abs(value - (row[x + 1] ?? value)),
      Math.abs(value - (rows[y + 1]?.[x] ?? value)),
    ]),
  );

test("the spill has no hard edge: dark at its sides and far end, and no step between neighbouring pixels", () => {
  const rows = seen();

  expect(Math.max(...rimOf(rows))).toBeLessThan(0.02);
  expect(Math.max(...stepsOf(rows))).toBeLessThan(0.15);
});

// Kept as a property: whether the far edge takes the wall row's light is the GPU sampler's wrap,
// which no CPU read of the map's pixels (the tests above read them as the GPU would) reaches.
test("the spill's map does not wrap: its far edge would take the light of its row along the wall", () => {
  const map = new Glow().spill.material.map;

  expect([map?.wrapS, map?.wrapT]).toEqual([ClampToEdgeWrapping, ClampToEdgeWrapping]);
});
