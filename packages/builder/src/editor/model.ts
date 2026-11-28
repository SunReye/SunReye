// The model the editor draws (#930, ADR 35 Look): the engine's meshes in matte clay, walls
// off-white and roof faces a cooler grey, each under its element's id and replaced when an answer
// names it; the trim along the roof faces, drawn only; a refusal's meshes in red and, in the roof
// view, all but its face at half opacity. It holds what the engine answered and nothing it could
// be asked for.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these, and an answer's meshes are typed arrays. */
import type { Answer, Id, Mesh as Answered } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  type InstancedMesh,
  Mesh,
  MeshStandardMaterial,
} from "three";
import type { Point } from "../scene/geometry.ts";
import { clay, roofing } from "../scene/materials.ts";
import { outlineOf, surfaceOf, trimmed, type Surface } from "./solids.ts";

const NONE: readonly never[] = [];

/** The red a refusal's meshes are drawn in. */
const RED = 0xef4444;

/** The clay a surface is drawn in. The crate promises no winding, so both sides are drawn with
 * the normal of the side seen, and a wall lies a hair back in depth: its top edge is laid in its
 * roof's plane, and would show through it as a line. */
function finished(
  make: () => MeshStandardMaterial,
  { wall, faded }: { wall: boolean; faded: boolean },
): MeshStandardMaterial {
  const material = make();

  material.flatShading = true;
  material.side = DoubleSide;

  if (wall) {
    material.polygonOffset = true;
    material.polygonOffsetFactor = 1;
    material.polygonOffsetUnits = 4;
  }

  if (faded) {
    material.transparent = true;
    material.opacity = 0.5;
    material.depthWrite = false;
  }

  return material;
}

export class Model {
  /** What the studio's sun shades and its occlusion darkens: the meshes and nothing else. */
  readonly group = new Group();
  /** The engine's meshes by element id. */
  readonly solids = new Map<Id, Mesh>();

  readonly #finishes = {
    wall: finished(clay, { wall: true, faded: false }),
    roof: finished(roofing, { wall: false, faded: false }),
    wallFaded: finished(clay, { wall: true, faded: true }),
    roofFaded: finished(roofing, { wall: false, faded: true }),
    red: finished(() => new MeshStandardMaterial({ color: RED, roughness: 0.92 }), {
      wall: false,
      faded: false,
    }),
  };

  readonly #surfaces = new Map<Id, Surface>();
  /** Each roof face's corners, where its trim lies. */
  readonly #outlines = new Map<Id, readonly Point[]>();
  #trim: InstancedMesh[] = [];
  #red: readonly Id[] = NONE;
  /** The roof view's face; none outside it. */
  #face: Id | undefined;

  /** Draws what an engine call changed: each changed mesh in place of the one of its id, and none
   * for an element that went or whose mesh is empty. True when the model is not as it was. */
  show({ changed, deleted }: Answer): boolean {
    let moved = false;

    for (const id of deleted) moved = this.#drop(id) || moved;

    for (const [id, mesh] of changed.meshes) {
      this.#drop(id);
      moved = true;

      if (mesh.indices.length > 0) this.#add(id, mesh);
    }

    if (moved) this.#retrim();

    return moved;
  }

  /** A refusal's meshes red, and in the roof view every mesh but its face's at half opacity.
   * True when anything is drawn another way. */
  paint(red: readonly Id[], face?: Id): boolean {
    if (red === this.#red && face === this.#face) return false;

    this.#red = red;
    this.#face = face;

    for (const [id, solid] of this.solids) solid.material = this.#materialOf(id);

    return true;
  }

  dispose(): void {
    for (const id of this.solids.keys()) this.#drop(id);

    this.#shed();

    for (const finish of Object.values(this.#finishes)) finish.dispose();
  }

  #add(id: Id, mesh: Answered): void {
    const surface = surfaceOf(mesh);

    const geometry = new BufferGeometry()
      .setAttribute("position", new BufferAttribute(mesh.positions, 3))
      .setIndex(new BufferAttribute(mesh.indices, 1));

    // The sun's shadow is biased along the normal, which a mesh of the engine's does not carry.
    geometry.computeVertexNormals();

    const solid = new Mesh(geometry);

    this.#surfaces.set(id, surface);
    solid.castShadow = solid.receiveShadow = true;
    this.solids.set(id, solid);
    solid.material = this.#materialOf(id);
    this.group.add(solid);

    if (surface === "roof") this.#outlines.set(id, outlineOf(mesh));
  }

  /** Whether there was a mesh of `id` to drop. */
  #drop(id: Id): boolean {
    const solid = this.solids.get(id);

    if (solid === undefined) return false;

    this.group.remove(solid);
    solid.geometry.dispose();
    this.solids.delete(id);
    this.#surfaces.delete(id);
    this.#outlines.delete(id);

    return true;
  }

  #materialOf(id: Id): MeshStandardMaterial {
    if (this.#red.includes(id)) return this.#finishes.red;

    const roof = this.#surfaces.get(id) === "roof";
    const faded = this.#face !== undefined && id !== this.#face;

    if (faded) return roof ? this.#finishes.roofFaded : this.#finishes.wallFaded;

    return roof ? this.#finishes.roof : this.#finishes.wall;
  }

  #retrim(): void {
    this.#shed();
    this.#trim = trimmed([...this.#outlines.values()]);

    if (this.#trim.length > 0) this.group.add(...this.#trim);
  }

  #shed(): void {
    for (const run of this.#trim) {
      this.group.remove(run);
      run.geometry.dispose();
      run.dispose();

      if (run.material instanceof MeshStandardMaterial) run.material.dispose();
    }

    this.#trim = [];
  }
}
