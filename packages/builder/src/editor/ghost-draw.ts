// Lay row's ghost drawn (ADR 31 *The ghost*, #966): one translucent panel over where a tap would
// lay its module, the selection's blue, red where it would not fit. An overlay beside the model,
// laid from the read's place alone, as a module is.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Landed } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";

/** A panel's thickness over its place, in metres: the ghost lies on its top. */
const THICK = 0.035;

const FITS = 0x3b82f6;
const REFUSED = 0xef4444;

export class GhostDraw {
  readonly mesh = new Mesh(
    new BufferGeometry()
      .setAttribute("position", new BufferAttribute(new Float32Array(12), 3))
      .setIndex([0, 1, 2, 0, 2, 3]),
    new MeshBasicMaterial({
      color: FITS,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      side: DoubleSide,
    }),
  );

  #shown: Landed | undefined;

  constructor() {
    this.mesh.visible = false;
    this.mesh.userData["ghost"] = true;
  }

  /** Draws `ghost`; none hides it. The same ghost again changes nothing. */
  show(ghost?: Landed): void {
    if (ghost === this.#shown) return;

    this.#shown = ghost;
    this.mesh.visible = ghost !== undefined;

    if (ghost === undefined) return;

    const [across, up] = [new Vector3(...ghost.across), new Vector3(...ghost.up)];
    const normal = new Vector3().crossVectors(across, up).normalize();

    if (normal.y < 0) normal.negate();

    const corner = new Vector3(...ghost.corner).addScaledVector(normal, THICK);
    const at = this.mesh.geometry.getAttribute("position");

    for (const [index, [a, u]] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ].entries()) {
      const point = corner
        .clone()
        .addScaledVector(across, a ?? 0)
        .addScaledVector(up, u ?? 0);

      at.setXYZ(index, point.x, point.y, point.z);
    }

    at.needsUpdate = true;
    this.mesh.geometry.boundingSphere = this.mesh.geometry.boundingBox = null;
    this.mesh.material.color.setHex(ghost.refused === undefined ? FITS : REFUSED);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
