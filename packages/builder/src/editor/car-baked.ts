// A car body's occlusion bake drawn on a parked car (ADR 35 *Cars*): its surfaces take the body's
// map as their ambient occlusion, darkened as much again as the scene's bake is where the car
// stands, and its patch lies on the floor or the aerial image under it, scaled to the length the
// car is drawn at. A bake of another atlas, or bytes that are no bake, draw nothing.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's meshes, materials and textures. */
import {
  type BufferGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  type Material,
  type Mesh,
  type Object3D,
  RedFormat,
} from "three";
import { decoded, fingerprint } from "../scene/bake-file.ts";
import { groundBake } from "../scene/ground-bake.ts";
import type { Drawn } from "./bodies.ts";
import { CAR, layCar, LENGTH, longerOf } from "./car-bake.ts";

/** A body's bake, laid out for its model: shared by every car drawn in that body. */
export interface CarBaked {
  /** Each surface's geometry with `uv1`, in the order `layCar` lays them. */
  readonly receivers: readonly BufferGeometry[];
  /** The patch, about the seated body's middle at `LENGTH`. */
  readonly ground: BufferGeometry;
  readonly map: Uint8Array;
  /** The model's longer side, in its own units. */
  readonly longer: number;
}

/** The bake `png` holds for `model`; none where it is no bake of a body or of another atlas. */
export async function carBaked(model: Object3D, png: ArrayBuffer): Promise<CarBaked | undefined> {
  const stored = await decoded(png, CAR.side);

  if (stored === undefined) return undefined;

  const laid = layCar(model);

  if ((await fingerprint(laid)) !== stored.fingerprint) {
    for (const geometry of [...laid.receivers, laid.ground]) geometry.dispose();

    return undefined;
  }

  return { ...laid, map: stored.map, longer: longerOf(model) };
}

/** The car's surfaces: its meshes as `layCar` lays them, the patch left out. */
const surfacesOf = (car: Object3D): Mesh[] =>
  car
    .getObjectsByProperty("isMesh", true)
    .filter(
      (mesh): mesh is Mesh => !(mesh instanceof InstancedMesh) && mesh.parent?.name !== PATCH,
    );

const PATCH = "patch";

/** A car drawn in its body's bake until undressed. */
export class Dressed {
  /** The patch's own materials, which fade with the car's. */
  readonly materials: readonly Material[];
  readonly #drawn: Drawn;
  readonly #baked: CarBaked;
  readonly #patch = new Group();
  readonly #decals: readonly Mesh[];
  /** The patch's map; the ground under it is darkened by the scene's bake already. */
  readonly #open: DataTexture;
  /** The surfaces' map, times the sky where the car stands. */
  #texture: DataTexture;

  /** `drawn` in `baked`, under a sky `sky` of 0 to 1 where it stands. */
  constructor(drawn: Drawn, baked: CarBaked, sky: number) {
    this.#drawn = drawn;
    this.#baked = baked;
    this.#texture = textureOf(baked.map, sky);
    this.#open = textureOf(baked.map, 1);

    const surfaces = surfacesOf(drawn.car);

    // Another model's meshes: its bake does not fit.
    if (surfaces.length === baked.receivers.length)
      for (const [i, surface] of surfaces.entries())
        surface.geometry = baked.receivers[i] ?? surface.geometry;

    const decals = groundBake(baked.ground, this.#open);

    this.#decals = decals;
    const across = (drawn.scale * baked.longer) / LENGTH;

    this.#patch.name = PATCH;
    this.#patch.add(...decals);
    // On the ground the car stands on, at the length it is drawn at.
    this.#patch.position.y = -drawn.car.position.y;
    this.#patch.scale.set(across, 1, across);
    drawn.car.add(this.#patch);
    this.materials = decals.flatMap(({ material }) => [material].flat());
    this.#aoMapped(this.#texture);
  }

  /** The sky where it stands now. */
  darken(sky: number): void {
    const darkened = textureOf(this.#baked.map, sky);

    this.#aoMapped(darkened);
    this.#texture.dispose();
    this.#texture = darkened;
  }

  /** The car as it was, its patch freed. */
  undress(): void {
    this.#aoMapped(null);
    this.#patch.removeFromParent();
    this.#texture.dispose();
    this.#open.dispose();

    for (const decal of this.#decals) decal.geometry.dispose();

    for (const material of this.materials) material.dispose();
  }

  #aoMapped(texture: DataTexture | null): void {
    for (const material of this.#drawn.materials)
      if ("aoMap" in material) {
        material.aoMap = texture;
        material.needsUpdate = true;
      }
  }
}

/** The body's map times `sky`, a texture its surfaces read through `uv1`. */
function textureOf(map: Uint8Array, sky: number): DataTexture {
  const texture = new DataTexture(
    map.map((open) => Math.round(open * sky)),
    CAR.side,
    CAR.side,
    RedFormat,
  );

  texture.channel = 1;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;

  return texture;
}
