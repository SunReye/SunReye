// The sample of an irradiance map under a ray (ADR 37 *Colour scale*, #1001): what the legend
// reads under the pointer. Straight geometry on the maps' own frames, so the pointer asks the
// engine for nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a map's values are a typed array. */
import type { FaceMap, Maps } from "@sunreye/scene";
import { shareOf, type Scale } from "./scale.ts";

type Vec3 = readonly [number, number, number];

/** The ray's own shape, any length of direction. */
interface Aimed {
  readonly origin: Vec3;
  readonly direction: Vec3;
}

export interface Reading {
  /** The face read. */
  readonly id: number;
  /** kWh/m² a year. */
  readonly value: number;
  /** Its share of the scene's best sample, 0 to 1. */
  readonly share: number;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** How far along `ray`, in its own lengths, it meets `face`'s plane from the front, and the
 * sample's value there; none for a ray at its back, along it, or off its grid or its empty
 * samples. */
function crossing(face: FaceMap, ray: Aimed): { at: number; value: number } | undefined {
  // A roof face's top looks up: across × up points out of it, and a ray meets it from the front
  // while it runs against that.
  const normal = cross(face.across, face.up);
  const facing = dot(ray.direction, normal);

  if (facing >= 0) return undefined;

  const at =
    dot(
      [
        face.origin[0] - ray.origin[0],
        face.origin[1] - ray.origin[1],
        face.origin[2] - ray.origin[2],
      ],
      normal,
    ) / facing;

  if (at < 0) return undefined;

  const from: Vec3 = [
    ray.origin[0] + ray.direction[0] * at - face.origin[0],
    ray.origin[1] + ray.direction[1] * at - face.origin[1],
    ray.origin[2] + ray.direction[2] * at - face.origin[2],
  ];

  const column = Math.floor(dot(from, face.across) / face.spacing);
  const row = Math.floor(dot(from, face.up) / face.spacing);

  if (column < 0 || row < 0 || column >= face.columns || row >= face.rows) return undefined;

  const value = face.values[row * face.columns + column];

  return value === undefined || Number.isNaN(value) ? undefined : { at, value };
}

/** The sample `ray` meets first on any of `maps`' faces, with its share under `scale`. */
export function readingAt(maps: Maps, scale: Scale, ray: Aimed): Reading | undefined {
  let nearest: (Reading & { at: number }) | undefined;

  for (const face of maps.faces) {
    const met = crossing(face, ray);

    if (met !== undefined && (nearest === undefined || met.at < nearest.at))
      nearest = { id: face.id, value: met.value, share: shareOf(met.value, scale), at: met.at };
  }

  return nearest && { id: nearest.id, value: nearest.value, share: nearest.share };
}
