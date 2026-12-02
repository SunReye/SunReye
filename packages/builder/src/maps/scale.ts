// The irradiance maps' one colour scale (ADR 37 *Colour scale*, #1001): from 0 to the highest
// sample of every face of the scene, so a bright spot on one roof is as bright on all.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- a map's values are a typed array. */
import type { Maps } from "@sunreye/scene";

export interface Scale {
  /** kWh/m² a year of the best sample; 0 where no face has one. */
  readonly max: number;
}

/** The scale of `maps`: an empty sample, which is NaN, counts for nothing. */
export function scaleOf({ faces }: Maps): Scale {
  let max = 0;

  for (const { values } of faces) for (const value of values) if (value > max) max = value;

  return { max };
}

/** `value`'s share of the best spot, 0 to 1; 0 under a scale of nothing. */
export function shareOf(value: number, { max }: Scale): number {
  return max > 0 ? value / max : 0;
}
