// The roof the one selected face keeps free of modules (ADR 35, #957): its setback round its edges
// and the dormers on it, and under its roof items, as the engine's triangles 1 cm over the roof,
// drawn as one translucent mesh beside the model.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Triangle } from "@sunreye/scene";
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from "three";

/** The shade's colour and how much of the roof shows through it. */
const SHADE = { color: 0x64748b, opacity: 0.45 } as const;

export class KeptShade {
  readonly mesh = new Mesh(
    new BufferGeometry(),
    new MeshBasicMaterial({ ...SHADE, transparent: true, depthWrite: false, side: DoubleSide }),
  );

  #shown: readonly Triangle[] | undefined;

  constructor() {
    this.mesh.visible = false;
  }

  /** Shades `triangles`; none hides it. The same triangles again change nothing. */
  show(triangles?: readonly Triangle[]): void {
    if (triangles === this.#shown) return;

    this.#shown = triangles;
    this.mesh.visible = triangles !== undefined && triangles.length > 0;

    if (triangles === undefined) return;

    const positions = new Float32Array(triangles.flat(2));

    this.mesh.geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.mesh.geometry.boundingSphere = this.mesh.geometry.boundingBox = null;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
