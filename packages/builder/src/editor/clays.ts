// The clay the model's walls and roof faces are drawn in (ADR 35 Look), or a part's own colour as a
// flat matte tint in the clay's finish: made once for each surface, fade and colour and kept
// across answers, as a material three.js lets go of takes its program along.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the materials made. */
import type { MeshStandardMaterial } from "three";
import { clay, roofing } from "../scene/materials.ts";
import { finished } from "./finished.ts";

export class Clays {
  readonly #kept = new Map<string, MeshStandardMaterial>();

  /** The finish of a roof face or a wall, faded or full, in `tint` where it has a colour of its
   * own. */
  of(
    tint: string | undefined,
    { roof, faded }: { roof: boolean; faded: boolean },
  ): MeshStandardMaterial {
    const key = `${roof ? "roof" : "wall"}|${faded ? "faded" : "full"}|${tint ?? ""}`;
    const kept = this.#kept.get(key);

    if (kept !== undefined) return kept;

    const paint = roof ? roofing : clay;
    const made = finished(() => paint(tint), { wall: !roof, faded });

    this.#kept.set(key, made);

    return made;
  }

  dispose(): void {
    for (const finish of this.#kept.values()) finish.dispose();
  }
}
