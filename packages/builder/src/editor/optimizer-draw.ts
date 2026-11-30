// Optimizers drawn (ADR 34, #969): a marker on each module under one, low on its panel, in every
// mode; an optimizer is never placed on its own. One instanced draw, an overlay through the model.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Id } from "@sunreye/scene";
import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  SphereGeometry,
  type Vector3,
} from "three";
import type { ModuleDraw } from "./module-draw.ts";

/** A marker's radius, in metres. */
const MARKER = 0.06;

/** How far up its panel a marker stands, as a share of the panel's height. */
const LOW = 0.15;

const AMBER = new Color(0xf59e0b);

/** Where on the panel between `corners` its marker stands: across its middle, low on it. */
function markerOn([lowerLeft, lowerRight, , upperLeft]: readonly Vector3[]): Matrix4 | undefined {
  if (lowerLeft === undefined || lowerRight === undefined || upperLeft === undefined)
    return undefined;

  const at = lowerLeft
    .clone()
    .lerp(lowerRight, 0.5)
    .addScaledVector(upperLeft.clone().sub(lowerLeft), LOW);

  return new Matrix4().setPosition(at);
}

export class OptimizerDraw {
  readonly group = new Group();
  readonly #modules: ModuleDraw;
  readonly #geometry = new SphereGeometry(MARKER, 12, 8);
  readonly #material = new MeshBasicMaterial({ color: AMBER, depthTest: false });
  #marked: readonly Id[] = [];
  #mesh = this.#made(16);

  constructor(modules: ModuleDraw) {
    this.#modules = modules;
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
      const marker = corners === undefined ? undefined : markerOn(corners);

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

    mesh.name = "optimizers";
    mesh.count = 0;
    mesh.visible = false;
    mesh.renderOrder = 3;
    this.group.add(mesh);

    return mesh;
  }
}
