// A balcony's handles (ADR 35 *Balconies*, #947). In Move one in the middle of its floor slides
// it along its wall and up and down; in Resize one on its far end sizes its width, one on its
// front its depth and one on its railing's top its railing. Each stands where the engine reads
// the balcony, and the engine keeps what a drag asks on its wall. Loads no three.js.
import type { BalconyValues, Id } from "@sunreye/scene";
import type { Ray, Vec3 } from "./camera.ts";
import type { Mode } from "./filter.ts";
import type { Gesture } from "./gesture.ts";
import type { OpeningHandle } from "./opening-handles.ts";
import { gone } from "./sizes.ts";

/** A balcony's own sizing handles, beside the slide and the width it shares with an opening. */
export type BalconySizer =
  /** On its front, in the middle: `out` is the level direction out of its wall, 1 long. */
  | {
      readonly handle: "depth";
      readonly id: Id;
      readonly at: Vec3;
      readonly out: Vec3;
      readonly depth: number;
    }
  /** On its railing's top, in the middle of its front. */
  | { readonly handle: "railing"; readonly id: Id; readonly at: Vec3; readonly railing: number };

const NAMES = new Set(["depth", "railing"]);

const UP: Vec3 = [0, 1, 0];

/** Whether `handle` is one of a balcony's own. */
export const onBalcony = (handle: { readonly handle: string }): handle is BalconySizer =>
  NAMES.has(handle.handle);

/** The handles of `mode` on the balcony `id` as the engine reads it; none in a mode that has none
 * for it, and none on one whose wall is gone. */
export function balconyHandles(
  mode: Mode,
  id: Id,
  balcony: BalconyValues,
): readonly (OpeningHandle | BalconySizer)[] {
  const { at, along, out, width, depth, railing } = balcony;

  if (at === undefined || along === undefined || out === undefined) return [];

  const axis: Vec3 = [along[0], 0, along[1]];
  const outward: Vec3 = [out[0], 0, out[1]];

  /** The place `run` metres along from its floor's corner at the wall's start, `rise` up and
   * `forth` out. */
  const place = (run: number, rise: number, forth: number): Vec3 => [
    at[0] + axis[0] * run + outward[0] * forth,
    at[1] + rise,
    at[2] + axis[2] * run + outward[2] * forth,
  ];

  if (mode === "move")
    return [{ handle: "slide", id, at: place(width / 2, 0, depth / 2), along: axis, up: true }];

  if (mode !== "resize") return [];

  return [
    { handle: "width", id, at: place(width, 0, depth / 2), along: axis, width },
    { handle: "depth", id, at: place(width / 2, 0, depth), out: outward, depth },
    { handle: "railing", id, at: place(width / 2, railing, depth), railing },
  ];
}

/** The gesture of a press on a balcony's own `handle` along `ray`: the size the engine read, and
 * as much more as the pointer went out of its wall or up. */
export function balconyGesture(handle: BalconySizer, ray: Ray): Gesture {
  const [size, axis] =
    handle.handle === "depth" ? [handle.depth, handle.out] : [handle.railing, UP];

  const went = gone(ray, handle.at, axis);

  return {
    names: [handle.handle],
    start: [size],
    at: (now) => {
      const by = went(now);

      return by === undefined ? undefined : [size + by];
    },
    operation: ([to = size]) => ({
      op: "resize",
      id: handle.id,
      handle: handle.handle,
      value: to,
    }),
  };
}
