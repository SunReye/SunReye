// The drawing tools on the rail (ADR 31 *Drawing*, ADR 35 *Zones*), each with its name and its
// icon, in their order. `rectangle` is Gebäude zeichnen (ADR 31, amended 2026-12-02). Line and
// Roof from lines are Freies Dach zeichnen: off the rail, in the ground's menu and by their keys.
import Fence from "@lucide/svelte/icons/fence";
import HousePlus from "@lucide/svelte/icons/house-plus";
import type { Component } from "svelte";
import { m } from "../paraglide/messages.js";
import type { Mode } from "./filter.ts";

export const DRAWING_MODES = [
  ["rectangle", m.editor_mode_rectangle, HousePlus],
  ["fence", m.editor_mode_fence, Fence],
] as const satisfies readonly (readonly [Mode, () => string, Component])[];
