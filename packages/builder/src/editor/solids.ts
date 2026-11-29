// What the renderer makes of an engine mesh (#930, ADR 35 Look): whether it is a wall or a roof,
// so which clay it is drawn in, and the corners of a roof face, so where its trim lies. The
// engine answers positions and indices only; nothing here asks it for more, as a drag's previews
// are answered while every read is refused.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- an answer's meshes are typed arrays. */
import type { Mesh } from "@sunreye/scene";
import type { InstancedMesh, MeshStandardMaterial } from "three";
import type { Face, Point } from "../scene/geometry.ts";
import { lay, rounds, runs } from "../scene/trim.ts";

export type Surface = "wall" | "roof";

/** How far from vertical a mesh's normal may lean and still be a wall: a wall's is level, a
 * roof's, flat ones too, has an upward part. */
const LEAN = 0.05;

type Vec = readonly [number, number, number];

function vertex(positions: Float32Array, i: number): Vec {
  return [positions[3 * i] ?? 0, positions[3 * i + 1] ?? 0, positions[3 * i + 2] ?? 0];
}

const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The up part of the unit normal of the first triangle of `mesh` that has an area; 0 for none. */
function rise({ positions, indices }: Mesh): number {
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => vertex(positions, indices[t + k] ?? 0));

    if (a === undefined || b === undefined || c === undefined) continue;

    const normal = cross(minus(b, a), minus(c, a));
    const length = Math.hypot(...normal);

    if (length > 1e-9) return Math.abs(normal[1]) / length;
  }

  return 0;
}

/** Whether `mesh` is a wall, which stands upright, or a roof face, which leans or lies. */
export function surfaceOf(mesh: Mesh): Surface {
  return rise(mesh) > LEAN ? "roof" : "wall";
}

/** A corner to the millimetre: two triangles of a mesh give a shared one twice, a rounding apart. */
function keyed(positions: Float32Array, i: number): string {
  const at = (axis: number): number => Math.round((positions[3 * i + axis] ?? 0) * 1000);

  return `${at(0)},${at(1)},${at(2)}`;
}

/** A side by its two corners, whichever way it runs. */
const meeting = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** How many triangles each side of `mesh` belongs to. */
function counted({ positions, indices }: Mesh): Map<string, number> {
  const sides = new Map<string, number>();

  for (let t = 0; t + 2 < indices.length; t += 3) {
    const keys = [0, 1, 2].map((k) => keyed(positions, indices[t + k] ?? 0));

    for (const [k, from] of keys.entries()) {
      const side = meeting(from, keys[(k + 1) % 3] ?? from);

      sides.set(side, (sides.get(side) ?? 0) + 1);
    }
  }

  return sides;
}

/** The corners the sides that only one triangle has run to. */
function opened(sides: ReadonlyMap<string, number>): Map<string, string[]> {
  const ends = new Map<string, string[]>();

  for (const [side, count] of sides) {
    if (count !== 1) continue;

    const [a = "", b = ""] = side.split("|");

    ends.set(a, [...(ends.get(a) ?? []), b]);
    ends.set(b, [...(ends.get(b) ?? []), a]);
  }

  return ends;
}

/** The corners where triangles meet the outside, each with the two it runs to; none for a mesh
 * with a corner that has not exactly two. */
function walled(mesh: Mesh): Map<string, [string, string]> | undefined {
  const loop = new Map<string, [string, string]>();

  for (const [corner, to] of opened(counted(mesh))) {
    const [one, other] = to;

    if (to.length !== 2 || one === undefined || other === undefined) return undefined;

    loop.set(corner, [one, other]);
  }

  return loop;
}

/** The corners of the one loop `loop` makes, in order; none where it is several. */
function around(loop: ReadonlyMap<string, [string, string]>): string[] {
  const [first] = loop.keys();

  if (first === undefined) return [];

  const order = [first];
  let before = first;
  let at = loop.get(first)?.[0] ?? first;

  while (at !== first && order.length <= loop.size) {
    order.push(at);

    const [one = at, other = at] = loop.get(at) ?? [];
    const next = one === before ? other : one;

    before = at;
    at = next;
  }

  return order.length === loop.size ? order : [];
}

/** Each corner's key and where it is: the first place a triangle puts it. */
function places({ positions, indices }: Mesh): Map<string, Point> {
  const found = new Map<string, Point>();

  for (const index of indices) {
    const key = keyed(positions, index);

    // The mesh has x east, y up and z south; the crate's frame is east, north, up.
    if (!found.has(key)) {
      found.set(key, [
        positions[3 * index] ?? 0,
        0 - (positions[3 * index + 2] ?? 0),
        positions[3 * index + 1] ?? 0,
      ]);
    }
  }

  return found;
}

/** The corners of a flat mesh's outline in the crate's frame (east, north, up), once round: none
 * for a mesh that does not make one loop. */
export function outlineOf(mesh: Mesh): Point[] {
  const loop = walled(mesh);

  if (loop === undefined) return [];

  const found = places(mesh);

  return around(loop).flatMap((corner) => {
    const place = found.get(corner);

    return place === undefined ? [] : [place];
  });
}

/** A roof face's outline and its own colour, `#rrggbb`; none, the roofs' grey. */
export interface Outline {
  readonly corners: readonly Point[];
  readonly colour?: string | undefined;
}

/** The trim of the roof faces whose outlines are `outlines`: ridge caps and verge rounds in their
 * face's colour, gutters along the eaves in the roofs' grey, in `finish`. Drawn only: none of it
 * shades. A run of the `kept` trim with room for a new one's rounds, the least such, is laid
 * again, so a drag's previews refill the GPU's buffers rather than make new ones; what is not
 * used of it is left out. */
export function trimmed(
  outlines: readonly Outline[],
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- three.js draws with it.
  finish: MeshStandardMaterial,
  kept: readonly InstancedMesh[] = [],
): InstancedMesh[] {
  const faces = outlines.flatMap(({ corners, colour }): Face[] => {
    if (corners.length <= 2) return [];

    return [
      colour === undefined ? { surface: "roof", corners } : { surface: "roof", corners, colour },
    ];
  });

  const spare = [...kept];

  return runs(faces).map((run) => {
    const room = spare
      .filter((mesh) => mesh.instanceMatrix.count >= run.length)
      .toSorted((a, b) => a.instanceMatrix.count - b.instanceMatrix.count);

    const [reused] = room;

    if (reused !== undefined) {
      spare.splice(spare.indexOf(reused), 1);
      lay(reused, run);

      return reused;
    }

    const made = rounds(run, finish);

    made.castShadow = made.receiveShadow = false;

    return made;
  });
}
