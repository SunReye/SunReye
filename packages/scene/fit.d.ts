// The read `fit` (ADR 31 *The chip*, #1024): how many of the modules a Wire drag crossed fit, as
// `crates/scene` gives it.

import type { Id } from "./names.d.ts";

/** Modules or micro-inverters as a Wire drag crossed them, and what they would be wired into,
 * as `wire` takes them (#1024). */
export interface Fitting {
  readonly ids: readonly Id[];
  readonly into: Id | "new";
}

/** How they fit: the count with all of them, how many from the first fit within the limit (all
 * where none is known), the string's cold open-circuit voltage where its module type is known
 * and its inverter's maximum input voltage where its limits are; for a circuit, the most its
 * micro-inverters' types let share one. */
export interface Fit {
  readonly count: number;
  readonly fits: number;
  readonly coldVoltage?: number;
  readonly maxVoltage?: number;
  readonly most?: number;
}
