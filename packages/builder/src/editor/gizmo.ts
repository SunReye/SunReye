// The transform gizmo (ADR 31 *Handles per mode*, #924): Move's arrows along the ground axes and
// the eave's direction and its free drag, Rotate's one vertical ring. Where it stands comes from
// the engine's reading of the selection; which handles show, and which one a press is on, from
// the camera. Loads no three.js.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a reading's meshes are typed arrays. */
import type { Id, Reading } from "@sunreye/scene";
import {
  frameOf,
  pixelOf,
  type Camera,
  type Canvas,
  type Pixel,
  type Ray,
  type Vec3,
} from "./camera.ts";

/** Where the gizmo stands: over the middle of the selection, on its top. */
export interface Grip {
  readonly centre: Vec3;
  /** The selection's first eave, level and of length 1, where it runs along neither ground axis. */
  readonly eave?: Vec3;
}

export type Handle =
  | {
      readonly handle: "arrow";
      readonly axis: "x" | "z" | "eave";
      readonly from: Vec3;
      readonly to: Vec3;
    }
  /** Drawn as a square `size` out from its middle. */
  | { readonly handle: "free"; readonly at: Vec3; readonly size: number }
  | { readonly handle: "ring"; readonly centre: Vec3; readonly radius: number };

/** A handle shows only seen at least this far, in degrees, from end-on (ADR 31 *Shallow views*). */
const SHALLOW = 15;

/** An arrow's length and the ring's radius, as parts of the camera's distance: about one size on
 * the canvas however near. */
const ARROW = 0.16;
const RING = 0.2;

/** Where an arrow starts, as a part of its length out from the middle. */
const FOOT = 0.3;

/** Half a handle's touch target, in pixels: the target is 44 px (ADR 35 *Touch*). */
const REACH = 22;

/** Points the ring is judged by. */
const RING_STEPS = 48;

/** An eave within this many degrees of a ground axis is that axis's arrow. */
const ALIGNED = 1;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const ground = (direction: Vec3): Vec3 => {
  const length = Math.hypot(direction[0], direction[2]);

  return [direction[0] / length, 0, direction[2] / length];
};

/** The level direction of the edge `id` from its start to its end; none where none is read. */
function directionOf(derived: Reading["derived"], id: Id): Vec3 | undefined {
  const edge = derived.get(id);

  if (edge?.kind !== "edge") return undefined;

  const [from, to] = [derived.get(edge.from), derived.get(edge.to)];

  return from?.kind === "point" && to?.kind === "point"
    ? ground([to.x - from.x, 0, to.z - from.z])
    : undefined;
}

/** Whether `direction` runs within the aligned angle of a ground axis. */
function aligned(direction: Vec3): boolean {
  const off = Math.abs(Math.atan2(direction[2], direction[0]) * (180 / Math.PI)) % 90;

  return Math.min(off, 90 - off) < ALIGNED;
}

/** The first eave of `reading`: its lowest face's with a base edge, from the edge's points. */
function eaveOf({ derived }: Reading): Vec3 | undefined {
  const bases = [...derived]
    .toSorted(([a], [b]) => a - b)
    .flatMap(([, value]) =>
      value.kind === "face" && value.baseEdge !== undefined ? [value.baseEdge] : [],
    );

  for (const base of bases) {
    const eave = directionOf(derived, base);

    if (eave !== undefined) return aligned(eave) ? undefined : eave;
  }

  return undefined;
}

/** Lowest and highest x, the top, lowest and highest z, widened as places are seen. */
class Extent {
  readonly bounds = [Infinity, -Infinity, 0, Infinity, -Infinity];

  /** Widens it to the plan place `x`, `z`, `y` high. */
  see(x: number, y: number, z: number): void {
    const { bounds } = this;

    [bounds[0], bounds[1]] = [Math.min(bounds[0] ?? x, x), Math.max(bounds[1] ?? x, x)];
    bounds[2] = Math.max(bounds[2] ?? y, y);
    [bounds[3], bounds[4]] = [Math.min(bounds[3] ?? z, z), Math.max(bounds[4] ?? z, z)];
  }
}

/** The extent of `reading`'s meshes and points; none where it has neither. A running bound, as
 * a large selection's vertices are too many to spread into one call. */
function extentOf({ meshes, derived }: Reading): readonly number[] | undefined {
  const extent = new Extent();

  for (const { positions } of meshes.values())
    for (let at = 0; at < positions.length; at += 3)
      extent.see(positions[at] ?? 0, positions[at + 1] ?? 0, positions[at + 2] ?? 0);

  for (const value of derived.values()) if (value.kind === "point") extent.see(value.x, 0, value.z);

  return Number.isFinite(extent.bounds[0]) ? extent.bounds : undefined;
}

/** Where the gizmo stands for the selection `reading` reads; none where it has no extent. */
export function gripOf(reading: Reading): Grip | undefined {
  const extent = extentOf(reading);

  if (extent === undefined) return undefined;

  const [west = 0, east = 0, top = 0, north = 0, south = 0] = extent;
  const eave = eaveOf(reading);

  return {
    centre: [(west + east) / 2, top, (north + south) / 2],
    ...(eave !== undefined && { eave }),
  };
}

/** `grip` moved by `offset`, x and z. */
export const movedBy = (grip: Grip, [x, z]: readonly [number, number]): Grip => ({
  ...grip,
  centre: [grip.centre[0] + x, grip.centre[1], grip.centre[2] + z],
});

/** Degrees between the line of sight to `at` and the ground. */
function sightElevation(camera: Camera, at: Vec3): number {
  const { eye } = frameOf(camera);
  const sight: Vec3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];

  return (Math.asin(Math.abs(sight[1]) / Math.hypot(...sight)) * 180) / Math.PI;
}

