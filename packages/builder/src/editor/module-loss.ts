// The modules' whole loss as the Ertrag level tints it (ADR 31, ADR 37, #1000): a share of the
// light on each module's plane, which is its energy and its losses together.
import type { Id, ModuleYear, YearResults } from "@sunreye/scene";
import type { State } from "../results/service.ts";
import type { Level } from "./levels.ts";

/** Each module's whole loss over the light on its plane, held to 0 to 1: a gain reads as no loss
 * and a bypassed module's negative energy as all lost. None where it makes nothing: unwired, or on
 * what carries no power. */
export function lossShares(modules: readonly ModuleYear[]): ReadonlyMap<Id, number | null> {
  return new Map(
    modules.map(({ id, energy, losses }) => {
      const lost = Object.values(losses).reduce((sum, loss) => sum + loss, 0);
      const light = energy + lost;

      if (energy === 0 && lost === 0) return [id, null];

      return [id, light <= 0 ? 1 : Math.min(Math.max(lost / light, 0), 1)];
    }),
  );
}

/** The least and the most of `shares`, those that make nothing left out; 0 to 0 where none makes
 * anything. */
export function spanOf(shares: Readonly<ReadonlyMap<Id, number | null>>): {
  readonly least: number;
  readonly most: number;
} {
  const made = [...shares.values()].filter((share) => share !== null);

  return made.length === 0
    ? { least: 0, most: 0 }
    : { least: Math.min(...made), most: Math.max(...made) };
}

/** What of the view the modules' loss tint reads: the level, and the year's results. */
export interface Tinted {
  readonly level?: Level;
  readonly results?: Pick<State, "year">;
}

const SHARES = new WeakMap<YearResults, ReadonlyMap<Id, number | null>>();

/** The shares the modules are tinted by: on the Ertrag level, the last year's answer, stale or
 * not; none elsewhere, before an answer and for a refusal. The same answer gives the same map. */
export function tintedBy({ level, results }: Tinted): ReadonlyMap<Id, number | null> | undefined {
  const answer = level === "ertrag" ? results?.year?.answer : undefined;

  if (answer === undefined || "refused" in answer) return undefined;

  const shares = SHARES.get(answer) ?? lossShares(answer.modules);

  SHARES.set(answer, shares);

  return shares;
}
