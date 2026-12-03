// The selection box (ADR 31 *Several objects*, #923): an element is in it where every corner of
// its meshes shows inside it. The meshes are read when the box is let go, and none is kept.
import type { Engine, Id } from "@sunreye/scene";
import { pixelOf, type Camera, type Canvas, type Pixel } from "./camera.ts";
import type { Kind, Picked } from "./filter.ts";

/** A box on the canvas between two corners, in either order. */
export interface Box {
  readonly from: Pixel;
  readonly to: Pixel;
}

/** Where a box shows it on the canvas. */
export interface Seen {
  readonly camera: Camera;
  readonly canvas: Canvas;
}

const within = (value: number, ends: readonly [number, number]): boolean =>
  value >= Math.min(...ends) && value <= Math.max(...ends);

/** Whether every corner of `positions` shows inside `box`. */
function inside(positions: ArrayLike<number>, { from, to }: Box, seen: Seen): boolean {
  for (let i = 0; i < positions.length; i += 3) {
    const pixel = pixelOf(seen.camera, seen.canvas, [
      positions[i] ?? 0,
      positions[i + 1] ?? 0,
      positions[i + 2] ?? 0,
    ]);

    if (
      pixel === undefined ||
      !within(pixel[0], [from[0], to[0]]) ||
      !within(pixel[1], [from[1], to[1]])
    )
      return false;
  }

  return true;
}

/** Those of `ids` whose meshes show wholly inside `box`; one without a mesh is in none. */
export function boxed(
  engine: Pick<Engine, "read">,
  ids: readonly Id[],
  box: Box,
  seen: Seen,
): readonly Id[] {
  return ids.filter((id) => {
    const reading = engine.read([id]);

    if ("refused" in reading || reading.meshes.size === 0) return false;

    return [...reading.meshes.values()].every(
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a mesh's corners are a typed array.
      ({ positions }) => inside(positions, box, seen),
    );
  });
}

/** `kept` with each of `ids` of `kind` wholly in `box` added. */
export function withBoxed(
  engine: Pick<Engine, "read">,
  [kind, ids]: readonly [Kind | undefined, readonly Id[]],
  kept: readonly Picked[],
  [box, seen]: readonly [Box, Seen],
): readonly Picked[] {
  const added = boxed(engine, ids, box, seen).flatMap((id): Picked[] =>
    kind === undefined || kept.some((each) => each.id === id) ? [] : [{ id, kind }],
  );

  return [...kept, ...added];
}
