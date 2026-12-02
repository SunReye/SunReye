// The irradiance map's colour ramp (ADR 37 *Colour scale*, #1001): viridis, one perceptually even
// sequential ramp, the lighter the sample the brighter its spot. Its lightness only rises, so it
// reads in grey, and under all three kinds of colour-blindness (the ramp's test holds each).
// The map and the legend take their colours from here and nowhere else.

type Rgb = readonly [number, number, number];

/** Viridis at ninths, dark to light, as matplotlib has it. */
export const RAMP_STOPS: readonly Rgb[] = [
  [0x44, 0x01, 0x54],
  [0x47, 0x2d, 0x7b],
  [0x3b, 0x52, 0x8b],
  [0x2c, 0x72, 0x8e],
  [0x21, 0x90, 0x8c],
  [0x27, 0xad, 0x81],
  [0x5d, 0xc8, 0x63],
  [0xaa, 0xdc, 0x32],
  [0xfd, 0xe7, 0x25],
];

const SPANS = RAMP_STOPS.length - 1;

const mixed = (from: number, to: number, by: number): number => Math.round(from + (to - from) * by);

/** The colour for a value's share of the scene's best sample, 0 to 1; one beyond takes the nearer
 * end, and a number that is none the dark one. */
export function rampAt(share: number): Rgb {
  const at = Number.isNaN(share) ? 0 : Math.min(1, Math.max(0, share)) * SPANS;
  const stop = Math.min(SPANS - 1, Math.floor(at));
  const [r0, g0, b0] = RAMP_STOPS[stop] ?? RAMP_STOPS[0] ?? [0, 0, 0];
  const [r1, g1, b1] = RAMP_STOPS[stop + 1] ?? [r0, g0, b0];
  const by = at - stop;

  return [mixed(r0, r1, by), mixed(g0, g1, by), mixed(b0, b1, by)];
}

/** The legend's bar: the same stops as a CSS gradient, dark at the left. */
export function rampCss(): string {
  const stops = RAMP_STOPS.map(
    ([r, g, b], i) => `rgb(${r} ${g} ${b}) ${Math.round((i / SPANS) * 100)}%`,
  );

  return `linear-gradient(to right, ${stops.join(", ")})`;
}
