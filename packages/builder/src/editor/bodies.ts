// Car bodies as three.js objects (ADR 35 *Car body*): the default body, "2024 Tesla Model 3 +
// Interior" by tonielpro520 (CC BY 4.0), painted per place; or an upload fitted to its length.
// Restored from before #931.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js dresses, clones and seats the meshes in place. */
import {
  Box3,
  BufferGeometry,
  Group,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Vector3,
  type Object3D,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Parked } from "./parked.ts";

// Stealth Grey's finish; each car's paint is a copy in its place's colour.
const PAINT = new MeshPhysicalMaterial({
  roughness: 0.4,
  metalness: 0.1,
  specularIntensity: 0.6,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
});

PAINT.userData["paint"] = true;

const GLASS = new MeshPhysicalMaterial({
  color: "#07090b",
  roughness: 0.04,
  metalness: 0.2,
  clearcoat: 1,
});

const TYRE = new MeshStandardMaterial({ color: "#151617", roughness: 0.9 });

function dress(mesh: Object3D): void {
  if (!(mesh instanceof Mesh)) return;

  const geometry: unknown = mesh.geometry;
  const material: unknown = mesh.material;

  mesh.castShadow = mesh.receiveShadow = true;

  // The file ships positions only.
  if (geometry instanceof BufferGeometry) geometry.computeVertexNormals();

  if (!(material instanceof MeshStandardMaterial)) return;

  if (material.name === "ext_carpaint") mesh.material = PAINT;
  else if (material.name === "EXT_Window" || material.name === "Black_Glass") mesh.material = GLASS;
  else if (material.name === "Tyre") mesh.material = TYRE;
  else {
    // Untextured trim must not turn into mirror chrome.
    material.metalness = Math.min(material.metalness, 0.5);
    material.roughness = Math.max(material.roughness, 0.35);
  }
}

/** A GLB's scene, its nose along +z like any glTF. */
export async function parsed(glb: ArrayBuffer): Promise<Group> {
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb, "");

  return gltf.scene;
}

/** The default body at `url`, dressed and unpainted. */
export async function loadCar(url: string): Promise<Group> {
  const response = await fetch(url);
  const car = await parsed(await response.arrayBuffer());

  for (const mesh of car.getObjectsByProperty("isMesh", true)) dress(mesh);

  return car;
}

/** Turns `object`, whose nose points along its −z, to its stand. */
function stand<T extends Object3D>(object: T, { at, heading }: Parked): T {
  object.position.set(...at);
  object.rotation.y = heading;
  object.name = "car";

  return object;
}

/** `model` centred over the origin and set on the ground, its nose turned from glTF's +z to −z. */
export function seat(model: Object3D, scale = 1): Group {
  const inner = new Group();
  const seated = new Group();

  inner.add(model);
  inner.rotation.y = Math.PI;
  inner.scale.setScalar(scale);
  inner.updateMatrixWorld(true);

  const bounds = new Box3().setFromObject(inner);
  const centre = bounds.getCenter(new Vector3());

  inner.position.set(-centre.x, -bounds.min.y, -centre.z);
  seated.add(inner);

  return seated;
}

/** A car drawn, and the materials it owns: its own copies, to fade and free alone. */
export interface Drawn {
  readonly car: Group;
  readonly materials: readonly Material[];
  /** What its model is scaled by. */
  readonly scale: number;
}

/** `model` cloned with a copy of each material, casting and taking shadows. */
function owned(model: Object3D) {
  const copy = model.clone();

  const materials = copy.getObjectsByProperty("isMesh", true).flatMap((mesh) => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof Material)) return [];

    const own = mesh.material.clone();

    mesh.material = own;
    mesh.castShadow = mesh.receiveShadow = true;

    return [own];
  });

  return { copy, materials };
}

/** The default body, at its own size, in the car's colour, at its stand. */
export function carBody(car: Parked, template: Group): Drawn {
  const { copy, materials } = owned(template);

  for (const material of materials) {
    if (material instanceof MeshPhysicalMaterial && material.userData["paint"] === true) {
      material.color.set(car.colour);
    }
  }

  return { car: stand(seat(copy), car), materials, scale: 1 };
}

/** An uploaded model at its stand, scaled so its longer side is the place's length. */
export function placedModel(model: Object3D, car: Parked): Drawn {
  const { copy, materials } = owned(model);
  const size = new Box3().setFromObject(copy).getSize(new Vector3());
  const scale = car.length / Math.max(size.x, size.z, Number.EPSILON);

  return { car: stand(seat(copy, scale), car), materials, scale };
}
