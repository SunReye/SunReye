// The loss chain as the Ertrag level draws it (ADR 17, ADR 37, #1000): the light on the planes,
// then each loss the run computed, in Wh over the year. A loss it did not compute is absent from
// the chain, so from the diagram; a negative one is a gain.
import type { Chain } from "@sunreye/scene";
import { lossName } from "./loss-words.ts";

/** The steps after which a chain is on the AC side. */
const AC_STEPS: ReadonlySet<string> = new Set(["inverter", "clipping", "ac_cable"]);

/** Below this share of the planes' light a negative loss is the solver's rounding, no gain: a flat
 * peak is fixed only to some 1e-9 of itself (ADR 37, #1007). */
const ROUNDING = 1e-9;

export interface ChainRow {
  readonly id: string;
  readonly name: string;
  readonly lost: number;
  readonly after: number;
  readonly gain: boolean;
}

export interface ChainShown {
  readonly planes: number;
  readonly rows: readonly ChainRow[];
  /** Where the chain ends: AC past an inverter step, else DC, and what it delivers there. */
  readonly end: { readonly side: "ac" | "dc"; readonly energy: number };
}

export function chainOf(chain: Chain): ChainShown {
  const { planes, steps } = chain;

  const rows: readonly ChainRow[] = steps.map(({ id, lost, after }) => ({
    id,
    name: lossName(id),
    lost: lost.total,
    after: after.total,
    gain: lost.total < -ROUNDING * planes.total,
  }));

  return {
    planes: planes.total,
    rows,
    end: {
      side: rows.some(({ id }) => AC_STEPS.has(id)) ? "ac" : "dc",
      energy: rows.at(-1)?.after ?? planes.total,
    },
  };
}
