// The row icons of what stands on its own: an obstacle (#950), a ground surface, a fence and a car
// place (#951) on the ground, a chimney on a roof face (#948).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import BrickWall from "@lucide/svelte/icons/brick-wall";
import CarFront from "@lucide/svelte/icons/car-front";
import Cylinder from "@lucide/svelte/icons/cylinder";
import Fence from "@lucide/svelte/icons/fence";
import LandPlot from "@lucide/svelte/icons/land-plot";
import Shrub from "@lucide/svelte/icons/shrub";
import TreeDeciduous from "@lucide/svelte/icons/tree-deciduous";
import type { ObstacleKind } from "@sunreye/scene";

export const ITEM_ICONS: Readonly<
  Record<
    ObstacleKind | "roofChimney" | "groundSurface" | "fence" | "carPlace",
    Component<{ class?: string }>
  >
> = {
  box: Box,
  cylinder: Cylinder,
  tree: TreeDeciduous,
  hedge: Shrub,
  roofChimney: BrickWall,
  groundSurface: LandPlot,
  fence: Fence,
  carPlace: CarFront,
};
