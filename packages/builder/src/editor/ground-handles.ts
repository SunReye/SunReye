// What stands on the ground, sized and placed (ADR 35, #950, #951): an obstacle's handles are its
// own module's; a ground surface's far sides size its width and depth, a car place's its width and
// length, and a fence's top its height, each kept at its corner. Each stands where the engine reads
// the item. Move and Rotate have the gizmo, Edit shape a fence's points. Loads no three.js.
import type { Derived, Flat, Id } from "@sunreye/scene";
import type { Vec3 } from "./camera.ts";
import { isOnGround, type GROUND, type Mode } from "./filter.ts";
import {
  obstacleHandles,
  obstacleMiddle,
  sizesOf,
  type GroundSizing,
  type GroundSizer,
  type ObstacleValue,
} from "./obstacle-handles.ts";

/** What the engine reads of something on the ground: a rack field is one where it lies on no roof
 * face (#990), sized by the roof rack's handles. */
export type GroundValue =
  | ObstacleValue
  | Extract<Derived, { readonly kind: "groundSurface" | "carPlace" | "fence" | "rackField" }>;

/** Whether `value` is of something on the ground. */
export const isGround = (value: Derived | undefined): value is GroundValue =>
  value !== undefined &&
  (value.kind === "rackField" ? value.face === undefined : isOnGround(value.kind));

/** The kind a filter picks what `value` reads as on the ground: a rack field on no roof face is a
 * ground rack field, the others what they are; none for what stands elsewhere. */
export function groundKindOf(value: Derived | undefined): (typeof GROUND)[number] | undefined {
  if (value?.kind === "rackField") return value.face === undefined ? "groundRackField" : undefined;

  return value !== undefined && isOnGround(value.kind) ? value.kind : undefined;
}

/** A rectangle's corner, its sizes along x and z before its turn, the handles that size each,
 * and the way x runs. */
interface Lot {
  readonly corner: Flat;
  readonly sizes: readonly [number, number];
  readonly sizings: readonly [GroundSizing, GroundSizing];
  readonly along: Flat;
}

/** The rectangle a ground surface or a car place lies on; none for a fence. */
function lotOf(value: GroundValue): Lot | undefined {
  if (value.kind === "groundSurface") {
    const { corner, width, depth } = value.surface;

    return {
      corner,
      sizes: [width, depth],
      sizings: ["groundWidth", "groundDepth"],
      along: value.along,
    };
  }

  if (value.kind !== "carPlace") return undefined;

  const { corner, width, length } = value.place;

  // A car place's z side is a car's length.
  return {
    corner,
    sizes: [width, length],
    sizings: ["groundWidth", "groundLength"],
    along: value.along,
  };
}

/** The place `run` along a lot's x side and `deep` along its z side from its corner. */
function at({ corner: [x, z], along }: Lot, run: number, deep: number): Flat {
  // Its z side runs a quarter turn clockwise from its x side, seen from above.
  return [x + along[0] * run - along[1] * deep, z + along[1] * run + along[0] * deep];
}

/** The middle of what `value` covers on the ground, x and z: where Move's gizmo stands, and what a
 * typed place moves. A fence's is the middle of its points' extent. */
export function groundMiddle(value: GroundValue): Flat {
  if (value.kind === "obstacle") return obstacleMiddle(value);

  if (value.kind === "rackField") return value.centre;

  const lot = lotOf(value);

  if (lot !== undefined) return at(lot, lot.sizes[0] / 2, lot.sizes[1] / 2);

  const points = value.kind === "fence" ? value.fence.points : [];

  const span = (axis: "x" | "z"): number => {
    const values = points.map((point) => point[axis]);

    return (Math.min(...values) + Math.max(...values)) / 2;
  };

  return [span("x"), span("z")];
}

/** The sizes `value` has, each as the inspector types it, and its value. */
export function groundSizes(value: GroundValue): readonly (readonly [GroundSizing, number])[] {
  if (value.kind === "obstacle") return sizesOf(value);

  if (value.kind === "fence") return [["groundHeight", value.fence.height]];

  const lot = lotOf(value);

  return lot === undefined
    ? []
    : [
        [lot.sizings[0], lot.sizes[0]],
        [lot.sizings[1], lot.sizes[1]],
      ];
}

/** A lot's handles on its far sides, on the ground. */
function sidesOf(id: Id, value: GroundValue): GroundSizer[] {
  const lot = lotOf(value);

  if (lot === undefined) return [];

  const [width, deep] = lot.sizes;
  const [along, across] = lot.sizings;
  const [[x, z], [ax, az]] = [at(lot, width, deep / 2), at(lot, width / 2, deep)];

  return [
    {
      handle: along,
      id,
      at: [x, 0, z],
      axis: [lot.along[0], 0, lot.along[1]],
      size: width,
    },
    { handle: across, id, at: [ax, 0, az], axis: [-lot.along[1], 0, lot.along[0]], size: deep },
  ];
}

const UP: Vec3 = [0, 1, 0];

/** The handles of `mode` on `value`, the item `id` on the ground; none but in Resize. */
export function groundHandles(mode: Mode, id: Id, value: GroundValue): readonly GroundSizer[] {
  if (value.kind === "obstacle") return obstacleHandles(mode, id, value);

  if (mode !== "resize") return [];

  if (value.kind !== "fence") return sidesOf(id, value);

  const [x, z] = groundMiddle(value);
  const { height } = value.fence;

  return [{ handle: "groundHeight", id, at: [x, height, z], axis: UP, size: height }];
}
