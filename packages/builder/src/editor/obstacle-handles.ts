// An obstacle's handles (ADR 35 *Obstacles*, #950). In Resize a box's far sides size its width and
// depth, a hedge's its length and depth, a cylinder's and a tree's side its radius, and the top
// every one's height; its corner or centre stays. Move and Rotate have the gizmo. Each stands where
// the engine reads the obstacle. Loads no three.js.
import type { Derived, Id, Operation } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { FieldName } from "./mode.ts";
import type { Gesture } from "./gesture.ts";
import { gone } from "./sizes.ts";

export type ObstacleValue = Extract<Derived, { readonly kind: "obstacle" }>;

/** The sizes a handle sizes, by its name, and the Resize handle each is. */
const SIZES = {
  obstacleWidth: { handle: "width", field: "width" },
  obstacleDepth: { handle: "depth", field: "depth" },
  obstacleLength: { handle: "length", field: "length" },
  obstacleHeight: { handle: "height", field: "tall" },
  obstacleRadius: { handle: "radius", field: "radius" },
} as const satisfies Record<string, { readonly handle: string; readonly field: FieldName }>;

type Named = keyof typeof SIZES;

/** A handle sizing the obstacle `id` along `axis`, 1 long, from `size`. */
export interface ObstacleHandle {
  readonly handle: Named;
  readonly id: Id;
  readonly at: Vec3;
  readonly axis: Vec3;
  readonly size: number;
}

const UP: Vec3 = [0, 1, 0];

/** An obstacle's sizes the inspector takes a typed value for: its handles' names. */
export type GroundSizing = Named;

export const isGroundSizing = (field: string): field is GroundSizing => field in SIZES;

/** The Resize that sets the size `field` of the obstacle `id`. */
export const groundSizing = (id: Id, field: GroundSizing, value: number): Operation => ({
  op: "resize",
  id,
  handle: SIZES[field].handle,
  value,
});

/** The sizes `obstacle` has, each as the inspector types it, and its value. */
export function sizesOf({ obstacle }: ObstacleValue): readonly (readonly [GroundSizing, number])[] {
  const height: readonly [GroundSizing, number] = ["obstacleHeight", obstacle.height];

  if (obstacle.kind === "box")
    return [["obstacleWidth", obstacle.width], ["obstacleDepth", obstacle.depth], height];

  if (obstacle.kind === "hedge")
    return [["obstacleLength", obstacle.length], ["obstacleDepth", obstacle.depth], height];

  return [["obstacleRadius", obstacle.radius], height];
}

/** Whether `handle` is one of an obstacle's. */
export const onObstacle = (handle: { readonly handle: string }): handle is ObstacleHandle =>
  handle.handle in SIZES;

/** The middle of `obstacle`'s footprint, x and z: where Move's gizmo stands, and what a typed
 * place moves. */
export function middleOf({ obstacle, along }: ObstacleValue): readonly [number, number] {
  if (obstacle.kind === "cylinder" || obstacle.kind === "tree") return obstacle.centre;

  const run = obstacle.kind === "box" ? obstacle.width : obstacle.length;
  const [x, z] = obstacle.corner;

  // Its depth runs a quarter turn clockwise from its width, seen from above.
  return [
    x + (along[0] * run) / 2 - (along[1] * obstacle.depth) / 2,
    z + (along[1] * run) / 2 + (along[0] * obstacle.depth) / 2,
  ];
}

/** A cylinder's or a tree's radius handle: a tree's at its crown's middle, a pole's half way up. */
function roundOf(
  id: Id,
  value: ObstacleValue,
  [x, z]: readonly [number, number],
): ObstacleHandle[] {
  const { obstacle } = value;

  if (obstacle.kind !== "cylinder" && obstacle.kind !== "tree") return [];

  const { radius, height } = obstacle;
  const broadleaf = obstacle.kind === "tree" && obstacle.crown === "broadleaf";
  const y = broadleaf ? height - radius : height / 2;

  return [{ handle: "obstacleRadius", id, at: [x + radius, y, z], axis: [1, 0, 0], size: radius }];
}

/** A box's or a hedge's handles on its far sides: its width or length, and its depth. */
function sidesOf(
  id: Id,
  value: ObstacleValue,
  [x, z]: readonly [number, number],
): ObstacleHandle[] {
  const { obstacle, along } = value;

  if (obstacle.kind !== "box" && obstacle.kind !== "hedge") return [];

  const run = obstacle.kind === "box" ? obstacle.width : obstacle.length;
  const axis: Vec3 = [along[0], 0, along[1]];
  const across: Vec3 = [-along[1], 0, along[0]];

  const side = (by: Vec3, reach: number): Vec3 => [
    x + (by[0] * reach) / 2,
    obstacle.height / 2,
    z + (by[2] * reach) / 2,
  ];

  const handle = obstacle.kind === "box" ? "obstacleWidth" : "obstacleLength";

  return [
    { handle, id, at: side(axis, run), axis, size: run },
    {
      handle: "obstacleDepth",
      id,
      at: side(across, obstacle.depth),
      axis: across,
      size: obstacle.depth,
    },
  ];
}

/** The handles of `mode` on the obstacle `id` as the engine reads it; none but in Resize. */
export function obstacleHandles(
  mode: Mode,
  id: Id,
  value: ObstacleValue,
): readonly ObstacleHandle[] {
  if (mode !== "resize") return [];

  const middle = middleOf(value);
  const { height } = value.obstacle;

  return [
    ...roundOf(id, value, middle),
    ...sidesOf(id, value, middle),
    { handle: "obstacleHeight", id, at: [middle[0], height, middle[1]], axis: UP, size: height },
  ];
}

/** The gesture of a press on an obstacle's `handle` along `ray`: the size the engine read, and as
 * much more as the pointer went along the handle's axis. */
export function obstacleGesture(handle: ObstacleHandle, ray: Ray): Gesture {
  const { size, id, at, axis } = handle;
  const { handle: named, field } = SIZES[handle.handle];
  const went = gone(ray, at, axis);

  return {
    names: [field],
    start: [size],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [size + by];
    },
    operation: ([to = size]) => ({ op: "resize", id, handle: named, value: to }),
  };
}
