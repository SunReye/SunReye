// The light a lit opening throws on the ground, as pixels (ADR 20 Openings). Pure: no three.js
// and no DOM.
import type { Pixels } from "./pixels.ts";

/** Where the spill is brightest, as a share of its depth from the edge nearest the wall. */
const PEAK = 0.25;

const SIZE = 64;

/** A lit room's warm light, as sRGB. */
const WARM = [255, 196, 120] as const;

/** How bright the spill is at a pixel, 0 to 1, as light (linear): dark at both ends and sides so
 * no hard edge shows, peaking softly a little way out from the wall, then widening as it fades. */
function light(x: number, y: number): number {
  const away = y / (SIZE - 1);
  const tail = Math.min(1, (1 - away) / 0.4);
  const bell = (away / PEAK) * Math.exp(1 - away / PEAK) * tail * tail * (3 - 2 * tail);
  const half = 0.45 + 0.55 * away;
  const side = Math.max(0, 1 - Math.abs(x - SIZE / 2 + 0.5) / (SIZE / 2) / half);
  const cross = side * side * (3 - 2 * side);

  return bell * bell * cross * cross;
}

/** One channel of `srgb` at `lit` light, encoded back to sRGB as the map is read. Written out
 * here, not by three's colour conversion, as this module stays free of three.js (the pixels run
 * without a GL stack). */
function encoded(srgb: number, lit: number): number {
  const c = srgb / 255;
  const linear = (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * lit;

  return 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055);
}

export function spill() {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);

  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const lit = light(x, y);

      data.set([...WARM.map((channel) => encoded(channel, lit)), 255], (y * SIZE + x) * 4);
    }

  const map: Pixels = { w: SIZE, h: SIZE, data };

  return { "spill.map": map };
}
