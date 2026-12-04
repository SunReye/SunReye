// The clay the model's walls and roof faces are drawn in (ADR 35 Look), or a part's own colour as a
// flat matte tint in the clay's finish: made once for each surface, fade and colour and kept
// across answers, as a material three.js lets go of takes its program along.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- three.js draws the materials made. */
import type { MeshStandardMaterial } from "three";
import { clay, roofing } from "../scene/materials.ts";
import { weatherFinish } from "../scene/weathered.ts";
import { finished } from "./finished.ts";

export interface RoofWeather {
  readonly wet: number;
  readonly snow: boolean;
}

export class Clays {
  readonly #kept = new Map<
    string,
    { readonly material: MeshStandardMaterial; readonly roof: boolean }
  >();
  #weather: RoofWeather = { wet: 0, snow: false };

  /** The finish of a roof face or a wall, faded or full, in `tint` where it has a colour of its
   * own. */
  of(
    tint: string | undefined,
    { roof, faded }: { roof: boolean; faded: boolean },
  ): MeshStandardMaterial {
    const key = `${roof ? "roof" : "wall"}|${faded ? "faded" : "full"}|${tint ?? ""}`;
    const kept = this.#kept.get(key);

    if (kept !== undefined) return kept.material;

    const paint = roof ? roofing : clay;
    const made = finished(() => paint(tint), { wall: !roof, faded });

    if (roof && (this.#weather.wet > 0 || this.#weather.snow)) weatherFinish(made, this.#weather);

    this.#kept.set(key, { material: made, roof });

    return made;
  }

  /** Darkens roof finishes while wet and whitens them under lying snow (ADR 23). */
  weather(next: RoofWeather): void {
    this.#weather = next;

    for (const { material, roof } of this.#kept.values()) {
      if (roof) weatherFinish(material, next);
    }
  }

  dispose(): void {
    for (const { material } of this.#kept.values()) material.dispose();
  }
}
