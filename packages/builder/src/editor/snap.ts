// Magnetic snapping (ADR 31 *Snapping*, #908): a place and the engine's candidates in, the
// snapped place and the snap that caught out. To points, edges' middles, edges, the eave, and
// from a chain's last point to the ground angles, the eave's, and parallel and square to the edges
// in reach, within 3°. No length grid. Pure: it keeps nothing.
import type { Flat, Id, Nearby } from "@sunreye/scene";

/** The snap that caught, for the host to word. */
export type SnapName =
  | "point"
  | "midpoint"
  | "edge"
  | "eave"
  | "angle"
  | "parallel"
  | "perpendicular";

/** A line seen from above, its two ends. */
export type Segment = readonly [Flat, Flat];

export interface Snapping {
  /** Where the pointer is, x and z. */
  readonly place: Flat;
  /** The candidates `nearby` answered: those within `radius` snap the place; further ones only
   * the direction, parallel or square to them. */
  readonly nearby: Nearby;
  /** Metres, seen from above. */
  readonly radius: number;
  /** The chain's last point: a line from it snaps its direction. */
  readonly from?: Flat;
  /** The eave of the level drawn on. */
  readonly eave?: Segment;
  /** Alt held: nothing snaps. */
  readonly off?: boolean;
}

export interface Snapped {
  readonly place: Flat;
  readonly name?: SnapName;
  /** The point snapped to: the engine joins a line drawn at its place. */
  readonly point?: Id;
  /** The edge snapped onto, or to the middle of. */
  readonly edge?: Id;
}

/** Degrees within which an angle snaps. */
const WITHIN = 3;

const DEGREE = Math.PI / 180;

/** Degrees from `a` to `b`, the shorter way, within ±180. */
const between = (a: number, b: number): number => ((((b - a) % 360) + 540) % 360) - 180;

/** Degrees anticlockwise from east, seen from above with north up, of the plan direction. */
const angleOf = (x: number, z: number): number => Math.atan2(-z, x) / DEGREE;

const middleOf = ([[ax, az], [bx, bz]]: Segment): Flat => [(ax + bx) / 2, (az + bz) / 2];

/** The place on `segment` nearest `place`. */
function footOn([px, pz]: Flat, [[ax, az], [bx, bz]]: Segment): Flat {
  const [dx, dz] = [bx - ax, bz - az];
  const square = dx * dx + dz * dz;
  const t = square === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / square));

  return [ax + t * dx, az + t * dz];
}

const apart = ([ax, az]: Flat, [bx, bz]: Flat): number => Math.hypot(bx - ax, bz - az);

/** A candidate place on a line or a middle, and how far it is. */
interface Near {
  readonly place: Flat;
  readonly name: SnapName;
  readonly apart: number;
  readonly edge?: Id;
}

/** `at`, named `name`, as far as it is from `place`, on `edge` where it is on one. */
function nearOf(at: Flat, name: SnapName, place: Flat, edge: Id | undefined): Near {
  const near = { place: at, name, apart: apart(place, at) };

  return edge === undefined ? near : { ...near, edge };
}

/** The nearest of `nears` within `radius`. */
function nearestOf(nears: readonly Near[], radius: number): Near | undefined {
  let best: Near | undefined;

  for (const near of nears) if (near.apart <= (best?.apart ?? radius)) best = near;

  return best;
}

/** A line, what it is named and its edge; the eave is named by no id. */
type Line = readonly [Segment, SnapName, Id?];

/** The lines in reach, the eave's among them, each named. */
function linesOf({ nearby, eave }: Snapping): readonly Line[] {
  const lines = nearby.edges.map(({ id, ends }): Line => [ends, "edge", id]);

  return eave === undefined ? lines : [[eave, "eave"], ...lines];
}

