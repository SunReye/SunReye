// The inspector's row icons for what stands on a wall (#945, #947, #977): the openings by kind,
// the balcony and the equipment objects.
import type { Component } from "svelte";
import type { OpeningKind } from "@sunreye/scene";
import AppWindow from "@lucide/svelte/icons/app-window";
import DoorClosed from "@lucide/svelte/icons/door-closed";
import Fence from "@lucide/svelte/icons/fence";
import PlugZap from "@lucide/svelte/icons/plug-zap";

export const WALL_ICONS: Readonly<
  Record<OpeningKind | "balcony" | "inverter", Component<{ class?: string }>>
> = {
  window: AppWindow,
  frenchWindow: AppWindow,
  frontDoor: DoorClosed,
  garageDoor: DoorClosed,
  balcony: Fence,
  inverter: PlugZap,
};
