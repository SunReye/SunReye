// The inspector's row icons: one per kind of row (#941).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import House from "@lucide/svelte/icons/house";
import PenLine from "@lucide/svelte/icons/pen-line";
import SolarPanel from "@lucide/svelte/icons/solar-panel";
import Square from "@lucide/svelte/icons/square";
import Triangle from "@lucide/svelte/icons/triangle";
import { ITEM_ICONS } from "./item-icons.ts";
import type { RowName } from "./listing.ts";
import { WALL_ICONS } from "./wall-icons.ts";

export const ROW_ICONS: Readonly<Record<RowName, Component<{ class?: string }>>> = {
  building: House,
  drawing: PenLine,
  part: Box,
  dormer: Triangle,
  face: Square,
  moduleField: SolarPanel,
  moduleType: SolarPanel,
  ...WALL_ICONS,
  ...ITEM_ICONS,
};
