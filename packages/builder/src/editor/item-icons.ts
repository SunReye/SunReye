// The row icons of what stands on its own: an obstacle (#950) and what lies beside it (#951) on the
// ground, a chimney (#948), a window and existing PV (#949) on a roof face.
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import BrickWall from "@lucide/svelte/icons/brick-wall";
import Cylinder from "@lucide/svelte/icons/cylinder";
import PanelTop from "@lucide/svelte/icons/panel-top";
import SolarPanel from "@lucide/svelte/icons/solar-panel";
import Shrub from "@lucide/svelte/icons/shrub";
import TreeDeciduous from "@lucide/svelte/icons/tree-deciduous";
import type { ObstacleKind } from "@sunreye/scene";
import { GROUND_ICONS } from "./ground-icons.ts";

export const ITEM_ICONS: Readonly<
  Record<
    | ObstacleKind
    | "roofChimney"
    | "roofWindow"
    | "existingPv"
    | "rackField"
    | keyof typeof GROUND_ICONS,
    Component<{ class?: string }>
  >
> = {
  box: Box,
  cylinder: Cylinder,
  tree: TreeDeciduous,
  hedge: Shrub,
  roofChimney: BrickWall,
  roofWindow: PanelTop,
  existingPv: SolarPanel,
  rackField: SolarPanel,
  ...GROUND_ICONS,
};
