// What the renderer draws of drawings (ADR 31 *Drawing*, #926): a drawing has no mesh, so its
// lines are drawn from its points' and edges' values as the engine's answers give them, over
// whatever roof stands under them; Line's chain to the pointer, and Roof from lines' eaves, gable
// ends and steps, each in a style of its own. Drawn after the model and through it.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws in place, and an answer's meshes are typed arrays. */
import type { Answer, Flat, Id } from "@sunreye/scene";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Raycaster,
  Vector3,
  type Mesh,
} from "three";
import type { Shown } from "./tool.ts";

/** Metres a line lies over what it is drawn on, so that does not cut it. */
const OVER = 0.02;

/** How high a ray looks down from for the roof under a point. */
const SKY = 1000;

const DOWN = new Vector3(0, -1, 0);

/** The styles: a drawn line, an eave, a gable end, a step, and the chain to the pointer. */
const STYLES = {
  drawn: new LineBasicMaterial({ color: 0x334155, depthTest: false }),
  eave: new LineBasicMaterial({ color: 0x2563eb, depthTest: false }),
  gable: new LineDashedMaterial({ color: 0xd97706, depthTest: false, dashSize: 0.3, gapSize: 0.2 }),
  step: new LineBasicMaterial({ color: 0x9333ea, depthTest: false }),
  chain: new LineDashedMaterial({
    color: 0x2563eb,
    depthTest: false,
    dashSize: 0.2,
    gapSize: 0.15,
  }),
} as const;

type Style = keyof typeof STYLES;

export class Drawings {
  readonly group = new Group();
  readonly #lines = new Group();
  readonly #drawn: LineSegments[] = [];
  #chain: LineSegments | undefined;
  readonly #points = new Map<Id, Flat>();
  readonly #edges = new Map<Id, readonly [Id, Id]>();
  /** Edges a wall stands on: drawn as the wall, not as a line. */
  readonly #walled = new Set<Id>();
  readonly #ray = new Raycaster();

  constructor() {
    this.group.renderOrder = 2;
    this.group.add(this.#lines);
  }

  /** Learns the points and edges `answer` named, and which edges a wall stands on. */
  learn({ changed, deleted }: Answer): void {
    for (const id of deleted) {
      this.#points.delete(id);
      this.#edges.delete(id);
      this.#walled.delete(id);
    }

    for (const [id, value] of changed.derived)
      if (value.kind === "point") this.#points.set(id, [value.x, value.z]);
      else if (value.kind === "edge") this.#edges.set(id, [value.from, value.to]);

    // An empty wall is a wall line's edge without a wall over it, as a dormer's back, unless the
    // answer took a part out: then its edges' walls went and they stay as lines.
    const freed = deleted.length > 0;

    for (const [id, { indices }] of changed.meshes)
      if (indices.length > 0 || !freed) this.#walled.add(id);
      else this.#walled.delete(id);
  }

  /** Draws the lines no wall stands on, each over the roof under it among `solids`, styled as
   * `traced` marks them. */
  draw(solids: Iterable<Mesh>, traced: Shown["traced"]): void {
    this.#clear();

    const under = [...solids];
    const styled = new Map<Style, number[]>();

    for (const [id, [from, to]] of this.#edges) {
      const [a, b] = [this.#points.get(from), this.#points.get(to)];

      if (this.#walled.has(id) || a === undefined || b === undefined) continue;

      const style = styleOf(id, traced);
      const at = styled.get(style) ?? [];

      for (const [x, z] of [a, b]) at.push(x, this.#heightAt(x, z, under) + OVER, z);

      styled.set(style, at);
    }

    for (const [style, positions] of styled) {
      const lines = segments(style, positions);

      this.#drawn.push(lines);
      this.#lines.add(lines);
    }
  }

  /** Takes the drawn lines away. */
  #clear(): void {
    for (const lines of this.#drawn) lines.geometry.dispose();

    this.#drawn.length = 0;
    this.#lines.clear();
  }

  /** Line's chain from its last point to the pointer; none without one. */
  chain(line: Shown["line"]): void {
    this.#chain?.geometry.dispose();
    this.#chain?.removeFromParent();
    this.#chain = line && segments("chain", [...line.from, ...line.to]);

    if (this.#chain !== undefined) this.group.add(this.#chain);
  }

  dispose(): void {
    this.#clear();
    this.#chain?.geometry.dispose();

    for (const material of Object.values(STYLES)) material.dispose();
  }

  /** The height of the highest roof or wall over `x`, `z`; the ground's without one. */
  #heightAt(x: number, z: number, solids: Mesh[]): number {
    this.#ray.set(new Vector3(x, SKY, z), DOWN);

    const [hit] = this.#ray.intersectObjects(solids, false);

    return hit === undefined ? 0 : hit.point.y;
  }
}

/** Lines through `positions`, two corners each, in `style`. */
function segments(style: Style, positions: readonly number[]): LineSegments {
  const geometry = new BufferGeometry().setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );

  const lines = new LineSegments(geometry, STYLES[style]);

  lines.computeLineDistances();
  lines.renderOrder = 2;

  return lines;
}

/** How a line is drawn: as Roof from lines marks it, else as a drawn line. */
function styleOf(id: Id, traced: Shown["traced"]): Style {
  if (traced === undefined || !traced.lines.includes(id)) return "drawn";

  if (traced.gables.includes(id)) return "gable";

  if (traced.steps.includes(id)) return "step";

  return traced.eaves.includes(id) ? "eave" : "drawn";
}
