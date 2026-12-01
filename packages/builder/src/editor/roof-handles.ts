// The handles of the roof items that are sized (ADR 35 *Roof chimneys*, *Roof windows*, #948,
// #949). Move's arrows slide one in its face and Rotate's ring turns it in its face: the engine
// takes the selection's offset and angle so. In Resize one on a chimney's lid's right edge sizes
// its width, one on its upper edge its depth, both level along its own sides, and one in its
// lid's middle its height; one on a window's right edge sizes its width and one on its upper edge
// its length, along the roof; a rack field's, level, its width on its east and its length on its
// back (#987). Each stands on the footing the engine reads, and the engine keeps a
// drag on the face. Existing PV has none. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Gesture } from "./gesture.ts";
import { gone } from "./sizes.ts";

export type Chimney = Extract<Derived, { readonly kind: "roofChimney" }>;

export type Window = Extract<Derived, { readonly kind: "roofWindow" }>;

export type Rack = Extract<Derived, { readonly kind: "rackField" }>;

/** A handle on the roof item `id`, at `at`, sizing it along `axis` from `size`. */
export interface RoofHandle {
  readonly handle:
    | "chimneyWidth"
    | "chimneyDepth"
    | "chimneyHeight"
    | "windowWidth"
    | "windowLength"
    | "rackWidth"
    | "rackLength";
  readonly id: Id;
  readonly at: Vec3;
  readonly axis: Vec3;
  readonly size: number;
}

const NAMES = new Set([
  "chimneyWidth",
  "chimneyDepth",
  "chimneyHeight",
  "windowWidth",
  "windowLength",
  "rackWidth",
  "rackLength",
]);

/** What each handle sizes, by Resize's handle and the value box's field. */
const SIZED = {
  chimneyWidth: ["width", "width"],
  chimneyDepth: ["depth", "depth"],
  chimneyHeight: ["height", "tall"],
  windowWidth: ["width", "width"],
  windowLength: ["length", "length"],
  rackWidth: ["width", "width"],
  rackLength: ["length", "length"],
} as const;

/** Whether `handle` is one of a roof item's. */
export const onRoofItem = (handle: { readonly handle: string }): handle is RoofHandle =>
  NAMES.has(handle.handle);

/** The level direction from `from` to `to`, one long. */
function level(from: Vec3, to: Vec3): Vec3 {
  const [x, z] = [to[0] - from[0], to[2] - from[2]];
  const long = Math.hypot(x, z);

  return [x / long, 0, z / long];
}

/** The middle of `one` and `other`, at the height `top`. */
const between = (one: Vec3, other: Vec3, top: number): Vec3 => [
  (one[0] + other[0]) / 2,
  top,
  (one[2] + other[2]) / 2,
];

/** The unit vector from `from` to `to`. */
function along(from: Vec3, to: Vec3): Vec3 {
  const by: Vec3 = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(...by);

  return [by[0] / long, by[1] / long, by[2] / long];
}

/** Resize's handles on the window `id` as the engine reads it, standing on its pane: its width on
 * the right edge, level, and its length on the upper edge, up the roof. None in another mode, and
 * none on one whose face is gone. */
function windowHandles(mode: Mode, id: Id, window: Window): readonly RoofHandle[] {
  const { footing, width, length } = window;

  if (mode !== "resize" || footing === undefined) return [];

  const [low, right, high, left] = footing;

  return [
    {
      handle: "windowWidth",
      id,
      at: between(right, high, (right[1] + high[1]) / 2),
      axis: level(low, right),
      size: width,
    },
    {
      handle: "windowLength",
      id,
      at: between(high, left, (high[1] + left[1]) / 2),
      axis: along(right, high),
      size: length,
    },
  ];
}

/** Resize's handles on the rack field `id` as the engine reads it, standing on its face: its
 * width on its right side and its length on its back, both level. None in another mode, and none
 * on one whose face is gone. */
function rackHandles(mode: Mode, id: Id, rack: Rack): readonly RoofHandle[] {
  const { footing, width, length } = rack;

  if (mode !== "resize" || footing === undefined) return [];

  const [low, right, high, left] = footing;

  return [
    {
      handle: "rackWidth",
      id,
      at: between(right, high, right[1]),
      axis: level(low, right),
      size: width,
    },
    {
      handle: "rackLength",
      id,
      at: between(high, left, high[1]),
      axis: level(right, high),
      size: length,
    },
  ];
}

/** Resize's handles on the roof item `id` as the engine reads it. */
export function roofHandles(
  mode: Mode,
  id: Id,
  value: Chimney | Window | Rack,
): readonly RoofHandle[] {
  if (value.kind === "rackField") return rackHandles(mode, id, value);

  return value.kind === "roofWindow"
    ? windowHandles(mode, id, value)
    : chimneyHandles(mode, id, value);
}

/** Resize's handles on the chimney `id` as the engine reads it; none in another mode, and none on
 * one whose face is gone. */
function chimneyHandles(mode: Mode, id: Id, chimney: Chimney): readonly RoofHandle[] {
  const { footing, top, width, depth, height } = chimney;

  if (mode !== "resize" || footing === undefined || top === undefined) return [];

  const [low, right, high, left] = footing;

  return [
    {
      handle: "chimneyWidth",
      id,
      at: between(right, high, top),
      axis: level(low, right),
      size: width,
    },
    {
      handle: "chimneyDepth",
      id,
      at: between(high, left, top),
      axis: level(right, high),
      size: depth,
    },
    { handle: "chimneyHeight", id, at: between(low, high, top), axis: [0, 1, 0], size: height },
  ];
}

/** The gesture of a press on a roof item's `handle` along `ray`: the size the engine read, and as
 * much more as the pointer went along the handle's axis. */
export function roofGesture(handle: RoofHandle, ray: Ray): Gesture {
  const went = gone(ray, handle.at, handle.axis);
  const [resized, field] = SIZED[handle.handle];

  return {
    names: [field],
    start: [handle.size],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [handle.size + by];
    },
    operation: ([to = handle.size]) => ({
      op: "resize",
      id: handle.id,
      handle: resized,
      value: to,
    }),
  };
}
