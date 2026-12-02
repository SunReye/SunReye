// The context menu's submenus by their names and icons (ADR 31 *The menu*, #1017).
import type { Component } from "svelte";
import Cpu from "@lucide/svelte/icons/cpu";
import House from "@lucide/svelte/icons/house";
import PenLine from "@lucide/svelte/icons/pen-line";
import Plug from "@lucide/svelte/icons/plug";
import Plus from "@lucide/svelte/icons/plus";
import Zap from "@lucide/svelte/icons/zap";
import { m } from "../paraglide/messages.js";
import type { SubId } from "./menu-tree.ts";

export const SUB_WORDS = {
  roof: m.editor_menu_sub_roof,
  dormer: m.editor_menu_sub_dormer,
  wall: m.editor_add_on_wall,
  onRoof: m.editor_menu_sub_on_roof,
  ground: m.builder_add,
  device: m.editor_menu_sub_device_stand,
  deviceWall: m.editor_menu_sub_device_hang,
  draw: m.editor_add_draw,
  string: m.editor_menu_sub_string,
  optimizer: m.editor_module_optimizer,
  microInverter: m.editor_module_micro_inverter,
} satisfies Record<SubId, () => string>;

export const SUB_ICONS = {
  roof: House,
  dormer: House,
  wall: Plus,
  onRoof: Plus,
  ground: Plus,
  device: Plug,
  deviceWall: Plug,
  draw: PenLine,
  string: Zap,
  optimizer: Cpu,
  microInverter: Cpu,
} satisfies Record<SubId, Component<{ class?: string }>>;
