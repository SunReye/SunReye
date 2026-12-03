// A car body's occlusion bake (ADR 35 *Cars*): its darkening of itself and a soft patch on the
// ground under it, one 512² map named by the body's hash, so every car place with that body
// shares it. The body is laid seated as a car stands, scaled to one length whatever its own:
// the browser that bakes and every view lay the same atlas, and a view scales the patch to the
// length it draws the car at.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js's objects and renderer. */
import { Box3, InstancedMesh, Mesh, Vector3, type Object3D, type WebGLRenderer } from "three";
import { fingerprint } from "../scene/bake-file.ts";
import { atlas, bake, type Atlas, type Laying } from "../scene/occlusion-bake.ts";
import { seat } from "./bodies.ts";

/** A body's map: 512², the patch 1 m past the body; 256² does not fit the default sedan's charts. */
export const CAR: Laying = { side: 512, margin: 1 };

/** The length, metres, a body is laid at: about the default sedan's. */
export const LENGTH = 4.7;

/** `model`'s longer side across the ground, in its own units. */
export function longerOf(model: Object3D): number {
  const size = new Box3().setFromObject(model).getSize(new Vector3());

  return Math.max(size.x, size.z, Number.EPSILON);
}

/** The atlas of `model` seated at `LENGTH`; it changes nothing of `model`. */
export function layCar(model: Object3D): Atlas {
  const seated = seat(model.clone(), LENGTH / longerOf(model));

  seated.updateMatrixWorld(true);

  const meshes = seated.getObjectsByProperty("isMesh", true).filter((mesh) => mesh instanceof Mesh);

  return atlas(
    {
      receivers: meshes.filter((mesh) => !(mesh instanceof InstancedMesh)),
      occluders: meshes.filter((mesh) => mesh instanceof InstancedMesh),
    },
    CAR,
  );
}

/** The bake of `model` on `renderer`'s GPU, and the fingerprint of the atlas it was baked on. */
export async function bakeCar(
  renderer: WebGLRenderer,
  model: Object3D,
): Promise<{ readonly map: Uint8Array; readonly fingerprint: string }> {
  const laid = layCar(model);

  try {
    return { map: await bake(renderer, laid), fingerprint: await fingerprint(laid) };
  } finally {
    for (const geometry of [...laid.receivers, laid.ground]) geometry.dispose();
  }
}
