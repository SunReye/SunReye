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
}

/** A half-line in scene coordinates; `direction` has length 1. */
export interface Ray {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

/** The orbit camera's pose. */
export interface Camera {
  /** What it looks at and turns about. */
  readonly target: Vec3;
  /** Degrees round the target seen from above: 0 stands south of it looking north, 90 east. */
  readonly azimuth: number;
  /** Degrees above the ground, 0 to 90. */
  readonly elevation: number;
  /** Metres from the target. */
  readonly distance: number;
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

/** The frame of `camera`. Worked out from its angles, so looking straight down has an up too. */
export function frameOf({ target, azimuth, elevation, distance }: Camera): Frame {
  const [sinA, cosA] = [Math.sin(radians(azimuth)), Math.cos(radians(azimuth))];
  const [sinE, cosE] = [Math.sin(radians(elevation)), Math.cos(radians(elevation))];
  const ahead: Vec3 = [-sinA * cosE, -sinE, -cosA * cosE];

  return {
    eye: add(target, scaled(ahead, -distance)),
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

  const through = add(
    ahead,
    add(
      scaled(right, ((2 * x) / canvas.width - 1) * halfWidth),
      scaled(up, (1 - (2 * y) / canvas.height) * halfHeight),
    ),
  );

  return { origin: eye, direction: scaled(through, 1 / Math.hypot(...through)) };
}

/** Where `camera` shows `point` on its `canvas`; none for a point not ahead of it. */
export function pixelOf(camera: Camera, canvas: Canvas, point: Vec3): Pixel | undefined {
  const { eye, right, up, ahead } = frameOf(camera);
  const from = add(point, scaled(eye, -1));
  const depth = dot(from, ahead);

  if (depth <= 0) return undefined;

  const [halfHeight, halfWidth] = halves(canvas);

  return [
    ((dot(from, right) / (depth * halfWidth) + 1) / 2) * canvas.width,
    ((1 - dot(from, up) / (depth * halfHeight)) / 2) * canvas.height,
  ];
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
