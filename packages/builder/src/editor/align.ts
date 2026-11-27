// "Ansicht ausrichten" (ADR 32 *Turning the Plan camera*): the edge a right click in the Plan
// camera is on, found among the engine's snap candidates, and the turn that lays it level.
import type { Engine, Flat } from "@sunreye/scene";
import { onGround, type Ray } from "./camera.ts";

/** How near the pointer an edge counts as the one it is on, in pixels. */
export const REACH_PX = 12;

/** An edge's two ends, x and z. */
export type Ends = readonly [Flat, Flat];

/** The ends of the edge nearest where `ray` meets the ground, within `radius` metres of it. */
export function edgeNear(
  engine: Pick<Engine, "nearby">,
  ray: Ray,
  radius: number,
): Ends | undefined {
  const place = onGround(ray);

  if (place === undefined) return undefined;

  const near = engine.nearby({ place, radius });

  return "refused" in near ? undefined : near.edges[0]?.ends;
}

/** The Plan camera's turn nearest `azimuth` that shows `ends` level: of the two, 180° apart. */
export function levelled(azimuth: number, [[x0, z0], [x1, z1]]: Ends): number {
  // The camera's right runs along (cos a, -sin a) in x and z.
  const along = (Math.atan2(z0 - z1, x1 - x0) * 180) / Math.PI;
  const turn = ((((along - azimuth + 90) % 180) + 180) % 180) - 90;

  return (((azimuth + turn) % 360) + 360) % 360;
}
