// The night light (#946, ADR 35 *Night*): the panes the engine names lit glow in their glass's own
// colour as the lamps come on across dusk, and the light they spill is one decal for all of them,
// on the floor or the roof under each. No light source is added and nothing animates: the lamps
// are the studio's light for its instant, set once per change.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js casts rays at the solids, and an answer's meshes are typed arrays. */
import type { Id, Mesh as Answered } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Raycaster,
  Vector3,
  type MeshPhysicalMaterial,
} from "three";
import { litGlass, spilt } from "../scene/materials.ts";
import { WIDER } from "../scene/spill-pixels.ts";

/** How strongly a lit pane glows at night. */
const GLOW = 2.4;

/** How far out from its pane the spill reaches, from where to where, in metres: from the wall,
 * where its light meets it, the pane lying a hair out of the wall. Past the pane's sides it reaches
 * `WIDER` of its width. */
const OUT = [0, 1.1] as const;

/** How far over what it lies on the spill is laid, and over the floor where it lies on nothing. */
const OVER = 0.02;

const DOWN = new Vector3(0, -1, 0);

/** A lit pane's lower edge, from its one end to the other, and the way out of its wall. */
interface Pane {
  readonly from: Vector3;
  readonly to: Vector3;
  readonly out: Vector3;
}

/** The corners of `positions` that the `count` indices from `start` name. */
function cornersOf(mesh: Answered, start: number, count: number): Vector3[] {
  const at = mesh.indices.subarray(start, start + count);

  return [...new Set(at)].map(
    (index) =>
      new Vector3(
        mesh.positions[index * 3],
        mesh.positions[index * 3 + 1],
        mesh.positions[index * 3 + 2],
      ),
  );
}

/** The lit pane whose corners are `corners`, in an item drawn as `mesh`: its frame, sill or canopy
 * stands out of the wall farther than the pane lies in front of it, which tells out from in. */
function paneOf(mesh: Answered, corners: readonly Vector3[]): Pane | undefined {
  const [from, to] = corners.toSorted((a, b) => a.y - b.y);

  if (from === undefined || to === undefined) return undefined;

  const out = new Vector3().subVectors(to, from).cross(DOWN).normalize();
  let [front, back] = [0, 0];

  for (let index = 0; index < mesh.positions.length; index += 3) {
    const along = out.dot(
      new Vector3(mesh.positions[index], mesh.positions[index + 1], mesh.positions[index + 2]).sub(
        from,
      ),
    );

    [front, back] = [Math.max(front, along), Math.min(back, along)];
  }

  return { from, to, out: front >= -back ? out : out.negate() };
}

export class Glow {
  /** A lit pane's material: dark glass by day. */
  readonly pane: MeshPhysicalMaterial = litGlass();
  /** The light every lit pane spills: one mesh, one draw. */
  readonly spill = new Mesh(new BufferGeometry(), spilt());
  readonly #panes = new Map<Id, readonly Pane[]>();
  readonly #rays = new Raycaster();
  #lamps = 0;

  constructor() {
    this.spill.visible = false;
    this.spill.castShadow = this.spill.receiveShadow = false;
    // After the floor, which is see-through to fade: by distance alone it may come last and cover it.
    this.spill.renderOrder = 1;
  }

  /** Whether the lamps are on at all. */
  get on(): boolean {
    return this.#lamps > 0;
  }

  /** The lit panes of the item `id`, drawn as `mesh`. */
  learn(id: Id, mesh: Answered): void {
    const panes: Pane[] = [];
    let start = 0;

    for (const { finish, count } of mesh.finishes ?? []) {
      const pane = finish === "lit" ? paneOf(mesh, cornersOf(mesh, start, count)) : undefined;

      if (pane !== undefined) panes.push(pane);

      start += count;
    }

    if (panes.length > 0) this.#panes.set(id, panes);
    else this.#panes.delete(id);
  }

  forget(id: Id): void {
    this.#panes.delete(id);
  }

  /** Lays the spill under every lit pane, on what of `under` lies below it, else on the floor. */
  lay(under: readonly Mesh[]): void {
    const corners: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (const { from, to, out } of [...this.#panes.values()].flat()) {
      const wider = new Vector3().subVectors(to, from).multiplyScalar(WIDER);
      const ends = [from.clone().sub(wider), to.clone().add(wider)];
      const first = corners.length / 3;

      for (const [v, away] of OUT.entries()) {
        for (const [u, end] of ends.entries()) {
          const at = end.clone().addScaledVector(out, away);

          corners.push(at.x, this.#below(at, from.y, under), at.z);
          uvs.push(u, v);
        }
      }

      indices.push(first, first + 1, first + 3, first, first + 3, first + 2);
    }

    const geometry = new BufferGeometry()
      .setAttribute("position", new BufferAttribute(new Float32Array(corners), 3))
      .setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2))
      .setIndex(indices);

    this.spill.geometry.dispose();
    this.spill.geometry = geometry;
  }

  /** How far the lamps are on, 0 by day to 1 at night; answers whether anything glows another
   * way. */
  light(lamps: number): boolean {
    if (lamps === this.#lamps) return false;

    this.#lamps = lamps;
    this.pane.emissiveIntensity = lamps * GLOW;
    this.spill.material.opacity = lamps;
    this.spill.visible = lamps > 0;

    return true;
  }

  dispose(): void {
    this.pane.dispose();
    this.spill.geometry.dispose();
    this.spill.material.dispose();
  }

  /** The height the spill lies at under `at`, looking down from `top`: over the first of `under`
   * it meets, else over the floor. */
  #below(at: Vector3, top: number, under: readonly Mesh[]): number {
    this.#rays.set(new Vector3(at.x, top, at.z), DOWN);

    const [hit] = this.#rays.intersectObjects([...under], false);

    return (hit?.point.y ?? 0) + OVER;
  }
}
