// The Surroundings level's row icons: one per obstacle (#950).
import type { Component } from "svelte";
import Box from "@lucide/svelte/icons/box";
import Cylinder from "@lucide/svelte/icons/cylinder";
import Shrub from "@lucide/svelte/icons/shrub";
import TreeDeciduous from "@lucide/svelte/icons/tree-deciduous";
import type { ObstacleKind } from "@sunreye/scene";

export const GROUND_ICONS: Readonly<Record<ObstacleKind, Component<{ class?: string }>>> = {
  box: Box,
  cylinder: Cylinder,
  tree: TreeDeciduous,
  hedge: Shrub,
};
