// The results' one sequential ramp (ADR 37): perceptually even, dark to bright, so more reads
// brighter on every view that colours by a value, the modules' loss and the irradiance map alike.
// Inferno's stops from its dark end on, sRGB 0 to 1; no brand blue (DESIGN.md).

export type Rgb = readonly [number, number, number];

const STOPS: readonly Rgb[] = [
  [0.196, 0.039, 0.369],
  [0.416, 0.09, 0.431],
  [0.624, 0.165, 0.388],
  [0.831, 0.282, 0.259],
  [0.961, 0.49, 0.082],
  [0.98, 0.757, 0.153],
  [0.988, 1, 0.643],
];

const LAST = STOPS.length - 1;

/** The ramp's colour at `t`, 0 its dark end and 1 its bright one; outside them, the nearer end. */
export function rampAt(t: number): Rgb {
  const at = Math.min(Math.max(t, 0), 1) * LAST;
  const below = Math.min(Math.floor(at), LAST - 1);
  const [r0, g0, b0] = STOPS[below] ?? STOPS[0] ?? [0, 0, 0];
  const [r1, g1, b1] = STOPS[below + 1] ?? [r0, g0, b0];
  const f = at - below;

  return [r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f];
}

/** The ramp as a CSS gradient's stops, dark to bright: a legend draws it. */
export const RAMP_CSS = STOPS.map(
  ([r, g, b], at) =>
    `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)}) ${Math.round((at / LAST) * 100)}%`,
).join(", ");
