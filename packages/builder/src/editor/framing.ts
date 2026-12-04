// Framing (ADR 32 *Roof view* and *Framing the scene*): a camera moved and zoomed, at the turn it
// has, until what it is to show fills its canvas between the fixed zones: one rule for a
// perspective and a parallel view.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a mesh's corners are a typed array. */
import type { Engine } from "@sunreye/scene";
import { FOV, frameOf, pixelOf, type Camera, type Canvas, type Vec3 } from "./camera.ts";
import type { Look } from "./cameras.ts";
import { houseOf } from "./scene-objects.ts";

/** Pixels between what is framed and the zones round it. */
const MARGIN = 24;

/** The narrowest a framed view comes, in metres across: a small face or shed does not swell. */
const NARROWEST = 4;

const NO_ZONES = { top: 0, right: 0, bottom: 0, left: 0 } as const;

/** The corners of the box round `corners`. */
function boxOf(corners: readonly Vec3[]): Vec3[] {
  const along = (axis: 0 | 1 | 2): readonly [number, number] => {
    const values = corners.map((corner) => corner[axis]);

    return [Math.min(...values), Math.max(...values)];
  };

  const [xs, ys, zs] = [along(0), along(1), along(2)];

  return xs.flatMap((x) => ys.flatMap((y) => zs.map((z): Vec3 => [x, y, z])));
}

/** The corners of every mesh the engine holds, its buildings' and what stands on the ground, as a
 * box round them; none for an empty scene, or while a drag runs and the engine reads nothing. */
