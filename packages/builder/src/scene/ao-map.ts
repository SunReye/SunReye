// An occlusion bake as ambient occlusion (ADR 35 Occlusion bake): the map as a texture read
// through `uv1`, and the materials that take it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's textures and materials. */
import { DataTexture, LinearFilter, type Material, RedFormat } from "three";

/** `map`, `side`² (row 0 at v = 0), as a texture surfaces read through `uv1`. */
export function aoTexture(map: Uint8Array, side: number): DataTexture {
  const texture = new DataTexture(map, side, side, RedFormat);

  texture.channel = 1;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

/** Each of `materials` that has one takes `texture` as its ambient occlusion; null takes it away. */
export function aoMapped(materials: Iterable<Material>, texture: DataTexture | null): void {
  for (const material of materials)
    if ("aoMap" in material) {
      material.aoMap = texture;
      material.needsUpdate = true;
    }
}
