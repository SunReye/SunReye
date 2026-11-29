// The drawing tools on the rail (ADR 31 *Drawing*, ADR 35 *Zones*), each with its name and its
// icon, in their order.
import Fence from "@lucide/svelte/icons/fence";
import House from "@lucide/svelte/icons/house";
import RectangleHorizontal from "@lucide/svelte/icons/rectangle-horizontal";
import Spline from "@lucide/svelte/icons/spline";
import type { Component } from "svelte";
import { m } from "../paraglide/messages.js";
import type { Mode } from "./filter.ts";

export const DRAWING_MODES = [
  ["line", m.editor_mode_line, Spline],
  ["rectangle", m.editor_mode_rectangle, RectangleHorizontal],
  ["roofFromLines", m.editor_mode_roof_from_lines, House],
  ["fence", m.editor_mode_fence, Fence],
] as const satisfies readonly (readonly [Mode, () => string, Component])[];
