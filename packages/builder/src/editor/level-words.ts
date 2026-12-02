// The levels by their names and icons (ADR 35 *Layout*, #928, #941).
import type { Component } from "svelte";
import Cable from "@lucide/svelte/icons/cable";
import ChartColumnDecreasing from "@lucide/svelte/icons/chart-column-decreasing";
import House from "@lucide/svelte/icons/house";
import PlugZap from "@lucide/svelte/icons/plug-zap";
import SolarPanel from "@lucide/svelte/icons/solar-panel";
import Trees from "@lucide/svelte/icons/trees";
import { m } from "../paraglide/messages.js";
import type { Level } from "./surfaces.ts";

/** The levels in working order, as the level switcher shows them (ADR 35 *Layout*). */
export const LEVELS = [
  ["buildings", m.editor_level_buildings],
  ["surroundings", m.editor_level_surroundings],
  ["modules", m.editor_level_modules],
  ["strings", m.editor_level_strings],
  ["equipment", m.editor_level_equipment],
  ["ertrag", m.editor_level_ertrag],
] as const satisfies readonly (readonly [Level, () => string])[];

const NAMES = new Map<Level, () => string>(LEVELS);

/** The title of the inspector drilled into `level`, or at its root. */
export const titleOf = (level?: Level): string =>
  (level === undefined ? undefined : NAMES.get(level)?.()) ?? m.editor_inspector();

export const LEVEL_ICONS: Readonly<Record<Level, Component<{ class?: string }>>> = {
  buildings: House,
  surroundings: Trees,
  equipment: PlugZap,
  modules: SolarPanel,
  strings: Cable,
  ertrag: ChartColumnDecreasing,
};
