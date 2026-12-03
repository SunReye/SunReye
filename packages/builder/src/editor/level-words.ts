// The levels by their names (ADR 35 *Layout*, #928, #941).
import { m } from "../paraglide/messages.js";
import type { Level } from "./surfaces.ts";

/** The levels in working order, as the level switcher shows them (ADR 35 *Layout*). */
export const LEVEL_WORDS = [
  ["buildings", m.editor_level_buildings],
  ["surroundings", m.editor_level_surroundings],
  ["modules", m.editor_level_modules],
  ["strings", m.editor_level_strings],
  ["equipment", m.editor_level_equipment],
  ["ertrag", m.editor_level_ertrag],
] as const satisfies readonly (readonly [Level, () => string])[];

const NAMES = new Map<Level, () => string>(LEVEL_WORDS);

/** The title of the inspector drilled into `level`, or at its root. */
export const titleOf = (level?: Level): string =>
  (level === undefined ? undefined : NAMES.get(level)?.()) ?? m.editor_inspector();
