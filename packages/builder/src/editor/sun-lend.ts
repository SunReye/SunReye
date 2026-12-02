// What the inspector lends the sun path below it (ADR 37 *Sun path*, #1002): the paths the editor
// computes, and the run's far horizon where one is given. None for a viewer, who has no place.
/* oxlint-disable typescript/prefer-readonly-parameter-types -- the paths are a class that memoises. */
import type { HorizonProfile } from "@sunreye/scene";
import { getContext, setContext } from "svelte";
import type { SunPaths } from "./sun-path.ts";

export interface LentSun {
  readonly sun: SunPaths | undefined;
  readonly horizon: HorizonProfile | undefined;
}

const KEY = Symbol("sun-path");

/** Lends `lent`, read as it is, to the pages below. */
export function lendSunPath(lent: () => LentSun): void {
  setContext(KEY, lent);
}

/** The sun path lent above; none where nothing lends one. */
export function sunPathOf(): LentSun | undefined {
  return getContext<(() => LentSun) | undefined>(KEY)?.();
}

/** A component's context that lends `lent`, for a test rendering the page alone. */
export const sunContext = (lent: LentSun): Map<symbol, () => LentSun> =>
  new Map([[KEY, () => lent]]);
