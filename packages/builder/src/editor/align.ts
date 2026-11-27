// "Ansicht ausrichten" (ADR 32 *Turning the Plan camera*): the edge a right click in the Plan
// camera is on, found among the engine's snap candidates, else the wall-line edge the roof face
// it strikes rises from, and the turn that lays it level.
import type { Derived, Engine, Flat, Id } from "@sunreye/scene";
import { onGround, type Ray } from "./camera.ts";

/** How near the pointer an edge counts as the one it is on, in pixels. */
export const REACH_PX = 12;

/** An edge's two ends, x and z. */
export type Ends = readonly [Flat, Flat];

/** What finding an edge asks of the engine. */
export type Edges = Pick<Engine, "nearby" | "pick" | "read">;

/** The ends of the edge nearest where `ray` meets the ground, within `radius` metres of it;
 * else of the edge the roof face `ray` strikes rises from, as the roof hides the wall below. */
export function edgeNear(engine: Edges, ray: Ray, radius: number): Ends | undefined {
  const place = onGround(ray);
  const near = place === undefined ? undefined : engine.nearby({ place, radius });
  const ends = near === undefined || "refused" in near ? undefined : near.edges[0]?.ends;

  return ends ?? baseOf(engine, ray);
}

/** The ends of the wall-line edge the roof face `ray` strikes rises from. */
function baseOf(engine: Edges, ray: Ray): Ends | undefined {
  const base = baseEdgeOf(engine, ray);
  const edge = base === undefined ? undefined : derived(engine, base);

  if (edge?.kind !== "edge") return undefined;

  return endsOf(derived(engine, edge.from), derived(engine, edge.to));
}

/** The wall-line edge the roof face `ray` strikes rises from. */
function baseEdgeOf(engine: Edges, ray: Ray): Id | undefined {
  const hit = engine.pick(ray);
  const face = hit === null || "refused" in hit || hit.kind !== "face" ? undefined : hit.id;
  const read = face === undefined ? undefined : derived(engine, face);

  return read?.kind === "face" ? read.baseEdge : undefined;
}

/** Two points' plan positions, as an edge's ends. */
const endsOf = (from: Derived | undefined, to: Derived | undefined): Ends | undefined =>
  from?.kind === "point" && to?.kind === "point"
    ? [
        [from.x, from.z],
        [to.x, to.z],
      ]
    : undefined;

/** What the engine reads for `id`. */
function derived(engine: Edges, id: Id): Derived | undefined {
  const reading = engine.read([id]);

  return "refused" in reading ? undefined : reading.derived.get(id);
}

/** The Plan camera's turn nearest `azimuth` that shows `ends` level: of the two, 180° apart. */
export function levelled(azimuth: number, [[x0, z0], [x1, z1]]: Ends): number {
  // The camera's right runs along (cos a, -sin a) in x and z.
  const along = (Math.atan2(z0 - z1, x1 - x0) * 180) / Math.PI;
  const turn = ((((along - azimuth + 90) % 180) + 180) % 180) - 90;

  return (((azimuth + turn) % 360) + 360) % 360;
}
