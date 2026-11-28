// The inspector's row icons: one per kind of row (#941).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import House from "@lucide/svelte/icons/house";
import PenLine from "@lucide/svelte/icons/pen-line";
import Square from "@lucide/svelte/icons/square";
import Triangle from "@lucide/svelte/icons/triangle";
import type { RowName } from "./listing.ts";

type Icon = Component<{ class?: string }>;

export const ROW_ICONS: Readonly<Record<RowName, Icon>> = {
  building: House,
  drawing: PenLine,
  part: Box,
  dormer: Triangle,
  face: Square,
};
