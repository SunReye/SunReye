// The inspector's row icons: one per kind of row (#941).
import type { Component } from "svelte";
import AppWindow from "@lucide/svelte/icons/app-window";
import Box from "@lucide/svelte/icons/box";
import BrickWall from "@lucide/svelte/icons/brick-wall";
import DoorClosed from "@lucide/svelte/icons/door-closed";
import House from "@lucide/svelte/icons/house";
import PenLine from "@lucide/svelte/icons/pen-line";
import Square from "@lucide/svelte/icons/square";
import Triangle from "@lucide/svelte/icons/triangle";
import type { RowName } from "./listing.ts";

export const ROW_ICONS: Readonly<Record<RowName, Component<{ class?: string }>>> = {
  building: House,
  drawing: PenLine,
  part: Box,
  dormer: Triangle,
  face: Square,
  window: AppWindow,
  frenchWindow: AppWindow,
  frontDoor: DoorClosed,
  garageDoor: DoorClosed,
  roofChimney: BrickWall,
};
