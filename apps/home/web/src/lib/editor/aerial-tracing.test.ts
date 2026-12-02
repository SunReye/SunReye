/// <reference types="bun" />
// Tracing on the aerial image (ADR 30 *Tracing*, ADR 33): a roof traced along a building of the
// sample image, at the place the image's corners give it, makes walls that stand inset from the
// traced edge by the default overhang: 0.5 m at an eave, 0.3 m at a verge. Checked once, on the
// recorded Schlossplatz sample.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the engine's answers are typed arrays. */
import { expect, test } from "bun:test";
import type { Engine, Id } from "@sunreye/scene";
import { bench } from "./editor.harness.ts";

/** The sample image's corners as the reader answers them: scene metres `[x, z]`, +x east, −z north,
 * top left, top right, bottom right, bottom left. 500 × 500 px for a 100 m square. */
const CORNERS = [
  [-50.5239, -49.5079],
  [49.5083, -50.5235],
  [50.5229, 49.5078],
  [-49.5074, 50.5234],
] as const;

const SIZE = 500;

/** The scene place of a pixel of the sample image, by its corners. */
function placeOf([px, py]: readonly [number, number]): readonly [number, number] {
  const [u, v] = [px / SIZE, py / SIZE];
  const [[ax, az], [bx, bz], [cx, cz], [dx, dz]] = CORNERS;

  return [
    (1 - v) * ((1 - u) * ax + u * bx) + v * ((1 - u) * dx + u * cx),
    (1 - v) * ((1 - u) * az + u * bz) + v * ((1 - u) * dz + u * cz),
  ];
}

/** A building of the sample's hall roof, traced as a rectangle: its short side from pixel (262, 132)
 * to (296, 157), 95 px (19 m) long. */
const SHORT = [
  [262, 132],
  [296, 157],
] as const;

const LONG_PX = 95;

function rectangle(): readonly (readonly [number, number])[] {
  const [a, b] = SHORT.map((pixel) => placeOf(pixel));
  const [dx, dz] = [(b?.[0] ?? 0) - (a?.[0] ?? 0), (b?.[1] ?? 0) - (a?.[1] ?? 0)];
  const length = Math.hypot(dx, dz);
  const [nx, nz] = [(-dz / length) * LONG_PX * 0.2, (dx / length) * LONG_PX * 0.2];

  if (a === undefined || b === undefined) throw new RangeError("no corners");

  return [a, b, [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]];
}

const line = (engine: Engine, [x, z]: readonly [number, number]): Id => {
  const found = engine.nearby({ place: [x, z], radius: 0.05 });
  const [edge] = "refused" in found ? [] : found.edges;

  if (edge === undefined) throw new RangeError(`no line at ${x} ${z}`);

  return edge.id;
};

const middle = (
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
): readonly [number, number] => [(ax + bx) / 2, (az + bz) / 2];

const cm = (metres: number): number => Math.round(metres * 100) / 100;

/** The traced hall's wall line corners, in the rectangle's own frame in centimetre-rounded metres:
 * across it (along the short side) and along it; and its width and length. */
function wallsOf() {
  const { engine } = bench();
  const [p0, p1, p2, p3] = rectangle();

  if (p0 === undefined || p1 === undefined || p2 === undefined || p3 === undefined)
    throw new RangeError("no rectangle");

  const drawn = engine.apply({ op: "drawLine", points: [p0, p1, p2, p3, p0] });

  if ("refused" in drawn) throw new TypeError(drawn.refused.code);

  const points = engine.elements().flatMap(({ id, kind }) => (kind === "point" ? [id] : []));

  // Eaves along the long sides, gable ends on the short ones.
  const eaves = [line(engine, middle(p1, p2)), line(engine, middle(p3, p0))];
  const ends = [line(engine, middle(p0, p1)), line(engine, middle(p2, p3))];

  const made = engine.apply({
    op: "roofFromLines",
    edges: [...eaves, ...ends],
    eaves,
    eaveHeight: 3,
    top: 6,
  });

  if ("refused" in made) throw new TypeError(made.refused.code);

  const read = engine.read(points);

  if ("refused" in read) throw new TypeError(read.refused.code);

  const [ux, uz] = [p1[0] - p0[0], p1[1] - p0[1]];
  const [wx, wz] = [p3[0] - p0[0], p3[1] - p0[1]];
  const [width, length] = [Math.hypot(ux, uz), Math.hypot(wx, wz)];

  const walls = points.map((id) => {
    const at = read.derived.get(id);

    if (at?.kind !== "point") throw new TypeError("not a point");

    const [dx, dz] = [at.x - p0[0], at.z - p0[1]];

    return [cm((dx * ux + dz * uz) / width), cm((dx * wx + dz * wz) / length)];
  });

  return { walls, width: cm(width), length: cm(length) };
}

test("a roof traced on the sample's hall has its walls set in by 0.5 m at the eaves and 0.3 m at the gable ends", () => {
  const { walls, width, length } = wallsOf();

  for (const corner of [
    [0.5, 0.3],
    [cm(width - 0.5), 0.3],
    [cm(width - 0.5), cm(length - 0.3)],
    [0.5, cm(length - 0.3)],
  ])
    expect(walls).toContainEqual(corner);
});
