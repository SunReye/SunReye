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

/** How strongly a lit pane glows at night. */
const GLOW = 2.4;

/** In metres and metres per metre of sill height (ADR 35 *Night*): light leaves through the
 * opening and falls at an angle, so its patch begins `start` out from the wall and `slope`
 * further per metre of sill, is `reach` deep and `past` wider than the opening on each side,
 * deeper by `stretch` and wider by `spread` per metre, and fainter until none lands from
 * `ceiling` up. */
const SPILL = {
  start: 0.15,
  slope: 0.6,
  reach: 2.2,
  stretch: 1,
  past: 0.5,
  spread: 0.5,
  ceiling: 3,
  probe: 0.05,
  lift: 0.04,
} as const;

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

  /** Lays the spill under every lit pane, projected by its sill height onto what lies below it. */
  lay(under: readonly Mesh[]): void {
    const corners: number[] = [];
    const uvs: number[] = [];
    const colours: number[] = [];
    const indices: number[] = [];

    for (const pane of [...this.#panes.values()].flat())
      this.#cast(pane, under, { corners, uvs, colours, indices });

    const geometry = new BufferGeometry()
      .setAttribute("position", new BufferAttribute(new Float32Array(corners), 3))
      .setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2))
      .setAttribute("color", new BufferAttribute(new Float32Array(colours), 3))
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

  /** Projects one pane's spill patch by its sill height over the surface beneath it. */
  #cast(
    { from, to, out }: Pane,
    under: readonly Mesh[],
    into: { corners: number[]; uvs: number[]; colours: number[]; indices: number[] },
  ): void {
    const span = new Vector3(to.x - from.x, 0, to.z - from.z);
    const width = span.length();

    if (width <= 0) return;

    const mid = from.clone().add(to).multiplyScalar(0.5).addScaledVector(out, SPILL.probe);
    const landing = this.#hit(mid, from.y, under);
    const floor = landing === undefined ? 0 : landing.y;
    const sill = Math.max(0, from.y - floor);
    const strength = 1 - sill / SPILL.ceiling;

    if (strength <= 0) return;

    const near = SPILL.start + sill * SPILL.slope;
    const far = near + SPILL.reach + sill * SPILL.stretch;
    const past = SPILL.past + sill * SPILL.spread;
    const across = span.divideScalar(width);

    const ends = [
      from.clone().addScaledVector(across, -past),
      to.clone().addScaledVector(across, past),
    ] as const;

    const [reached, targets] =
      landing === undefined
        ? [far, under]
        : [this.#reachOn(ends, out, near, far, from.y, landing.mesh), [landing.mesh]];

    if (reached <= near) return;

    this.#quad({ ends, out, near, far: reached, top: from.y, floor, strength }, targets, into);
  }

  /** Appends one spill quad over `targets` with vertex strength `strength`. */
  #quad(
    patch: {
      readonly ends: readonly [Vector3, Vector3];
      readonly out: Vector3;
      readonly near: number;
      readonly far: number;
      readonly top: number;
      readonly floor: number;
      readonly strength: number;
    },
    targets: readonly Mesh[],
    into: { corners: number[]; uvs: number[]; colours: number[]; indices: number[] },
  ): void {
    const first = into.corners.length / 3;

    for (const [v, away] of [patch.near, patch.far].entries()) {
      for (const [u, end] of patch.ends.entries()) {
        const at = end.clone().addScaledVector(patch.out, away);
        const y = (this.#hit(at, patch.top, targets)?.y ?? patch.floor) + SPILL.lift;

        into.corners.push(at.x, y, at.z);
        into.uvs.push(u, v);
        into.colours.push(patch.strength, patch.strength, patch.strength);
      }
    }

    into.indices.push(first, first + 1, first + 3, first, first + 3, first + 2);
  }

  /** Furthest distance in `[near, far]` along `out` where both `ends` still land on `roof`. */
  #reachOn(
    ends: readonly [Vector3, Vector3],
    out: Vector3,
    near: number,
    far: number,
    top: number,
    roof: Mesh,
  ): number {
    const onRoof = (away: number): boolean =>
      ends.every(
        (end) => this.#hit(end.clone().addScaledVector(out, away), top, [roof]) !== undefined,
      );

    if (!onRoof(near)) return near;

    if (onRoof(far)) return far;

    let [low, high] = [near, far];

    for (let step = 0; step < 8; step++) {
      const mid = (low + high) / 2;

      if (onRoof(mid)) low = mid;
      else high = mid;
    }

    return low;
  }

  /** The first of `under` beneath `at` looking down from `top`, if any. */
  #hit(
    at: Vector3,
    top: number,
    under: readonly Mesh[],
  ): { readonly y: number; readonly mesh: Mesh } | undefined {
    this.#rays.set(new Vector3(at.x, top, at.z), DOWN);

    const [hit] = this.#rays.intersectObjects<Mesh>([...under], false);

    return hit === undefined ? undefined : { y: hit.point.y, mesh: hit.object };
  }
}
