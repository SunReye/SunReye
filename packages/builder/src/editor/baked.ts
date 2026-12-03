// The occlusion bake over a model (ADR 35 Occlusion bake): what a bake covers, laid out alike by
// the browser that bakes and by every view, and a stored bake drawn by a view over its model.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes, materials and scene. */
import {
  DataTexture,
  InstancedMesh,
  LinearFilter,
  type Material,
  type Mesh,
  RedFormat,
} from "three";
import { decoded, fingerprint } from "../scene/bake-file.ts";
import { groundBake } from "../scene/ground-bake.ts";
import { atlas, SIDE, type Meshes } from "../scene/occlusion-bake.ts";
import type { Model } from "./model.ts";
import type { Renderer } from "./renderer.ts";

/** What the bake covers: the engine's meshes in the order of their element ids, whatever is
 * hidden or painted, so a view lays the same atlas; the modules and the trim only darken. */
export function covered({ solids, group }: Model): Meshes {
  group.updateMatrixWorld(true);

  return {
    receivers: [...solids].toSorted(([a], [b]) => a - b).map(([, solid]) => solid),
    occluders: group.children.filter((child) => child instanceof InstancedMesh),
  };
}

const materialsOf = ({ material }: Mesh): Material[] =>
  Array.isArray(material) ? material : [material];

/** The map as a texture its surfaces read through `uv1`, row 0 at v = 0. */
function textureOf(map: Uint8Array): DataTexture {
  const texture = new DataTexture(map, SIDE, SIDE, RedFormat);

  texture.channel = 1;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

interface Shown {
  readonly texture: DataTexture;
  readonly materials: ReadonlySet<Material>;
  readonly decals: readonly Mesh[];
}

/** A stored bake drawn over what `renderer` draws, live occlusion off, until dropped. */
export class ShownBake {
  readonly #on: ReturnType<Renderer["baking"]>;
  #shown: Shown | undefined;
  #stopped = false;

  constructor(renderer: Renderer) {
    this.#on = renderer.baking();
  }

  /** Draws the bake `png` holds over the model as it stands: its surfaces take it as their
   * ambient occlusion through the atlas laid now, the ground under it through the ground's.
   * False, drawing nothing, where `png` is no bake or one of another atlas. */
  async show(png: ArrayBuffer): Promise<boolean> {
    const stored = await decoded(png);

    if (stored === undefined || this.#stopped) return false;

    const meshes = covered(this.#on.model);
    const laid = atlas(meshes);

    // A view stopped while the bake was read draws nothing more.
    if (this.#stopped || (await fingerprint(laid)) !== stored.fingerprint) {
      for (const geometry of [...laid.receivers, laid.ground]) geometry.dispose();

      return false;
    }

    this.drop();

    const texture = textureOf(stored.map);
    const materials = new Set<Material>();

    for (const [i, solid] of meshes.receivers.entries()) {
      solid.geometry.dispose();
      solid.geometry = laid.receivers[i] ?? solid.geometry;

      for (const material of materialsOf(solid)) materials.add(material);
    }

    this.#aoMapped(materials, texture);

    const decals = groundBake(laid.ground, texture);

    laid.ground.dispose();
    this.#on.studio.scene.add(...decals);
    this.#shown = { texture, materials, decals };
    this.#on.shown(true);

    return true;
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
    this.#on.shown(false);
    this.#aoMapped(shown.materials, null);
    shown.texture.dispose();

    for (const decal of shown.decals) {
      decal.removeFromParent();
      decal.geometry.dispose();

      for (const material of materialsOf(decal)) material.dispose();
    }
  }

  #aoMapped(materials: ReadonlySet<Material>, texture: DataTexture | null): void {
    for (const material of materials)
      if ("aoMap" in material) {
        material.aoMap = texture;
        material.needsUpdate = true;
      }
  }
}
