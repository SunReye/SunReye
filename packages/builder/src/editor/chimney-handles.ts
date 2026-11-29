// A roof chimney's handles (ADR 35 *Roof chimneys*, #948). Move's arrows slide it in its face and
// Rotate's ring turns it in its face: the engine takes the selection's offset and angle so. In
// Resize one on its lid's right edge sizes its width, one on its upper edge its depth, both level
// along its own sides, and one in its lid's middle its height. Each stands on the footing the
// engine reads, and the engine keeps a drag on the face. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Derived, Id, Reading } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Gesture } from "./gesture.ts";
import { gone } from "./sizes.ts";

export type Chimney = Extract<Derived, { readonly kind: "roofChimney" }>;

/** A handle on the chimney `id`, at `at`, sizing it along `axis` from `size`. */
export interface ChimneyHandle {
  readonly handle: "across" | "depth" | "top";
  readonly id: Id;
  readonly at: Vec3;
  readonly axis: Vec3;
  readonly size: number;
}

const NAMES = new Set(["across", "depth", "top"]);

/** What each handle sizes, by Resize's handle and the value box's field. */
const SIZED = {
  across: ["width", "width"],
  depth: ["depth", "depth"],
  top: ["height", "tall"],
} as const;

/** The one chimney `ids` name, as `reading` reads it; none for anything else. */
export function chimneyOf(
  { derived }: Reading,
  ids: readonly Id[],
): { readonly id: Id; readonly value: Chimney } | undefined {
  const [id] = ids;
  const value = id === undefined || ids.length > 1 ? undefined : derived.get(id);

  return id !== undefined && value?.kind === "roofChimney" ? { id, value } : undefined;
}

/** Whether `handle` is one of a chimney's. */
export const onChimney = (handle: { readonly handle: string }): handle is ChimneyHandle =>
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

/** Resize's handles on the chimney `id` as the engine reads it; none in another mode, and none on
 * one whose face is gone. */
export function chimneyHandles(mode: Mode, id: Id, chimney: Chimney): readonly ChimneyHandle[] {
  const { footing, top, width, depth, height } = chimney;

  if (mode !== "resize" || footing === undefined || top === undefined) return [];

  const [low, right, high, left] = footing;

  return [
    { handle: "across", id, at: between(right, high, top), axis: level(low, right), size: width },
    { handle: "depth", id, at: between(high, left, top), axis: level(right, high), size: depth },
    { handle: "top", id, at: between(low, high, top), axis: [0, 1, 0], size: height },
  ];
}

/** The gesture of a press on a chimney's `handle` along `ray`: the size the engine read, and as
 * much more as the pointer went along the handle's axis. */
export function chimneyGesture(handle: ChimneyHandle, ray: Ray): Gesture {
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
