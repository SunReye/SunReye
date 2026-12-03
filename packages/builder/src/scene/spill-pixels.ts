// The light a lit opening throws on the ground, as pixels (ADR 20 Openings). Pure: no three.js
// and no DOM.
import type { Pixels } from "./pixels.ts";

const SIZE = 64;

/** A lit room's warm light, as sRGB. */
const WARM = [255, 196, 120] as const;

/** How far the spill reaches past a window's sides, as a share of the window's width, each side:
 * glow.ts lays the spill's quad so, and the light below fits it. */
export const WIDER = 0.3;

/** Where the light ends each side, as a share of the spill's half-width, at the wall and at its
 * far end; it fades over `SOFT` inside that. At the wall it is half bright at the window's own
 * edge, which lies at `0.5 / (0.5 + WIDER)` of the half-width, and wider out. */
const SOFT = 0.4;
const NEAR = 0.5 / (0.5 + WIDER) + SOFT / 2;
const FAR = 0.98;

const smooth = (t: number): number => {
  const clamped = Math.min(1, Math.max(0, t));

  return clamped * clamped * (3 - 2 * clamped);
};

/** How bright the spill is at a pixel, 0 to 1, as light (linear): brightest along the wall, where
 * the first row lies, about as wide as the window there, then widening as it fades out. */
function light(x: number, y: number): number {
  const away = y / (SIZE - 1);
  const along = (1 - away) ** 2;
  const half = NEAR + (FAR - NEAR) * away;
  const off = Math.abs(x - SIZE / 2 + 0.5) / (SIZE / 2);

  return along * (1 - smooth((off - half + SOFT) / SOFT));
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
