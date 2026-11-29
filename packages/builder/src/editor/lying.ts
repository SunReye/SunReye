/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js lays the solids, and an answer's meshes are typed arrays. */
// Ground surfaces in the model (#951, ADR 35 *Look*): flat on the ground, casting no shadow, each
// a step over the surface of the next lower id, so that a later one is drawn over an earlier one.
import type { Finish, Id, Mesh as Answered } from "@sunreye/scene";
import type { Mesh } from "three";
import { ground } from "../scene/materials.ts";

/** The ground surfaces' finishes, in the order of their materials after the other items'. */
export const SURFACES = [
  "lawn",
  "paving",
  "driveway",
  "gravel",
  "path",
] as const satisfies Finish[];

/** What lies flat on the ground, its materials in this order: a car place's footprint last. */
export const FLAT = [...SURFACES, "parking"] as const satisfies Finish[];

/** How far each ground surface lies over the one before it, metres. */
const STEP = 0.004;

/** The ground surfaces' materials, made. */
export const groundMaterials = () => FLAT.map((finish) => ground(finish));

const surfaces = new Set<Finish>(SURFACES);
const flat = new Set<Finish>(FLAT);

export class Lying {
  readonly #ids = new Set<Id>();

  /** Learns whether the solid `id` drew `mesh` is a ground surface: one casts no shadow. */
  learn(id: Id, mesh: Answered, solid: Mesh | undefined): void {
    const runs = mesh.finishes ?? [];

    if (runs.some(({ finish }) => surfaces.has(finish))) this.#ids.add(id);
    else this.#ids.delete(id);

    if (solid !== undefined) solid.castShadow = !runs.some(({ finish }) => flat.has(finish));
  }

  forget(id: Id): void {
    this.#ids.delete(id);
  }

  /** Lays each ground surface of `solids` a step over the one of the next lower id. */
  layer(solids: ReadonlyMap<Id, Mesh>): void {
    const ids = [...this.#ids].toSorted((a, b) => a - b);

    for (const [at, id] of ids.entries()) solids.get(id)?.position.setY(at * STEP);
  }
}
