// The roof view's camera (ADR 32 *Roof view*): orthographic, facing a roof face down its normal,
// its eave level at the bottom, the face filling the canvas between its zones with a 24 px
// margin, the view never under 4 m across. Worked out from the face's mesh as the engine reads it;
// nothing is kept. And the face a click opens it on: a face's, or what lies or stands on it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a mesh's corners are a typed array. */
import type { Engine, Id } from "@sunreye/scene";
import type { Camera, Canvas, Vec3 } from "./camera.ts";
import { framed } from "./framing.ts";
import { isRoofItem } from "./roof-kinds.ts";

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const degrees = (radians: number): number => (radians * 180) / Math.PI;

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

/** The roof face `id` lies on: a face itself, a roof item's, a module's or a field's face; none
 * for anything else, a field whose face is gone, or one on a railing: it has no roof view. */
export function faceUnder(engine: Pick<Engine, "read">, id: Id): Id | undefined {
  const value = (of: Id) => {
    const reading = engine.read([of]);

    return "refused" in reading ? undefined : reading.derived.get(of);
  };

  const struck = value(id);

  if (struck?.kind === "face") return id;

  // A racked module's field is its rack field, a roof item.
  const field = struck?.kind === "module" ? value(struck.field) : struck;

  if (isRoofItem(field)) return field.face;

  return field?.kind === "moduleField" && field.carrier.kind === "roofFace"
    ? field.carrier.face
    : undefined;
}
