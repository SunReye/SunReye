/// <reference types="bun" />
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
// What the renderer makes of an engine mesh (#930): which surface it is, so which clay it is drawn
// in, and where a roof face's edges run, so where its trim lies.
import { expect, test } from "bun:test";
import type { Mesh } from "@sunreye/scene";
import { MeshStandardMaterial } from "three";
import {
  outlineOf,
  surfaceOf,
  trimmed,
} from "../../../../../../packages/builder/src/editor/solids.ts";

const FINISH = new MeshStandardMaterial();

/** A mesh of `corners`, each x, y, z (y up), fanned from the first. */
function mesh(corners: readonly (readonly [number, number, number])[]): Mesh {
  const [first, ...rest] = corners;

  if (first === undefined) throw new TypeError("no corners");

  return {
    positions: new Float32Array(corners.flat()),
    indices: new Uint32Array(rest.slice(1).flatMap((_, i) => [0, i + 1, i + 2])),
  };
}

const WALL = mesh([
  [0, 0, 0],
  [4, 0, 0],
  [4, 3, 0],
  [0, 3, 0],
]);

const SLOPE = mesh([
  [0, 3, 0],
  [10, 3, 0],
  [10, 5, -4],
  [0, 5, -4],
]);

const FLAT = mesh([
  [0, 3, 0],
  [10, 3, 0],
  [10, 3, -4],
  [0, 3, -4],
]);

test("a vertical mesh is a wall, one that leans or lies is a roof", () => {
  expect(surfaceOf(WALL)).toBe("wall");
  expect(surfaceOf(SLOPE)).toBe("roof");
  expect(surfaceOf(FLAT)).toBe("roof");
});

test("a wall that is no rectangle is a wall all the same", () => {
  // The gable end: a pentagon, its top edge in the roof's plane.
  const gable = mesh([
    [0, 0, 0],
    [8, 0, 0],
    [8, 3, 0],
    [4, 5, 0],
    [0, 3, 0],
  ]);

  expect(surfaceOf(gable)).toBe("wall");
});

test("a mesh's outline is its corners in the crate's frame: east, north, up", () => {
  const corners = outlineOf(SLOPE);

  expect(corners).toHaveLength(4);
  // x east, y up, z south in the mesh: north is minus z.
  expect(corners).toContainEqual([10, 4, 5]);
  expect(corners).toContainEqual([0, 0, 3]);
});

test("an outline runs round the mesh once, whichever way its triangles run and wherever they start", () => {
  const corners = outlineOf({
    positions: SLOPE.positions,
    // The other fan, turned the other way.
    indices: new Uint32Array([2, 1, 0, 3, 2, 0]),
  });

  const perimeter = corners.reduce((sum, corner, i) => {
    const next = corners[(i + 1) % corners.length] ?? corner;

    return sum + Math.hypot(next[0] - corner[0], next[1] - corner[1], next[2] - corner[2]);
  }, 0);

  // Two sides of 10 m and two of the slope's length: no diagonal.
  expect(perimeter).toBeCloseTo(2 * (10 + Math.hypot(4, 2)), 4);
});

test("a mesh with an inner corner has its outline's corners, the diagonal none", () => {
  const l = mesh([
    [0, 0, 0],
    [6, 0, 0],
    [6, 0, -3],
    [3, 0, -3],
    [3, 0, -6],
    [0, 0, -6],
  ]);

  expect(outlineOf(l)).toHaveLength(6);
});

test("pieces that do not make one loop have no outline", () => {
  const apart: Mesh = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 0, 0, 6, 0, 0, 5, 1, 0]),
    indices: new Uint32Array([0, 1, 2, 3, 4, 5]),
  };

  expect(outlineOf(apart)).toEqual([]);
  expect(outlineOf({ positions: new Float32Array(0), indices: new Uint32Array(0) })).toEqual([]);
});

/** A gable roof's two faces, `east` metres east. */
function pitched(east = 0): Mesh[] {
  const north = mesh([
    [east, 3, -8],
    [east + 10, 3, -8],
    [east + 10, 5, -4],
    [east, 5, -4],
  ]);

  const south = mesh([
    [east + 10, 3, 0],
    [east, 3, 0],
    [east, 5, -4],
    [east + 10, 5, -4],
  ]);

  return [north, south];
}

test("a gable roof's faces are trimmed with a ridge cap, gutters and verges", () => {
  const rounds = trimmed(
    pitched().map((each) => ({ corners: outlineOf(each) })),
    FINISH,
  );

  // Caps (the ridge and four verges) in one instanced mesh, gutters in another.
  expect(rounds).toHaveLength(2);
  expect(rounds.map((run) => run.count)).toEqual([5, 2]);
  // Drawn only: none of it casts or catches the sun's shadow.
  expect(rounds.every((run) => !run.castShadow && !run.receiveShadow)).toBe(true);
});

test("a flat roof has no trim", () => {
  expect(
    trimmed(
      [FLAT].map((each) => ({ corners: outlineOf(each) })),
      FINISH,
    ),
  ).toEqual([]);
});

test("kept trim with room for a run is laid again where the roof went, and the rest is made anew", () => {
  const kept = trimmed(
    pitched().map((each) => ({ corners: outlineOf(each) })),
    FINISH,
  );

  // The ridge, the verges and the gutters, 20 m east: the runs of before have room for them.
  const moved = trimmed(
    pitched(20).map((each) => ({ corners: outlineOf(each) })),
    FINISH,
    kept,
  );

  expect(moved.toSorted((a, b) => a.id - b.id)).toEqual(kept.toSorted((a, b) => a.id - b.id));

  for (const run of moved) {
    run.computeBoundingSphere();
    expect(run.boundingSphere?.center.x).toBeCloseTo(25, 0);
  }

  // A single run with room for only two rounds: the caps' five need a run of their own.
  const [, gutters] = kept;

  const again = trimmed(
    pitched().map((each) => ({ corners: outlineOf(each) })),
    FINISH,
    gutters === undefined ? [] : [gutters],
  );

  expect(again.map((run) => run.count)).toEqual([5, 2]);
  expect(again.filter((run) => run === gutters)).toHaveLength(1);
});