function sceneCorners(engine: Pick<Engine, "elements" | "read">): Vec3[] | undefined {
  // A building, and a thing on the ground, names itself as its building.
  const wholes = engine.elements().filter(({ id, building }) => id === building);
  const corners: Vec3[] = [];

  if (wholes.length === 0) return undefined;

  const reading = engine.read(wholes.map(({ id }) => id));

  if ("refused" in reading) return undefined;

  for (const { positions } of reading.meshes.values())
    for (let i = 0; i + 2 < positions.length; i += 3)
      corners.push([positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0]);

  return corners.length === 0 ? undefined : boxOf(corners);
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** One way across the view, right or up: where each corner lies along it and how deep past the
 * target, and the room's two sides as tangents of the view's angle. */
interface Across {
  readonly along: readonly number[];
  readonly depths: readonly number[];
  readonly low: number;
  readonly high: number;
}

/** The nearest the eye may stand to the target for the corners to lie within the room one way,
 * and where the target then lies that way. A corner at `a`, `d` past the target, shows within
 * the room from `distance` where `low * (distance + d) <= a - target <= high * (distance + d)`:
 * linear in both, so the tightest pair of corners gives the distance. */
function fitted({ along, depths, low, high }: Across) {
  const from = (side: number, distance: number): number[] =>
    along.map((a, i) => a - side * (distance + (depths[i] ?? 0)));

  return {
    distance: (Math.max(...from(high, 0)) - Math.min(...from(low, 0))) / (high - low),
    targetAt: (distance: number) =>
      (Math.max(...from(high, distance)) + Math.min(...from(low, distance))) / 2,
  };
}

/** `facing` at its turn, moved and zoomed so `corners` fill `canvas` between its zones. */
export function framed(facing: Camera, corners: readonly Vec3[], canvas: Canvas): Camera {
  const { width, height, zones = NO_ZONES } = canvas;

  // A canvas not laid out, or zones that leave no room: nothing to fit into.
  if (width - zones.left - zones.right <= 2 * MARGIN) return facing;

  if (height - zones.top - zones.bottom <= 2 * MARGIN) return facing;

  const { right, up, ahead } = frameOf(facing);
  const half = Math.tan((FOV / 2) * (Math.PI / 180));
  const deep = corners.map((corner) => dot(corner, ahead));
  const middle = (Math.min(...deep) + Math.max(...deep)) / 2;
  // A parallel view shows every depth at the target's.
  const depths = deep.map((depth) => (facing.orthographic === true ? 0 : depth - middle));
  const tangent = (pixel: number, size: number): number => ((2 * pixel) / size - 1) * half;

  const across = fitted({
    along: corners.map((corner) => dot(corner, right)),
    depths,
    low: (tangent(zones.left + MARGIN, width) * width) / height,
    high: (tangent(width - zones.right - MARGIN, width) * width) / height,
  });

  const upward = fitted({
    along: corners.map((corner) => dot(corner, up)),
    depths,
    low: -tangent(height - zones.bottom - MARGIN, height),
    high: -tangent(zones.top + MARGIN, height),
  });

  const distance = Math.max(
    across.distance,
    upward.distance,
    (height * NARROWEST) / (width * 2 * half),
  );

  const [u, v] = [across.targetAt(distance), upward.targetAt(distance)];
  const at = (axis: 0 | 1 | 2): number => right[axis] * u + up[axis] * v + ahead[axis] * middle;

  return { ...facing, target: [at(0), at(1), at(2)], distance };
}

/** Midpoint of the bounding box around `corners`; undefined when empty. */
export function centreOf(corners: readonly Vec3[]): Vec3 | undefined {
  if (corners.length === 0) return undefined;

  const mid = (axis: 0 | 1 | 2): number => {
    const values = corners.map((corner) => corner[axis]);

    return (Math.min(...values) + Math.max(...values)) / 2;
  };

  return [mid(0), mid(1), mid(2)];
}

/** `facing` framed to fit `corners` on `canvas` with `target` pinned to their box's midpoint. */
export function framedAbout(facing: Camera, corners: readonly Vec3[], canvas: Canvas): Camera {
  const target = centreOf(corners);

  if (target === undefined) return facing;

  const { distance } = framed(facing, boxOf(corners), canvas);

  return { ...facing, target, distance };
}

/** Reads the scene once and answers how a camera frames it on a canvas at the turn it has: the
 * camera itself where nothing stands. */
export function framingOf(
  engine: Pick<Engine, "elements" | "read">,
): (camera: Camera, canvas: Canvas) => Camera {
  const corners = sceneCorners(engine);

  return (camera, canvas) => (corners === undefined ? camera : framed(camera, corners, canvas));
}

/** Frames the plant's buildings while editing, falling back to the full scene. */
export function plantFrame(
  engine: Pick<Engine, "elements" | "read">,
  camera: Camera,
  canvas: Canvas,
): Camera {
  const corners = houseOf(engine);

  return corners.length === 0
    ? framingOf(engine)(camera, canvas)
    : framed(camera, boxOf(corners), canvas);
}

/** Whether a kept 3D view opens with the middle of the plant outside the working area. */
export function missesPlant(
  engine: Pick<Engine, "elements" | "read">,
  camera: Camera,
  canvas: Canvas,
): boolean {
  const centre = centreOf(houseOf(engine));

  if (centre === undefined) return false;

  const { width, height, zones = NO_ZONES } = canvas;
  const pixel = pixelOf(camera, canvas, centre);

  if (pixel === undefined) return true;

  const [x, y] = pixel;

  return x < zones.left || x > width - zones.right || y < zones.top || y > height - zones.bottom;
}

/** What a canvas holds that framing reads. */
export interface Shown {
  readonly size: Canvas;
  readonly look: Look;
  readonly orbit: Camera;
  readonly plan: Camera;
  readonly roof?: unknown;
  /** The cameras still where framing put them. */
  readonly framed?: readonly Look[];
}

/** `held` with the camera it shows framing the scene as it stands now, where that camera is still
 * where framing put it (ADR 32): what was added since shows too. */
export function refitted<Held extends Shown>(
  held: Held,
  engine: Pick<Engine, "elements" | "read">,
  editor: boolean,
): Held {
  if (held.roof !== undefined || held.framed?.includes(held.look) !== true) return held;

  const camera = held.look === "plan" ? held.plan : held.orbit;

  const framedCamera =
    editor && held.look === "3d"
      ? plantFrame(engine, camera, held.size)
      : framingOf(engine)(camera, held.size);

  return held.look === "3d" ? { ...held, orbit: framedCamera } : { ...held, plan: framedCamera };
}
