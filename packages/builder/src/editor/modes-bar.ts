// The modes the rail offers, each with its name and its icon (ADR 35 *Zones*, #929), in its order.
import MousePointer2 from "@lucide/svelte/icons/mouse-pointer-2";
import Move from "@lucide/svelte/icons/move";
import PenLine from "@lucide/svelte/icons/pen-line";
import RectangleHorizontal from "@lucide/svelte/icons/rectangle-horizontal";
import RotateCw from "@lucide/svelte/icons/rotate-cw";
import Scaling from "@lucide/svelte/icons/scaling";
import type { Component } from "svelte";
import { m } from "../paraglide/messages.js";
import type { Mode } from "./filter.ts";

export const MODES = [
  ["select", m.editor_mode_select, MousePointer2],
  ["move", m.editor_mode_move, Move],
  ["rotate", m.editor_mode_rotate, RotateCw],
  ["resize", m.editor_mode_resize, Scaling],
  ["editShape", m.editor_mode_edit_shape, PenLine],
  ["rectangle", m.editor_mode_rectangle, RectangleHorizontal],
] as const satisfies readonly (readonly [Mode, () => string, Component])[];
