// The inspector's row icons for what stands on a wall (#945, #947, #977): the openings by kind,
// the balcony and the equipment objects.
import type { Component } from "svelte";
import type { EquipmentKind, OpeningKind } from "@sunreye/scene";
import AppWindow from "@lucide/svelte/icons/app-window";
import DoorClosed from "@lucide/svelte/icons/door-closed";
import Fence from "@lucide/svelte/icons/fence";
import { EQUIPMENT_ICONS } from "./equipment-icons.ts";

export const WALL_ICONS: Readonly<
  Record<OpeningKind | "balcony" | EquipmentKind, Component<{ class?: string }>>
> = {
  window: AppWindow,
  frenchWindow: AppWindow,
  frontDoor: DoorClosed,
  garageDoor: DoorClosed,
  balcony: Fence,
  ...EQUIPMENT_ICONS,
};