/** Whether `axis` is seen within the shallow angle of end-on from the camera. */
function endOn(camera: Camera, at: Vec3, axis: Vec3): boolean {
  const { eye } = frameOf(camera);
  const sight: Vec3 = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const lengthwise = Math.abs(sight[0] * axis[0] + sight[1] * axis[1] + sight[2] * axis[2]);

  return lengthwise / Math.hypot(...sight) > Math.cos(radians(SHALLOW));
}

const AXES: readonly (readonly ["x" | "z" | "eave", (grip: Grip) => Vec3 | undefined])[] = [
  ["x", () => [1, 0, 0]],
  ["z", () => [0, 0, 1]],
  ["eave", ({ eave }) => eave],
];

/** Move's arrows and free drag on `grip` as `camera` sees them, end-on ones hidden. */
function moveHandles(grip: Grip, camera: Camera): readonly Handle[] {
  const { centre } = grip;
  const length = ARROW * Math.hypot(...frameOf(camera).eye.map((v, i) => v - (centre[i] ?? 0)));
  const shown: Handle[] = [];

  for (const [axis, of] of AXES) {
    const direction = of(grip);

    if (direction === undefined || endOn(camera, centre, direction)) continue;

    const at = (part: number): Vec3 => [
      centre[0] + direction[0] * length * part,
      centre[1],
      centre[2] + direction[2] * length * part,
    ];

    // Out from the middle, which is the free drag's.
    shown.push({ handle: "arrow", axis, from: at(FOOT), to: at(1) });
  }

  if (sightElevation(camera, centre) >= SHALLOW)
    shown.push({ handle: "free", at: centre, size: length * FOOT * 0.6 });

  return shown;
}

/** The handles of `mode` on `grip` that `camera` shows. */
export function handlesOf(mode: string, grip: Grip | undefined, camera: Camera): readonly Handle[] {
  if (grip === undefined) return [];

  if (mode === "move") return moveHandles(grip, camera);

  if (mode !== "rotate" || sightElevation(camera, grip.centre) < SHALLOW) return [];

  const radius = RING * Math.hypot(...frameOf(camera).eye.map((v, i) => v - (grip.centre[i] ?? 0)));

  return [{ handle: "ring", centre: grip.centre, radius }];
}

/** The pixels a handle is judged by: a line's ends, or the ring's points in order. */
function traced(handle: Handle): readonly Vec3[] {
  if (handle.handle === "arrow") return [handle.from, handle.to];

  if (handle.handle === "free") return [handle.at];

  const { centre, radius } = handle;

  return Array.from({ length: RING_STEPS + 1 }, (_, step): Vec3 => {
    const turn = (step / RING_STEPS) * 2 * Math.PI;

    return [centre[0] + Math.sin(turn) * radius, centre[1], centre[2] - Math.cos(turn) * radius];
  });
}

/** Pixels from `pixel` to the segment from `a` to `b`. */
function toSegment([x, y]: Pixel, a: Pixel, b: Pixel): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const square = dx * dx + dy * dy;

  const t =
    square === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / square));

  return Math.hypot(x - (a[0] + t * dx), y - (a[1] + t * dy));
}

/** How far in pixels `handle` shows from `pixel`. */
function reachOf(handle: Handle, camera: Camera, canvas: Canvas, pixel: Pixel): number {
  // A pixel is a pair: flattening would spill it.
  const seen = traced(handle).flatMap((point) => {
    const shown = pixelOf(camera, canvas, point);

    return shown === undefined ? [] : [shown];
  });

  const [first] = seen;

  if (first === undefined) return Infinity;

  if (seen.length === 1) return toSegment(pixel, first, first);

  return Math.min(...seen.slice(1).map((point, at) => toSegment(pixel, seen[at] ?? point, point)));
}

/** The handle a press at `pixel` is on: the nearest within its touch target. */
export function handleAt(
  handles: readonly Handle[],
  camera: Camera,
  canvas: Canvas,
  pixel: Pixel,
): Handle | undefined {
  let nearest: Handle | undefined;
  let best = REACH;

  for (const handle of handles) {
    const reach = reachOf(handle, camera, canvas, pixel);

    if (reach <= best) [nearest, best] = [handle, reach];
  }

  return nearest;
}

/** How far along the line from `from` in `axis` the ray passes nearest it; none for a ray along
 * the line. */
export function along({ origin, direction }: Ray, from: Vec3, axis: Vec3): number | undefined {
  const w: Vec3 = [from[0] - origin[0], from[1] - origin[1], from[2] - origin[2]];
  const b = axis[0] * direction[0] + axis[1] * direction[1] + axis[2] * direction[2];
  const d = axis[0] * w[0] + axis[1] * w[1] + axis[2] * w[2];
  const e = direction[0] * w[0] + direction[1] * w[1] + direction[2] * w[2];
  const square = 1 - b * b;

  return square < 1e-9 ? undefined : (b * e - d) / square;
}

/** Where `ray` meets the level `height` above the ground, x and z; none for one that misses it. */
export function onLevel(
  { origin, direction }: Ray,
  height: number,
): readonly [number, number] | undefined {
  const far = (height - origin[1]) / direction[1];

  if (!Number.isFinite(far) || far <= 0) return undefined;

  return [origin[0] + direction[0] * far, origin[2] + direction[2] * far];
}

/** Degrees clockwise seen from above from north to the plan direction `x`, `z`. */
export const heading = (x: number, z: number): number => (Math.atan2(x, -z) * 180) / Math.PI;
