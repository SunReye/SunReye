// Where a drawing tool's pointer is (ADR 31 *Drawing*, *Snapping*): on the ground, or on a roof
// face of the part picked, snapped to the candidates the engine finds there. The eave of a face
// is its base edge as the engine reads it: a part's own outline is not offered on its face.
import type { Derived, Flat, Id, Standing } from "@sunreye/scene";
import { onGround, pixelOf, type Ray, type Vec3 } from "./camera.ts";
import { onLevel } from "./rays.ts";
import { snapped, type Segment, type Snapped } from "./snap.ts";
import type { Desk, Shown } from "./mode.ts";

/** What a chain drawn point by point waits for, as Line's and Fence's: its first point, or the
 * next one where it has begun. */
export const chainWaits = (begun: boolean): Shown => ({ waits: begun ? "onward" : "point" });

/** What a chain is drawn on: what its part will stand on, how high, and its eave. */
export interface Level {
  readonly standing: Standing;
  readonly height: number;
  readonly eave?: Segment;
}

/** Pixels around the pointer within which a candidate snaps. */
const REACH = 16;

/** How many times as far an edge still sets a direction, parallel or square to it. */
const ALIGNING = 6;

export const GROUND: Level = { standing: "ground", height: 0 };

/** What the engine reads of element `id`; nothing where it refuses. */
function valueOf({ reads }: Desk, id: Id): Derived | undefined {
  const read = reads.read([id]);

  return "refused" in read ? undefined : read.derived.get(id);
}

function placeOf(desk: Desk, id: Id): Flat | undefined {
  const point = valueOf(desk, id);

  return point?.kind === "point" ? [point.x, point.z] : undefined;
}

/** The eave of face `face`: its base edge's two ends; none for a face without one. An edge reads
 * the points it runs between, not their places. */
function eaveOf(face: Id, desk: Desk): Segment | undefined {
  const value = valueOf(desk, face);
  const base = value?.kind === "face" ? value.baseEdge : undefined;
  const line = base === undefined ? undefined : valueOf(desk, base);

  if (line?.kind !== "edge") return undefined;

  const [from, to] = [placeOf(desk, line.from), placeOf(desk, line.to)];

  return from && to && [from, to];
}

/** The level a chain started along `ray` is drawn on: a roof face of the part selected, where
 * the ray strikes one first, else the ground. */
export function levelOf(ray: Ray, desk: Desk): Level {
  const hit = desk.reads.pick(ray);

  if (hit === null || "refused" in hit || hit.kind !== "face") return GROUND;

  if (!desk.selection.includes(hit.part) && !desk.selection.includes(hit.building)) return GROUND;

  const eave = eaveOf(hit.id, desk);

  return { standing: { face: hit.id }, height: hit.at[1], ...(eave && { eave }) };
}

/** Where `ray` is on `level`: on its face where it strikes it, else at its height. */
function placeOn(ray: Ray, level: Level, { reads }: Desk): Flat | undefined {
  const { standing } = level;

  if (standing === "ground") return onGround(ray);

  const hit = reads.pick(ray);
  const face = "face" in standing ? standing.face : undefined;

  if (hit !== null && !("refused" in hit) && hit.id === face) return [hit.at[0], hit.at[2]];

  return onLevel(ray, level.height);
}

/** Metres on `level` around `place` that `REACH` pixels span, the shorter way seen. */
function radiusAt([x, z]: Flat, { height }: Level, { camera, canvas }: Desk): number {
  const seen = (point: Vec3) => pixelOf(camera, canvas, point);

  const [at, east, south] = [
    seen([x, height, z]),
    seen([x + 1, height, z]),
    seen([x, height, z + 1]),
  ];

  if (at === undefined || east === undefined || south === undefined) return 0;

  const across = (to: readonly [number, number]) => Math.hypot(to[0] - at[0], to[1] - at[1]);

  return REACH / Math.max(Math.min(across(east), across(south)), Number.EPSILON);
}

/** `place` on `level`, snapped unless `off`, from the chain's last point `from`; the edges `skip`
 * names are no candidates (a dragged point's own: the engine leaves out only what is moved). */
export function snappedAt(
  place: Flat,
  level: Level,
  desk: Desk,
  {
    from,
    off,
    skip = [],
  }: { readonly from?: Flat; readonly off: boolean; readonly skip?: readonly Id[] },
): Snapped {
  const radius = radiusAt(place, level, desk);

  const nearby = off
    ? { points: [], edges: [] }
    : desk.reads.nearby({ place, level: level.standing, radius: radius * ALIGNING });

  if ("refused" in nearby) return { place };

  return snapped({
    place,
    nearby: { ...nearby, edges: nearby.edges.filter(({ id }) => !skip.includes(id)) },
    radius,
    off,
    ...(from && { from }),
    ...(level.eave && { eave: level.eave }),
  });
}

/** Where `ray` points on `level`, snapped unless `off`, from the chain's last point `from`. */
export function penned(
  ray: Ray,
  level: Level,
  desk: Desk,
  snapping: { readonly from?: Flat; readonly off: boolean },
): Snapped | undefined {
  const place = placeOn(ray, level, desk);

  return place && snappedAt(place, level, desk, snapping);
}
