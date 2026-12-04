// The occlusion bake over a model (ADR 35 Occlusion bake, #1051): what a bake covers, laid out
// alike by the browser that bakes and by every view, and a stored bake drawn by a view over its
// model (2048² buildings map and 512² ground map).
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes, materials and scene. */
import { type DataTexture, InstancedMesh, type Material, Mesh, Raycaster, Vector3 } from "three";
import { aoMapped, aoTexture } from "../scene/ao-map.ts";
import { decoded, fingerprint } from "../scene/bake-file.ts";
import { groundBake } from "../scene/ground-bake.ts";
import { atlas, freed, BAKE_SIDE, GROUND_SIDE, type Meshes } from "../scene/occlusion-bake.ts";
import { openness } from "../scene/openness.ts";
import type { Model } from "./model.ts";
import type { Baking } from "./parking.ts";
import type { Renderer } from "./renderer.ts";

/** What the bake covers: the engine's meshes in the order of their element ids, whatever is
 * hidden or painted, so a view lays the same atlas; the modules and the trim only darken, and flat
 * ground surfaces (car places, paving, lawns) receive occlusion without darkening the ground
 * centimetres beneath them. */
export function covered({ solids, group }: Model): Meshes {
  group.updateMatrixWorld(true);
  const receivers = [...solids].toSorted(([a], [b]) => a - b).map(([, solid]) => solid);

  return {
    receivers,
    occluders: group.children.filter((child) => child instanceof InstancedMesh),
    unoccluding: new Set(receivers.filter((solid) => !solid.castShadow)),
  };
}

const materialsOf = ({ material }: Mesh): Material[] =>
  Array.isArray(material) ? material : [material];

interface Shown {
  readonly texture: DataTexture;
  readonly groundTexture: DataTexture;
  readonly map: Uint8Array;
  readonly groundMap: Uint8Array;
  readonly materials: ReadonlySet<Material>;
  readonly decals: readonly Mesh[];
  /** What a car stands on: the receivers, and the ground under them. */
  readonly receivers: readonly Mesh[];
  readonly ground: Mesh;
}

/** How high over the ground the sky a car sees is read: above a path or a terrace, below a
 * carport's roof. */
const STANDING = 0.5;

const DOWN = new Vector3(0, -1, 0);

/** A stored bake drawn over what `renderer` draws, live occlusion off, until dropped. */
export class ShownBake {
  readonly #on: Baking;
  #shown: Shown | undefined;
  #stopped = false;

  constructor(renderer: Renderer) {
    this.#on = renderer.baking();
  }

  /** Draws the bake `png` holds over the model as it stands: its surfaces take the buildings' map
   * as their ambient occlusion through the atlas laid now, the ground under it its own map. False,
   * drawing nothing, where `png` is no bake or one of another atlas. */
  async show(png: ArrayBuffer): Promise<boolean> {
    const stored = await decoded(png);

    if (stored?.ground === undefined || this.#stopped) return false;

    const meshes = covered(this.#on.model);
    const laid = atlas(meshes);

    // A view stopped while the bake was read draws nothing more.
    if (this.#stopped || (await fingerprint(laid)) !== stored.fingerprint) {
      freed(laid);

      return false;
    }

    this.drop();

    const texture = aoTexture(stored.map, BAKE_SIDE);
    const groundTexture = aoTexture(stored.ground, GROUND_SIDE);
    const materials = new Set<Material>();

    for (const [i, solid] of meshes.receivers.entries()) {
      solid.geometry.dispose();
      solid.geometry = laid.receivers[i] ?? solid.geometry;

      for (const material of materialsOf(solid)) materials.add(material);
    }

    aoMapped(materials, texture);

    const decals = groundBake(laid.ground, groundTexture);

    this.#on.studio.scene.add(...decals);
    this.#shown = {
      texture,
      groundTexture,
      map: stored.map,
      groundMap: stored.ground,
      materials,
      decals,
      receivers: meshes.receivers,
      ground: new Mesh(laid.ground),
    };
    this.#on.shown((x, z) => this.sky(x, z) ?? 1);

    return true;
  }

  /** The sky a car standing at (`x`, `z`) on the ground sees, 0 to 1, as the bake has it under
   * it: a path's or a terrace's own, else the ground's, open past the ground's rim. None without
   * a bake. */
  sky(x: number, z: number): number | undefined {
    const shown = this.#shown;

    if (shown === undefined) return undefined;

    const [hit] = new Raycaster(new Vector3(x, STANDING, z), DOWN).intersectObjects(
      [...shown.receivers, shown.ground],
      false,
    );

    if (hit?.uv1 === undefined) return 1;

    return hit.object === shown.ground
      ? openness(shown.groundMap, GROUND_SIDE, hit.uv1)
      : openness(shown.map, BAKE_SIDE, hit.uv1);
  }

  /** Takes the bake away for good: one still being read is not drawn. */
  stop(): void {
    this.#stopped = true;
    this.drop();
  }

  /** Takes the bake away, the surfaces left without it. */
  drop(): void {
    const shown = this.#shown;

    if (shown === undefined) return;

    this.#shown = undefined;
    this.#on.shown();
    aoMapped(shown.materials, null);
    shown.texture.dispose();
    shown.groundTexture.dispose();
    shown.ground.geometry.dispose();

    for (const decal of shown.decals) {
      decal.removeFromParent();
      decal.geometry.dispose();

      for (const material of materialsOf(decal)) material.dispose();
    }
  }
}
