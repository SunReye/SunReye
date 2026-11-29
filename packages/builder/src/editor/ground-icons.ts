// The Surroundings level's row icons: one per obstacle (#950) and per ground item (#951).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import CarFront from "@lucide/svelte/icons/car-front";
import Cylinder from "@lucide/svelte/icons/cylinder";
import Fence from "@lucide/svelte/icons/fence";
import LandPlot from "@lucide/svelte/icons/land-plot";
import Shrub from "@lucide/svelte/icons/shrub";
import TreeDeciduous from "@lucide/svelte/icons/tree-deciduous";
import type { ObstacleKind } from "@sunreye/scene";

export const GROUND_ICONS: Readonly<
  Record<ObstacleKind | "groundSurface" | "fence" | "carPlace", Component<{ class?: string }>>
> = {
  box: Box,
  cylinder: Cylinder,
  tree: TreeDeciduous,
  hedge: Shrub,
  groundSurface: LandPlot,
  fence: Fence,
  carPlace: CarFront,
};
