// Optimizers and micro-inverters drawn (ADR 34, #969, #971): a marker on each module under one, in
// every mode; a device is never placed on its own. An optimizer's is an amber sphere low on its
// panel, a micro-inverter's a teal cube high on it, so the two are told apart at a glance. One
// instanced draw each, an overlay through the model.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Id } from "@sunreye/scene";
import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Vector3,
} from "three";
import type { ModuleDraw } from "./module-draw.ts";

/** A marker's radius, in metres. */
const MARKER = 0.06;

/** What a kind of device looks like: its name, colour, geometry, and how far up its panel it
 * stands, as a share of the panel's height. */
export interface DeviceLook {
  readonly name: string;
  readonly colour: Color;
  readonly geometry: () => BufferGeometry;
  readonly up: number;
}

export const OPTIMIZER_LOOK: DeviceLook = {
  name: "optimizers",
  colour: new Color(0xf59e0b),
  geometry: () => new SphereGeometry(MARKER, 12, 8),
  up: 0.15,
};

export const MICRO_INVERTER_LOOK: DeviceLook = {
  name: "micro-inverters",
  colour: new Color(0x14b8a6),
  geometry: () => new BoxGeometry(MARKER * 1.8, MARKER * 1.8, MARKER * 1.8),
  up: 0.85,
};

/** Where on the panel between `corners` its marker stands: across its middle, `up` of the way. */
function markerOn(
  [lowerLeft, lowerRight, , upperLeft]: readonly Vector3[],
  up: number,
): Matrix4 | undefined {
  if (lowerLeft === undefined || lowerRight === undefined || upperLeft === undefined)
    return undefined;

  const at = lowerLeft
    .clone()
    .lerp(lowerRight, 0.5)
    .addScaledVector(upperLeft.clone().sub(lowerLeft), up);

  return new Matrix4().setPosition(at);
}

export class DeviceDraw {
  readonly group = new Group();
  readonly #modules: ModuleDraw;
  readonly #look: DeviceLook;
  readonly #geometry: BufferGeometry;
  readonly #material: MeshBasicMaterial;
  #marked: readonly Id[] = [];
  #mesh: InstancedMesh;

  constructor(modules: ModuleDraw, look: DeviceLook) {
    this.#modules = modules;
    this.#look = look;
    this.#geometry = look.geometry();
    this.#material = new MeshBasicMaterial({ color: look.colour, depthTest: false });
    this.#mesh = this.#made(16);
    this.group.renderOrder = 3;
  }

  /** Marks the modules `marked`; the same ones again change nothing. */
  draw(marked: readonly Id[]): void {
    const before = this.#marked;

    if (marked.length === before.length && marked.every((id, at) => id === before[at])) return;

    this.#marked = marked;
    this.trace();
  }

  /** Marks again from the modules' places: after an answer, which may have moved them. */
  trace(): void {
    const markers = this.#marked.flatMap((module) => {
      const corners = this.#modules.corners(module);
      const marker = corners === undefined ? undefined : markerOn(corners, this.#look.up);

      return marker === undefined ? [] : [marker];
    });

    if (markers.length > this.#mesh.instanceMatrix.count) {
      this.group.remove(this.#mesh);
      this.#mesh.dispose();
      this.#mesh = this.#made(markers.length * 2);
    }

    for (const [index, marker] of markers.entries()) this.#mesh.setMatrixAt(index, marker);

    this.#mesh.count = markers.length;
    this.#mesh.instanceMatrix.needsUpdate = true;
    this.#mesh.boundingSphere = this.#mesh.boundingBox = null;
    this.#mesh.visible = markers.length > 0;
  }

  dispose(): void {
    this.#mesh.dispose();
    this.#geometry.dispose();
    this.#material.dispose();
  }

  #made(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.#geometry, this.#material, capacity);

    mesh.name = this.#look.name;
    mesh.count = 0;
    mesh.visible = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);

    return mesh;
  }
}
