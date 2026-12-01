// The gizmo drawn (ADR 32 *Editor look*, #924, #925): Move's arrows and free drag, Rotate's ring
// and Edit shape's edges as lines, Resize's handles and Edit shape's points as dots, all after
// the model, through it, never in its shading. No index, so no mesh count grows.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws in place. */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
} from "three";
import type { Vec3 } from "./camera.ts";
import type { Handle } from "./gizmo.ts";

const COLOURS = {
  x: 0xea580c,
  z: 0x2563eb,
  eave: 0x16a34a,
  free: 0x334155,
  ring: 0x2563eb,
  edge: 0xea580c,
  corner: 0x2563eb,
  pitch: 0x16a34a,
  eaveHeight: 0x9333ea,
  point: 0x2563eb,
  line: 0x2563eb,
  slide: 0x334155,
  width: 0xea580c,
  height: 0x9333ea,
  chimneyWidth: 0xea580c,
  chimneyDepth: 0x2563eb,
  chimneyHeight: 0x9333ea,
  windowWidth: 0xea580c,
  windowLength: 0x2563eb,
  rackWidth: 0xea580c,
  rackLength: 0x2563eb,
  depth: 0x2563eb,
  railing: 0x16a34a,
  groundWidth: 0xea580c,
  groundLength: 0xea580c,
  groundDepth: 0x2563eb,
  groundRadius: 0xea580c,
  groundHeight: 0x9333ea,
  fieldLeft: 0xea580c,
  fieldRight: 0xea580c,
  fieldBottom: 0x2563eb,
  fieldTop: 0x2563eb,
};

/** What Edit shape has picked. */
const PICKED = 0xf59e0b;

/** A handle that stands at one place is a dot this many pixels across, however near. */
const DOT = 12;

/** The ring's segments, and the free drag's square as a part of an arrow's foot. */
const STEPS = 64;

/** An arrow's head, as a part of its length. */
const HEAD = 0.18;

/** A handle drawn as lines. */
type Lined = Extract<Handle, { readonly handle: "arrow" | "free" | "ring" | "line" }>;

const lined = (handle: Handle): handle is Lined =>
  ["arrow", "free", "ring", "line"].includes(handle.handle);

/** The pairs of points `handle` is drawn with. */
function segmentsOf(handle: Lined): readonly Vec3[] {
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

  if (handle.handle === "line") return [from, to];

  const [dx, dz] = [(to[0] - from[0]) * HEAD, (to[2] - from[2]) * HEAD];

  const barb = (side: number): Vec3 => [
    to[0] - dx - dz * side * 0.5,
    to[1],
    to[2] - dz + dx * side * 0.5,
  ];

  return [from, to, to, barb(1), to, barb(-1)];
}

const positioned = (points: readonly Vec3[]): BufferGeometry =>
  new BufferGeometry().setAttribute(
    "position",
    new BufferAttribute(new Float32Array(points.flat()), 3),
  );

export class Handles {
  readonly group = new Group();
  readonly #lines = new Map<number, LineBasicMaterial>();
  readonly #dots = new Map<number, PointsMaterial>();
  readonly #shown: (LineSegments | Points)[] = [];
  #drawn: readonly Handle[] = [];
  #picked: number | undefined;

  constructor() {
    this.group.renderOrder = 3;
  }

  /** Draws `handles` in place of those drawn, the one on element `picked` in a colour of its
   * own; the same list and pick again draw nothing new. */
  draw(handles: readonly Handle[], picked?: number): void {
    if (handles === this.#drawn && picked === this.#picked) return;

    [this.#drawn, this.#picked] = [handles, picked];
    this.#clear();

    for (const handle of handles) {
      const chosen = picked !== undefined && "id" in handle && handle.id === picked;
      const own = COLOURS[handle.handle === "arrow" ? handle.axis : handle.handle];
      const colour = chosen ? PICKED : own;

      const shown = lined(handle)
        ? new LineSegments(positioned(segmentsOf(handle)), this.#line(colour))
        : new Points(positioned([handle.at]), this.#dot(colour));

      shown.renderOrder = 3;
      this.#shown.push(shown);
      this.group.add(shown);
    }
  }

  dispose(): void {
    this.#clear();

    for (const material of [...this.#lines.values(), ...this.#dots.values()]) material.dispose();
  }

  #line(color: number): LineBasicMaterial {
    let material = this.#lines.get(color);

    if (material === undefined) {
      material = new LineBasicMaterial({ color, depthTest: false });
      this.#lines.set(color, material);
    }

    return material;
  }

  #dot(color: number): PointsMaterial {
    let material = this.#dots.get(color);

    if (material === undefined) {
      material = new PointsMaterial({ color, size: DOT, sizeAttenuation: false, depthTest: false });
      this.#dots.set(color, material);
    }

    return material;
  }

  #clear(): void {
    for (const shown of this.#shown) shown.geometry.dispose();

    this.#shown.length = 0;
    this.group.clear();
  }
}
