// How the editor's model draws a surface's material (ADR 35 Look): both sides, flat, a wall a hair
// back in depth, faded at half opacity round the roof view's face, and the model's opacity over the
// aerial image (ADR 33): every material a group draws with, taken to a share of the opacity it has
// of its own, and no depth written below whole, so what lies behind it shows too.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the material it makes. */
import { DoubleSide, Material, Mesh, type MeshStandardMaterial, type Object3D } from "three";

/** Neither a wall nor faded: an item's finishes. */
export const PLAIN = { wall: false, faded: false } as const;

/** The clay a surface is drawn in. The crate promises no winding, so both sides are drawn with
 * the normal of the side seen, and a wall lies a hair back in depth: its top edge is laid in its
 * roof's plane, and would show through it as a line. */
export function finished(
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

interface Own {
  readonly opacity: number;
  readonly transparent: boolean;
  readonly depthWrite: boolean;
}

const isMaterial = (value: unknown): value is Material => value instanceof Material;

export class Fade {
  /** What each material is at full opacity, learned the first time it is seen. */
  readonly #own = new WeakMap<Material, Own>();
  #share = 1;
  /** Some material may be off its own opacity. */
  #touched = false;

  /** Draws everything in `object` at `share` of its own opacity, 0 to 1. */
  to(object: Readonly<Object3D>, share: number): void {
    this.#share = share;
    this.again(object);
  }

  /** Draws what `object` holds now at the share last asked: meshes and materials it took in
   * since are drawn in it too. */
  again(object: Readonly<Object3D>): void {
    if (this.#share === 1 && !this.#touched) return;

    this.#touched = this.#share !== 1;

    object.traverse((each: Object3D) => {
      if (!(each instanceof Mesh)) return;

      const material: unknown = each.material;

      for (const one of Array.isArray(material) ? material : [material])
        if (isMaterial(one)) this.#set(one);
    });
  }

  #set(material: Material): void {
    const own = this.#own.get(material) ?? {
      opacity: material.opacity,
      transparent: material.transparent,
      depthWrite: material.depthWrite,
    };

    this.#own.set(material, own);

    const faded = this.#share < 1;

    material.opacity = own.opacity * this.#share;
    material.transparent = own.transparent || faded;
    material.depthWrite = own.depthWrite && !faded;
  }
}
