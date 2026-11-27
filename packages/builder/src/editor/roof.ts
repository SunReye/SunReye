// The roof view's camera (ADR 32 *Roof view*): orthographic, facing a roof face down its normal,
// its eave level at the bottom, the face filling the canvas between its zones with a 24 px
// margin, the view never under 4 m across. Worked out from the face's mesh as the engine reads it;
// nothing is kept.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a mesh's corners are a typed array. */
import { FOV, frameOf, type Camera, type Canvas, type Vec3 } from "./camera.ts";

/** Pixels between the face and the zones round it. */
const MARGIN = 24;

/** The narrowest the view comes, in metres across. */
const NARROWEST = 4;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const degrees = (radians: number): number => (radians * 180) / Math.PI;

/** The mesh's corners. */
function cornersOf(positions: ArrayLike<number>): Vec3[] {
  const corners: Vec3[] = [];

  for (let i = 0; i + 2 < positions.length; i += 3)
    corners.push([positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0]);

  return corners;
}

/** The corner `index` names; the origin for none. */
const cornerAt = (corners: readonly Vec3[], index: number | undefined): Vec3 =>
  corners[index ?? 0] ?? [0, 0, 0];

/** The face's normal, out of its top: its largest triangle's. None for a face with no area. */
function normalOf(corners: readonly Vec3[], indices: ArrayLike<number>): Vec3 | undefined {
  let best: Vec3 = [0, 0, 0];

  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = cornerAt(corners, indices[i]);
    const b = cornerAt(corners, indices[i + 1]);
    const normal = cross(sub(b, a), sub(cornerAt(corners, indices[i + 2]), a));

    if (Math.hypot(...normal) > Math.hypot(...best)) best = normal;
  }

  const size = Math.hypot(...best);

  if (size === 0) return undefined;

  const out = best[1] < 0 ? -size : size;

  return [best[0] / out, best[1] / out, best[2] / out];
}

/** The camera square on a face of `positions` and `indices`, its eave down; a level face keeps
 * north up. None for a mesh with no area. */
export function roofCamera(
  positions: ArrayLike<number>,
  indices: ArrayLike<number>,
  canvas: Canvas,
): Camera | undefined {
  const corners = cornersOf(positions);
  const normal = normalOf(corners, indices);

  if (normal === undefined) return undefined;

  const level = Math.hypot(normal[0], normal[2]) < 1e-9;

  const facing: Camera = {
    target: [0, 0, 0],
    azimuth: level ? 0 : (degrees(Math.atan2(normal[0], normal[2])) + 360) % 360,
    elevation: degrees(Math.asin(Math.min(1, normal[1]))),
    distance: 1,
    orthographic: true,
  };

  return framed(facing, corners, canvas);
}

/** `facing` moved and zoomed so `corners` fill `canvas` between its zones. */
function framed(facing: Camera, corners: readonly Vec3[], canvas: Canvas): Camera {
  const { right, up, ahead } = frameOf(facing);
  const across = corners.map((corner) => dot(corner, right));
  const upward = corners.map((corner) => dot(corner, up));
  const [left, wide] = [Math.min(...across), Math.max(...across) - Math.min(...across)];
  const [low, high] = [Math.min(...upward), Math.max(...upward) - Math.min(...upward)];
  const { width, height, zones = { top: 0, right: 0, bottom: 0, left: 0 } } = canvas;
  const room = [width - zones.left - zones.right, height - zones.top - zones.bottom] as const;

  // Pixels a metre.
  const scale = Math.min(
    (room[0] - 2 * MARGIN) / Math.max(wide, 1e-9),
    (room[1] - 2 * MARGIN) / Math.max(high, 1e-9),
    width / NARROWEST,
  );

  // The face's middle shows at the middle of the room between the zones.
  const shift = [
    (zones.left + room[0] / 2 - width / 2) / scale,
    (zones.top + room[1] / 2 - height / 2) / scale,
  ] as const;

  const u = left + wide / 2 - shift[0];
  const v = low + high / 2 + shift[1];
  const depth = dot(corners[0] ?? [0, 0, 0], ahead);
  const at = (axis: 0 | 1 | 2): number => right[axis] * u + up[axis] * v + ahead[axis] * depth;

  return {
    ...facing,
    target: [at(0), at(1), at(2)],
    distance: height / (scale * 2 * Math.tan((FOV / 2) * (Math.PI / 180))),
  };
}
