// The flow lines the engine derives (#984, ADR 34 *The grid object and flow lines*): each as it
// stands, in every filter, a line through its points, coloured by its current as the 2D flow
// colours what feeds it: direct current as the sun's, alternating as the grid's. Nothing picks
// them: the engine's pick never strikes a line.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws these. */
import type { Current, FlowLine, Id } from "@sunreye/scene";
import { BufferGeometry, type Color, Group, Line, LineBasicMaterial, Vector3 } from "three";
import { cssColour } from "../scene/backdrop.ts";

/** Each current's colour: the energy flow's token, and what stands for it on a page without. */
export const CURRENT_COLOURS: Readonly<Record<Current, string>> = {
  dc: "var(--e-solar, oklch(0.665 0.148 67))",
  ac: "var(--e-import, oklch(0.56 0.217 22))",
};

export class FlowDraw {
  readonly group = new Group();
  /** Each line drawn, by what it runs from. */
  readonly #lines = new Map<Id, Line<BufferGeometry, LineBasicMaterial>>();
  readonly #colourOf: (css: string) => Color;
  #materials: Record<Current, LineBasicMaterial> | undefined;

  constructor(colourOf: (css: string) => Color = cssColour) {
    this.#colourOf = colourOf;
    this.group.name = "flow lines";
  }

  /** Draws the lines an answer carries, each in place of the one from what it runs from; one
   * without points went. True when anything changed. */
  show(lines: readonly FlowLine[]): boolean {
    for (const line of lines) {
      this.#drop(line.from);

      if (line.points.length > 1) this.#add(line);
    }

    return lines.length > 0;
  }

  dispose(): void {
    for (const drawn of this.#lines.values()) drawn.geometry.dispose();

    this.#lines.clear();
    this.group.clear();

    for (const material of Object.values(this.#materials ?? {})) material.dispose();
  }

  #add({ from, current, points }: FlowLine): void {
    const corners = points.map(([x, y, z]) => new Vector3(x, y, z));
    const drawn = new Line(new BufferGeometry().setFromPoints(corners), this.#material(current));

    drawn.name = `flow ${String(from)}`;
    drawn.renderOrder = 1;

    this.#lines.set(from, drawn);
    this.group.add(drawn);
  }

  #drop(from: Id): void {
    const drawn = this.#lines.get(from);

    if (drawn === undefined) return;

    this.group.remove(drawn);
    drawn.geometry.dispose();
    this.#lines.delete(from);
  }

  /** The material of `current`, its colour resolved once, when the first line is drawn. */
  #material(current: Current): LineBasicMaterial {
    this.#materials ??= {
      dc: new LineBasicMaterial({ color: this.#colourOf(CURRENT_COLOURS.dc) }),
      ac: new LineBasicMaterial({ color: this.#colourOf(CURRENT_COLOURS.ac) }),
    };

    return this.#materials[current];
  }
}
