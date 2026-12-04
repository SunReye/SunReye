// The editor's 3D camera as the controller holds it (ADR 32): an orbit about a target, and the
// one projection the controller judges screen distances with, the canvas makes its rays with and
// the renderer draws with. Scene coordinates: metres, +x east, -z north, +y up. Loads no three.js.

export type Vec3 = readonly [number, number, number];

/** A place on a canvas in CSS pixels from its top left corner. */
export type Pixel = readonly [number, number];

/** A canvas's size in CSS pixels. */
export interface Canvas {
  readonly width: number;
  readonly height: number;
  /** The fixed zones along its sides (ADR 35 *Zones*), in pixels: none where it names none. */
  readonly zones?: Zones;
}

/** How far a canvas's fixed zones reach in from each side, in pixels. */
export interface Zones {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** A half-line in scene coordinates; `direction` has length 1. */
export interface Ray {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

export type { Corners } from "../scene/aerial.ts";

/** A camera's pose: an orbit about its target, the 3D camera's seen in perspective, the Plan
 * camera's and the roof view's orthographic (ADR 32). */
export interface Camera {
  /** What it looks at and turns about. */
  readonly target: Vec3;
  /** Degrees round the target seen from above: 0 stands south of it looking north, 90 east. */
  readonly azimuth: number;
  /** Degrees above the ground, 0 to 90. */
  readonly elevation: number;
  /** Metres from the target; orthographic, the view is as high as a perspective one there. */
  readonly distance: number;
  /** Rays run parallel along its view; the eye stands far back, so it sees what is near. */
  readonly orthographic?: boolean;
}

/** The camera's vertical field of view, in degrees. */
export const FOV = 40;

/** Where an editor opens: from the south-east, a cube's diagonal up, 25 m from the origin. */
export const OPENING: Camera = {
  target: [0, 0, 0],
  azimuth: 45,
  elevation: (Math.atan(Math.SQRT1_2) * 180) / Math.PI,
  distance: 25,
};

/** Where the Plan camera opens: straight down on the origin, north up, as wide as the 3D. */
export const PLAN: Camera = {
  target: [0, 0, 0],
  azimuth: 0,
  elevation: 90,
  distance: OPENING.distance,
  orthographic: true,
};

const radians = (degrees: number): number => (degrees * Math.PI) / 180;

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const scaled = (a: Vec3, by: number): Vec3 => [a[0] * by, a[1] * by, a[2] * by];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The camera's frame: where it stands and its unit axes to the right, up and ahead. */
export interface Frame {
  readonly eye: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
  readonly ahead: Vec3;
}

/** How far back an orthographic camera's eye stands from its target, in metres: clear of any
 * house, so a ray from it meets the scene from in front and the ground from above. */
export const BACK = 1000;

/** The frame of `camera`. Worked out from its angles, so looking straight down has an up too. */
export function frameOf({ target, azimuth, elevation, distance, orthographic }: Camera): Frame {
  const [sinA, cosA] = [Math.sin(radians(azimuth)), Math.cos(radians(azimuth))];
  const [sinE, cosE] = [Math.sin(radians(elevation)), Math.cos(radians(elevation))];
  const ahead: Vec3 = [-sinA * cosE, -sinE, -cosA * cosE];

  return {
    eye: add(target, scaled(ahead, orthographic === true ? -BACK : -distance)),
    right: [cosA, 0, -sinA],
    up: [-sinA * sinE, cosE, -cosA * sinE],
    ahead,
  };
}

/** Half the view's height and width at one metre ahead. */
function halves({ width, height }: Canvas): readonly [number, number] {
  const half = Math.tan(radians(FOV / 2));

  return [half, (half * width) / height];
}

/** The ray from `camera` through `pixel` of its `canvas`. */
export function rayThrough(camera: Camera, canvas: Canvas, [x, y]: Pixel): Ray {
  const { eye, right, up, ahead } = frameOf(camera);
  const [halfHeight, halfWidth] = halves(canvas);

  const across = add(
    scaled(right, ((2 * x) / canvas.width - 1) * halfWidth),
    scaled(up, (1 - (2 * y) / canvas.height) * halfHeight),
  );

  if (camera.orthographic === true)
    return { origin: add(eye, scaled(across, camera.distance)), direction: ahead };

  const through = add(ahead, across);

  return { origin: eye, direction: scaled(through, 1 / Math.hypot(...through)) };
}

/** Where `camera` shows `point` on its `canvas`; none for a point not ahead of it. */
export function pixelOf(camera: Camera, canvas: Canvas, point: Vec3): Pixel | undefined {
  const { eye, right, up, ahead } = frameOf(camera);
  const from = add(point, scaled(eye, -1));
  const depth = dot(from, ahead);

  if (depth <= 0) return undefined;

  const [halfHeight, halfWidth] = halves(canvas);
  // Orthographic, every depth is shown at the target's.
  const scale = camera.orthographic === true ? camera.distance : depth;

  return [
    ((dot(from, right) / (scale * halfWidth) + 1) / 2) * canvas.width,
    ((1 - dot(from, up) / (scale * halfHeight)) / 2) * canvas.height,
  ];
}

/** Metres at the target a pixel of `canvas` spans. */
export const metresPerPixel = ({ distance }: Camera, { height }: Canvas): number =>
  (2 * distance * Math.tan(radians(FOV / 2))) / height;

/** `camera` moved across its view so the scene follows a drag of `by` pixels on its `canvas`. */
export function panned(camera: Camera, canvas: Canvas, [dx, dy]: Pixel): Camera {
  const { right, up } = frameOf(camera);
  const metres = metresPerPixel(camera, canvas);

  return {
    ...camera,
    target: add(camera.target, add(scaled(right, -dx * metres), scaled(up, dy * metres))),
  };
}

/** Where `camera` shows the place one metre along `ray`, a ray through the camera. */
export const pixelOfRay = (
  camera: Camera,
  canvas: Canvas,
  { origin, direction }: Ray,
): Pixel | undefined => pixelOf(camera, canvas, add(origin, direction));

/** Where `ray` meets the ground, as x and z; none for one that runs level or away from it. */
export function onGround({ origin, direction }: Ray): readonly [number, number] | undefined {
  if (direction[1] >= 0 || origin[1] <= 0) return undefined;

  const along = -origin[1] / direction[1];

  return [origin[0] + direction[0] * along, origin[2] + direction[2] * along];
}

/** `camera` turned by a drag of `by` pixels on a canvas `height` high: a drag as long as the
 * canvas is high turns it once round, and it never looks from under the ground. */
export function orbited(camera: Camera, [dx, dy]: Pixel, height: number): Camera {
  return {
    ...camera,
    azimuth: (((camera.azimuth - (dx * 360) / height) % 360) + 360) % 360,
    elevation: Math.min(90, Math.max(0, camera.elevation + (dy * 360) / height)),
  };
}

/** How near and how far a camera may zoom, in metres from its target. */
const REACH = [1, 500] as const;

/** The point of `ray` nearest `point`. */
function nearestOn({ origin, direction }: Ray, point: Vec3): Vec3 {
  return add(origin, scaled(direction, dot(add(point, scaled(origin, -1)), direction)));
}

/** `camera` zoomed by `factor`, under 1 nearer, keeping what `ray` points at where it shows: the
 * ground it meets in perspective, else its point level with the target. */
export function zoomed(camera: Camera, ray: Ray, factor: number): Camera {
  const anchor = zoomAnchor(camera, ray);
  const distance = Math.min(REACH[1], Math.max(REACH[0], camera.distance * factor));
  const by = distance / camera.distance;

  return {
    ...camera,
    distance,
    target: add(anchor, scaled(add(camera.target, scaled(anchor, -1)), by)),
  };
}

/** Use the ground locally and ease to the target's depth as the ray skims the horizon. */
function zoomAnchor(camera: Camera, ray: Ray): Vec3 {
  const near = nearestOn(ray, camera.target);
  const ground = camera.orthographic === true ? undefined : groundOf(ray);

  if (ground === undefined) return near;

  const depth = dot(add(ground, scaled(ray.origin, -1)), ray.direction);
  const weight = Math.max(0, Math.min(1, 3 - depth / camera.distance));

  return add(near, scaled(add(ground, scaled(near, -1)), weight));
}

/** Where `ray` meets the ground; none where it does not. */
function groundOf(ray: Ray): Vec3 | undefined {
  const place = onGround(ray);

  return place === undefined ? undefined : [place[0], 0, place[1]];
}

const middleOf = ([a, b]: readonly [Pixel, Pixel]): Pixel => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** How far apart two fingers are; never none, so a ratio of two stays finite. */
const spreadOf = ([a, b]: readonly [Pixel, Pixel]): number =>
  Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));

/** `camera` zoomed by `factor`, under 1 nearer, keeping its orbit `target` fixed. */
export function zoomedIn(camera: Camera, factor: number): Camera {
  return { ...camera, distance: Math.min(REACH[1], Math.max(REACH[0], camera.distance * factor)) };
}

/** `camera` pinched from `from` to `to`, zooming about its fixed `target` without panning. */
export function pinchedIn(
  camera: Camera,
  from: readonly [Pixel, Pixel],
  to: readonly [Pixel, Pixel],
): Camera {
  return zoomedIn(camera, spreadOf(from) / spreadOf(to));
}

/** `camera` after two fingers on its `canvas` moved from `from` to `to`: what was under their
 * middle follows it, and the scene grows as they spread. */
export function pinched(
  camera: Camera,
  canvas: Canvas,
  from: readonly [Pixel, Pixel],
  to: readonly [Pixel, Pixel],
): Camera {
  const [before, after] = [middleOf(from), middleOf(to)];
  const moved = panned(camera, canvas, [after[0] - before[0], after[1] - before[1]]);

  return zoomed(moved, rayThrough(moved, canvas, after), spreadOf(from) / spreadOf(to));
}
