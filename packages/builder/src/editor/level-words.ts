// The inspector's drill-in levels by their names (ADR 35 *Layout*, #928).
import { m } from "../paraglide/messages.js";
import type { Level } from "./surfaces.ts";

/** The levels in the order the inspector lists them. */
export const LEVELS = [
  ["buildings", m.editor_level_buildings],
  ["surroundings", m.editor_level_surroundings],
  ["equipment", m.editor_level_equipment],
  ["modules", m.editor_level_modules],
  ["strings", m.editor_level_strings],
] as const satisfies readonly (readonly [Level, () => string])[];

const NAMES = new Map<Level, () => string>(LEVELS);

/** The title of the inspector drilled into `level`, or at its root. */
export const titleOf = (level: Level | undefined): string =>
  (level === undefined ? undefined : NAMES.get(level)?.()) ?? m.editor_inspector();
