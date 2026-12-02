// What Wire shows (ADR 31, #960, #972, #1023, #1024): what is to wire, micro-inverters with their
// modules; what the last drag made, named or left past the limit; and while a drag draws, its
// chip and the modules past the limit, drawn red.
import type { Id } from "@sunreye/scene";
import type { Chip, Shown } from "./mode.ts";
import type { ToWire } from "./wire-picks.ts";

/** What a drag that draws says of what it crossed: its chip, what is past the limit (the
 * modules, under micro-inverters too), and how many of what it crossed fit. */
export interface Gauge {
  readonly chip: Chip;
  readonly past: readonly Id[];
  readonly fits: number;
}

/** What the last drag made or extended, named, or left past the limit; each may be none. */
export type Settled = {
  readonly [Key in "made" | "named" | "unfit"]?: Shown[Key] | undefined;
};

/** What Wire holds, as it shows it. */
export interface WireState {
  readonly toWire: ToWire;
  /** The modules under the micro-inverters to wire. */
  readonly modules: readonly Id[];
  readonly settled: Settled;
  readonly gauge: Gauge | undefined;
}

/** `settled` without the values it leaves out. */
const defined = (settled: Settled): Shown =>
  Object.fromEntries(
    Object.entries(settled).filter(([, value]: readonly [string, unknown]) => value !== undefined),
  );

/** What the drag's gauge shows: the chip, and the modules past the limit where there are any. */
const gauged = (gauge: Gauge | undefined): Shown =>
  gauge === undefined
    ? {}
    : { chip: gauge.chip, ...(gauge.past.length > 0 && { pastLimit: gauge.past }) };

/** What `state` shows. */
export function shownOf({ toWire, modules, settled, gauge }: WireState): Shown {
  const shown = { ...defined(settled), ...gauged(gauge) };
  const { ids, microInverter } = toWire;

  if (ids.length === 0) return shown;

  if (!microInverter) return { ...shown, toWire: ids };

  return { ...shown, toWire: ids, toWireKind: "microInverter", toWireModules: modules };
}
