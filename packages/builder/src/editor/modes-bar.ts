// The modes the rail offers, each with its name and its icon (ADR 35 *Zones*, #929), in its order.
import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
import Move from "@lucide/svelte/icons/move";
import PenLine from "@lucide/svelte/icons/pen-line";
import RotateCw from "@lucide/svelte/icons/rotate-cw";
import Scaling from "@lucide/svelte/icons/scaling";
import type { Component } from "svelte";
import { m } from "../paraglide/messages.js";
import { DRAWING_MODES } from "./drawing-modes.ts";
import type { Mode } from "./filter.ts";
import { MODULE_BAR } from "./module-bar.ts";

type Entry = readonly [Mode, () => string, Component];

/** The rail's groups, each set apart from the next by a rule (ADR 31 *The rail*): Select and the
 * transforms; the drawing tools; Lay row and Wire. */
export const GROUPS = [
  [
    ["select", m.editor_mode_select, MousePointer2],
    ["move", m.editor_mode_move, Move],
    ["rotate", m.editor_mode_rotate, RotateCw],
    ["resize", m.editor_mode_resize, Scaling],
    ["editShape", m.editor_mode_edit_shape, PenLine],
  ],
  DRAWING_MODES,
  MODULE_BAR,
] as const satisfies readonly (readonly Entry[])[];
