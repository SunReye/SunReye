// The gizmo drawn (ADR 32 *Editor look*, #924): Move's arrows and free drag and Rotate's ring as
// lines after the model, through it, never in its shading. No index, so no mesh count grows.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws in place. */
import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments } from "three";
import type { Vec3 } from "./camera.ts";
import type { Handle } from "./gizmo.ts";

const COLOURS = { x: 0xea580c, z: 0x2563eb, eave: 0x16a34a, free: 0x334155, ring: 0x2563eb };

/** The ring's segments, and the free drag's square as a part of an arrow's foot. */
const STEPS = 64;

/** An arrow's head, as a part of its length. */
const HEAD = 0.18;

/** The pairs of points `handle` is drawn with. */
function segmentsOf(handle: Handle): readonly Vec3[] {
  if (handle.handle === "ring") {
    const { centre, radius } = handle;

    const at = (step: number): Vec3 => {
      const turn = (step / STEPS) * 2 * Math.PI;

      return [centre[0] + Math.sin(turn) * radius, centre[1], centre[2] - Math.cos(turn) * radius];
    };

    return Array.from({ length: STEPS }, (_, step) => [at(step), at(step + 1)]).flat();
  }

  if (handle.handle === "free") {
    const { at, size } = handle;

    const corners: Vec3[] = [
      [at[0] - size, at[1], at[2] - size],
      [at[0] + size, at[1], at[2] - size],
      [at[0] + size, at[1], at[2] + size],
      [at[0] - size, at[1], at[2] + size],
    ];

    return corners.flatMap((corner, i) => [corner, corners[(i + 1) % 4] ?? corner]);
  }

  const { from, to } = handle;

  const [dx, dz] = [(to[0] - from[0]) * HEAD, (to[2] - from[2]) * HEAD];

  const barb = (side: number): Vec3 => [
    to[0] - dx - dz * side * 0.5,
    to[1],
    to[2] - dz + dx * side * 0.5,
  ];

  return [from, to, to, barb(1), to, barb(-1)];
}

export class Handles {
  readonly group = new Group();
  readonly #materials = new Map<number, LineBasicMaterial>();
  readonly #lines: LineSegments<BufferGeometry, LineBasicMaterial>[] = [];
  #drawn: readonly Handle[] = [];

  constructor() {
    this.group.renderOrder = 3;
  }

  /** Draws `handles` in place of those drawn; the same list again draws nothing new. */
  draw(handles: readonly Handle[]): void {
    if (handles === this.#drawn) return;

    this.#drawn = handles;
    this.#clear();

    for (const handle of handles) {
      const points = segmentsOf(handle).flat();

      const geometry = new BufferGeometry().setAttribute(
        "position",
        new BufferAttribute(new Float32Array(points), 3),
      );

      const line = new LineSegments(
        geometry,
        this.#material(COLOURS[handle.handle === "arrow" ? handle.axis : handle.handle]),
      );

      line.renderOrder = 3;
      this.#lines.push(line);
      this.group.add(line);
    }
  }

  dispose(): void {
    this.#clear();

    for (const material of this.#materials.values()) material.dispose();
  }

  #material(color: number): LineBasicMaterial {
    let material = this.#materials.get(color);

    if (material === undefined) {
      material = new LineBasicMaterial({ color, depthTest: false });
      this.#materials.set(color, material);
    }

    return material;
  }

  #clear(): void {
    for (const line of this.#lines) line.geometry.dispose();

    this.#lines.length = 0;
    this.group.clear();
  }
}