/** A middle in reach, else a line in reach. */
function onLine(snapping: Snapping): Near | undefined {
  const { place, radius } = snapping;
  const lines = linesOf(snapping);

  const middles = lines.map(([line, , edge]) => nearOf(middleOf(line), "midpoint", place, edge));
  const feet = lines.map(([line, name, edge]) => nearOf(footOn(place, line), name, place, edge));

  return nearestOf(middles, radius) ?? nearestOf(feet, radius);
}

/** A direction a line may snap to, 1 long, and its name: an axis's is exact. */
type Aim = readonly [direction: Flat, name: SnapName];

const HALF = Math.SQRT1_2;

/** The ground angles: 0°, 45°, 90° and 135°. */
const GROUND: readonly Aim[] = [
  [[1, 0], "angle"],
  [[HALF, -HALF], "angle"],
  [[0, -1], "angle"],
  [[-HALF, -HALF], "angle"],
];

/** The direction of `segment`, 1 long. */
function unitOf([[ax, az], [bx, bz]]: Segment): Flat {
  const length = Math.hypot(bx - ax, bz - az);

  return length === 0 ? [1, 0] : [(bx - ax) / length, (bz - az) / length];
}

/** The directions a line from the last point snaps to. */
function aimsOf({ nearby, eave }: Snapping): readonly Aim[] {
  const edges = nearby.edges.flatMap(({ ends }): Aim[] => {
    const [x, z] = unitOf(ends);

    return [
      [[x, z], "parallel"],
      [[-z, x], "perpendicular"],
    ];
  });

  return [...(eave === undefined ? [] : [[unitOf(eave), "eave"] as const]), ...edges, ...GROUND];
}

/** The place snapped to an angle from `from`, its distance kept along the angle. */
function aimed(snapping: Snapping, from: Flat): Snapped | undefined {
  const [x, z] = [snapping.place[0] - from[0], snapping.place[1] - from[1]];

  if (x === 0 && z === 0) return undefined;

  const angle = angleOf(x, z);
  let best: { readonly off: number; readonly aim: Aim } | undefined;

  for (const aim of aimsOf(snapping)) {
    // A line runs both ways: an aim and its opposite are one.
    const turned = Math.abs(between(angleOf(...aim[0]), angle));
    const off = Math.min(turned, 180 - turned);

    if (off <= (best?.off ?? WITHIN)) best = { off, aim };
  }

  if (best === undefined) return undefined;

  const [[ux, uz], name] = best.aim;
  const along = x * ux + z * uz;

  return { place: [from[0] + ux * along, from[1] + uz * along], name };
}

/** Where `snapping`'s place snaps, and to what: a point, a middle or a line in reach, else an
 * angle from the last point, else nowhere. */
export function snapped(snapping: Snapping): Snapped {
  const { place, nearby, radius, from, off = false } = snapping;

  if (off) return { place };

  const [point] = nearby.points;

  if (point !== undefined && apart(place, [point.x, point.z]) <= radius)
    return { place: [point.x, point.z], name: "point", point: point.id };

  const near = onLine(snapping);

  if (near !== undefined) {
    const { apart: _, ...on } = near;

    return on;
  }

  return (from && aimed(snapping, from)) ?? { place };
}

/** A turn snapped: the angle and the snap that caught. */
export interface Turned {
  readonly angle: number;
  readonly name?: SnapName;
}

/** A turn of `angle` degrees clockwise snapped to a multiple of 45°, or to one that lays the eave
 * heading `eave` degrees from north on a ground axis, within 3° (ADR 31). */
export function turnSnapped(angle: number, eave: number | undefined, off: boolean): Turned {
  if (off) return { angle };

  const ground = Math.round(angle / 45) * 45;
  const square = eave === undefined ? undefined : Math.round((angle + eave) / 90) * 90 - eave;

  const offOf = (to: number | undefined): number =>
    to === undefined ? Infinity : Math.abs(to - angle);

  if (offOf(ground) <= WITHIN && offOf(ground) <= offOf(square))
    return { angle: ground + 0, name: "angle" };

  return square !== undefined && offOf(square) <= WITHIN
    ? { angle: square, name: "eave" }
    : { angle };
}
