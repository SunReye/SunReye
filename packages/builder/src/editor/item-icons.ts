// The row icons of what stands on its own: an obstacle on the ground (#950), a chimney on a roof
// face (#948), a window and existing PV (#949).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import BrickWall from "@lucide/svelte/icons/brick-wall";
import Cylinder from "@lucide/svelte/icons/cylinder";
import PanelTop from "@lucide/svelte/icons/panel-top";
import SolarPanel from "@lucide/svelte/icons/solar-panel";
import Shrub from "@lucide/svelte/icons/shrub";
import TreeDeciduous from "@lucide/svelte/icons/tree-deciduous";
import type { ObstacleKind } from "@sunreye/scene";

export const ITEM_ICONS: Readonly<
  Record<ObstacleKind | "roofChimney" | "roofWindow" | "existingPv", Component<{ class?: string }>>
> = {
  box: Box,
  cylinder: Cylinder,
  tree: TreeDeciduous,
  hedge: Shrub,
  roofChimney: BrickWall,
  roofWindow: PanelTop,
  existingPv: SolarPanel,
};
